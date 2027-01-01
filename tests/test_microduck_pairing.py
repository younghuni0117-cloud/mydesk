"""Cross-origin boundaries; no training results are simulated."""
import json
import time
import unittest

from microduck_service.pairing import Pairing, validate_origin
import test_microduck_service as api_tests


class PairingTests(unittest.TestCase):
    def test_origin_and_expiration(self):
        for value in ("*", "http://example.com", "https://example.com/path", "https://user:pass@example.com", "https://example.com/"):
            with self.assertRaises(ValueError):
                validate_origin(value)
        pairing = Pairing("https://example.com", ttl=0.01)
        token = pairing.issue("https://example.com")["token"]
        self.assertTrue(pairing.authorized("https://example.com", "Bearer " + token))
        self.assertFalse(pairing.authorized("https://evil.example", "Bearer " + token))
        time.sleep(0.02)
        self.assertFalse(pairing.authorized("https://example.com", "Bearer " + token))


class HomepageAPITests(unittest.TestCase):
    setUpClass = classmethod(api_tests.APITests.setUpClass.__func__)
    tearDownClass = classmethod(api_tests.APITests.tearDownClass.__func__)
    request = api_tests.APITests.request
    auth = api_tests.APITests.auth

    def test_pairing_preflight_origin_auth_and_revocation(self):
        origin = "https://homepage.example"
        self.manager.pairing = Pairing(origin)
        try:
            preflight = {"Origin": origin, "Access-Control-Request-Method": "GET",
                         "Access-Control-Request-Headers": "authorization", "Access-Control-Request-Private-Network": "true"}
            status, _, headers = self.request("OPTIONS", "/api/runs", headers=preflight)
            self.assertEqual(status, 204)
            self.assertEqual(headers["Access-Control-Allow-Origin"], origin)
            self.assertEqual(headers["Access-Control-Allow-Private-Network"], "true")
            self.assertNotIn("Access-Control-Allow-Credentials", headers)
            self.assertEqual(self.request("OPTIONS", "/api/runs", headers={**preflight, "Origin": "https://evil.example"})[0], 403)
            cookie = self.auth()
            self.assertEqual(self.request("GET", "/api/runs", headers={**cookie, "Origin": origin})[0], 401)
            self.assertEqual(self.request("POST", "/api/connect", {"code": self.manager.token}, {"Origin": origin})[0], 403)
            status, raw, headers = self.request("POST", "/api/pair", {"code": self.manager.token}, {"Origin": origin})
            self.assertEqual(status, 200)
            self.assertNotIn("Set-Cookie", headers)
            session = json.loads(raw)
            auth = {"Origin": origin, "Authorization": "Bearer " + session["token"], "X-Microduck-CSRF": session["csrf"]}
            self.assertEqual(self.request("GET", "/api/runs", headers=auth)[0], 200)
            self.assertEqual(self.request("GET", "/api/runs", headers={**auth, "Origin": "https://evil.example"})[0], 403)
            self.assertEqual(self.request("GET", "/api/runs", headers={"Authorization": auth["Authorization"]})[0], 401)
            self.assertEqual(self.request("POST", "/api/runs", {}, {"Origin": origin, "Authorization": auth["Authorization"]})[0], 403)
            self.assertEqual(self.request("POST", "/api/disconnect", {}, auth)[0], 200)
            self.assertEqual(self.request("GET", "/api/runs", headers=auth)[0], 401)
        finally:
            self.manager.pairing = Pairing()


if __name__ == "__main__":
    unittest.main()

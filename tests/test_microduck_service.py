"""Boundary tests for the local API, without simulating training results."""
import http.client
import json
from pathlib import Path
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer

from microduck_service.common import PROJECT, checkpoint_path, fingerprint, run_path, validate_config
from microduck_service.server import Handler, Manager


class ConfigTests(unittest.TestCase):
    def test_parameters_and_batches_are_validated(self):
        for data in ({"shell": "echo unsafe"}, {"num_envs": 3}, {"iterations": True},
                     {"learning_rate": float("nan")}, {"rollout_steps": 9, "mini_batches": 2},
                     {"reward_overrides": {"invented_reward": 1}}, {"mode": "resume"}):
            with self.subTest(data=data), self.assertRaises(ValueError):
                validate_config(data)
        self.assertEqual(validate_config({"num_envs": 4, "rollout_steps": 24, "mini_batches": 4})["num_envs"], 4)

    def test_resume_contract_ignores_only_operational_settings(self):
        original = validate_config({})
        self.assertEqual(fingerprint(original), fingerprint({**original, "iterations": 100, "max_seconds": 300}))
        for field, value in (("target_speed", 0.2), ("seed", 2), ("epochs", 2)):
            self.assertNotEqual(fingerprint(original), fingerprint({**original, field: value}))

    def test_paths_cannot_escape_job_storage(self):
        for value in ("../x", "/tmp/anything", "0"*31):
            with self.assertRaises(ValueError):
                run_path(Path("/workspace"), value)
        for name in ("../../secret.pt", "policy.onnx", "arbitrary.pt"):
            with self.assertRaises(ValueError):
                checkpoint_path(Path("/workspace"), {"run_id": "0"*32, "file": name})

    def test_corrupt_access_code_cannot_enable_an_empty_password(self):
        with tempfile.TemporaryDirectory(dir=PROJECT / ".microduck-validation") as directory:
            (Path(directory)/"access-code").write_text("")
            with self.assertRaises(RuntimeError):
                Manager(directory)


class APITests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(dir=PROJECT / ".microduck-validation")
        cls.manager = Manager(Path(cls.temp.name))
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.server.manager = cls.manager
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.manager.close()
        cls.temp.cleanup()

    def request(self, method, path, data=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.server.server_port)
        conn.request(method, path, body=json.dumps(data) if data is not None else None,
                     headers={"Content-Type": "application/json", **(headers or {})})
        response = conn.getresponse()
        result = (response.status, response.read(), dict(response.getheaders()))
        conn.close()
        return result

    def auth(self):
        status, body, headers = self.request("POST", "/api/connect", {"code": self.manager.token})
        self.assertEqual(status, 200)
        self.assertIn("HttpOnly", headers["Set-Cookie"])
        return {"Cookie": headers["Set-Cookie"].split(";")[0], "X-Microduck-CSRF": json.loads(body)["csrf"]}

    def test_unauthenticated_and_cross_origin_requests_are_rejected(self):
        self.assertEqual(self.request("GET", "/api/runs")[0], 401)
        headers = self.auth()
        self.assertEqual(self.request("POST", "/api/runs", {}, {**headers, "Origin": "https://untrusted.example"})[0], 403)
        self.assertEqual(self.request("POST", "/api/runs", {}, {"Cookie": headers["Cookie"]})[0], 403)
        self.assertEqual(self.request("GET", "/api/runs", headers={**headers, "Host": "untrusted.example"})[0], 403)

    def test_private_files_are_not_static_assets(self):
        for path in ("/.microduck/access-code", "/microduck_service/server.py", "/tools/microduck_cpu/uv.lock", "/.git/config", "/%2e%2e/etc/passwd"):
            with self.subTest(path=path):
                self.assertEqual(self.request("GET", path)[0], 404)
        self.assertEqual(self.request("GET", "/microduck-rl.html")[0], 200)
        self.assertEqual(self.request("GET", "/rl-mesh/blocks.mjs")[0], 200)
        self.assertEqual(self.request("GET", "/blog-seed.json")[0], 200)

    def test_invalid_job_never_creates_a_process_or_run(self):
        headers = self.auth()
        self.assertEqual(self.request("POST", "/api/runs", {"command": "bad"}, headers)[0], 400)
        self.assertEqual(json.loads(self.request("GET", "/api/runs", headers=headers)[1]), [])

    def test_device_report_requires_authentication_and_excludes_access_code(self):
        self.assertEqual(self.request("GET", "/api/device-report")[0], 401)
        status, body, headers = self.request("GET", "/api/device-report", headers=self.auth())
        self.assertEqual(status, 200)
        self.assertIn("attachment", headers["Content-Disposition"])
        self.assertNotIn(self.manager.token.encode(), body)
        self.assertNotIn(str(self.manager.root).encode(), body)
        self.assertEqual(json.loads(body)["schema"], "mydesk-device-report-v1")


if __name__ == "__main__":
    unittest.main()

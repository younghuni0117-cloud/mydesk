"""Serve real source over local HTTPS and the real API on another loopback port."""
from http.server import ThreadingHTTPServer
from pathlib import Path
import argparse
import os
import signal
import ssl
import subprocess
import sys
import threading
from urllib.parse import unquote, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from microduck_service.common import PROJECT
from microduck_service.server import Handler, Manager


class Frontend(Handler):
    # Public source only. No same-origin proxy: the browser must exercise CORS.
    def end_headers(self):
        super(Handler, self).end_headers()

    def do_GET(self):
        return self._static(unquote(urlsplit(self.path).path))

    def do_POST(self):
        self._send({"error": "static test origin"}, 404)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--github", action="store_true", help="Also save one real unpublished draft backup to the existing MyDesk repository")
    args = parser.parse_args()
    validation = PROJECT / ".microduck-validation"
    cert, key = validation / "homepage-test-cert.pem", validation / "homepage-test-key.pem"
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
                    "-keyout", str(key), "-out", str(cert), "-subj", "/CN=127.0.0.1",
                    "-addext", "subjectAltName=IP:127.0.0.1"], check=True, capture_output=True)
    key.chmod(0o600)
    front = ThreadingHTTPServer(("127.0.0.1", 0), Frontend)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert, key)
    front.socket = context.wrap_socket(front.socket, server_side=True)
    origin = f"https://127.0.0.1:{front.server_port}"
    manager = Manager(PROJECT / ".microduck", homepage_origin=origin)
    backend = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    backend.manager = manager
    for server in (front, backend):
        threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        return subprocess.run(["node", "scripts/verify-microduck-homepage.cjs"], cwd=PROJECT,
            env={**os.environ, "MICRODUCK_FRONTEND": origin, "MICRODUCK_PORT": str(backend.server_port),
                 "MICRODUCK_VERIFY_GITHUB": "1" if args.github else "0"}, timeout=600).returncode
    finally:
        for folder in manager._folders():
            if manager._process(folder):
                manager._stop(folder, True, "Homepage verification cleanup")
        for server in (front, backend):
            server.shutdown()
            server.server_close()
        manager.close()
        key.unlink(missing_ok=True)
        cert.unlink(missing_ok=True)


if __name__ == "__main__":
    raise SystemExit(main())

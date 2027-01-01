"""Run the actual official WASM physics in a browser Worker; no local training API."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import subprocess
import threading


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=Path(".microduck-validation/browser/site"))
    args = parser.parse_args()
    class Static(SimpleHTTPRequestHandler):
        def log_message(self, *_):
            pass
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Static, directory=str(args.site.resolve())))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        result = subprocess.run(["node", "scripts/verify-microduck-wasm.cjs"],
            env={**os.environ, "MICRODUCK_WASM_ORIGIN": f"http://127.0.0.1:{server.server_port}"}, timeout=300)
        return result.returncode
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    raise SystemExit(main())

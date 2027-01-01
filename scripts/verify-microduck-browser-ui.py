"""Developer-only static server + real browser UI integration checks."""
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import os,subprocess,threading
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=os.getcwd()))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
    result=subprocess.run(['node','scripts/verify-microduck-browser-ui.cjs'],env={**os.environ,'MICRODUCK_WASM_ORIGIN':f'http://127.0.0.1:{server.server_port}'},timeout=360)
finally:server.shutdown();server.server_close()
raise SystemExit(result.returncode)

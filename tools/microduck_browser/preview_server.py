"""Serve the isolated static trial; never expose a Python training API or repository root."""
import argparse
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT=Path(__file__).resolve().parents[2]
PRODUCTION='https://younghuni0117-cloud.github.io/mydesk/'
PUBLIC_PAGES={p.name for p in ROOT.glob('*.html')}

class StaticTrial(SimpleHTTPRequestHandler):
    def list_directory(self,path):
        self.send_error(404)
        return None

    def send_head(self):
        parsed=urlsplit(self.path)
        path=parsed.path
        if any(part.startswith('.') for part in path.split('/') if part):
            self.send_error(404)
            return None
        if path=='/':
            self.send_response(302)
            self.send_header('Location','/microduck-browser.html')
            self.end_headers()
            return None
        name=path.removeprefix('/')
        if name in PUBLIC_PAGES and name!='microduck-browser.html':
            self.send_response(302)
            self.send_header('Location',PRODUCTION+name+('?' + parsed.query if parsed.query else ''))
            self.end_headers()
            return None
        if name not in self.public_files:
            self.send_error(404)
            return None
        try:
            (Path(self.directory)/name).resolve().relative_to(Path(self.directory).resolve())
        except ValueError:
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cache-Control','no-cache')
        super().end_headers()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory',type=Path,default=ROOT/'.microduck-validation/phone-preview')
    parser.add_argument('--host',default='0.0.0.0')
    parser.add_argument('--port',type=int,default=3000)
    args=parser.parse_args()
    directory=args.directory.resolve()
    directory.relative_to(ROOT/'.microduck-validation')
    if not (directory/'microduck-browser.html').is_file():
        raise SystemExit('Run prepare_preview.py first')
    StaticTrial.public_files=set(json.loads((directory/'_preview-files.json').read_text()))
    with ThreadingHTTPServer((args.host,args.port),partial(StaticTrial,directory=str(directory))) as server:
        server.serve_forever()

if __name__=='__main__':
    main()

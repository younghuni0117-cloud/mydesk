"""Developer-only loopback server for real continuous-profile browser tests."""
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import argparse,os,subprocess,threading
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_):pass
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--suite',choices=['continuous','backups','layout','rewards','contacts','heights','audit','audit-ui','audit-resume','exploration','exploration-ui','reward-ablation','std-ablation','critic-ablation','long-trial','long-ui','production','live-view','live-layout','grounded','grounded-ui','compact-controls','chart-stage','stage-polish','fold-screens','attempt-goal'],default='continuous')
args=parser.parse_args()
script={'continuous':'verify-microduck-continuous.cjs','backups':'verify-microduck-browser-backups.cjs','layout':'verify-microduck-fold-layout.cjs','rewards':'verify-microduck-rewards.cjs','contacts':'verify-microduck-contacts.cjs','heights':'verify-microduck-heights.cjs','audit':'verify-microduck-audit.cjs','audit-ui':'verify-microduck-audit-ui.cjs','audit-resume':'verify-microduck-audit-resume.cjs','exploration':'verify-microduck-exploration.cjs','exploration-ui':'verify-microduck-exploration-ui.cjs','reward-ablation':'verify-microduck-reward-ablation.cjs','std-ablation':'verify-microduck-std-ablation.cjs','critic-ablation':'verify-microduck-critic-ablation.cjs','long-trial':'verify-microduck-long-trial.cjs','long-ui':'verify-microduck-long-ui.cjs','production':'verify-microduck-production.cjs','live-view':'verify-microduck-live-view.cjs','attempt-goal':'verify-microduck-attempt-goal.cjs','fold-screens':'verify-microduck-fold-screens.cjs','stage-polish':'verify-microduck-stage-polish.cjs','chart-stage':'verify-microduck-chart-stage.cjs','compact-controls':'verify-microduck-compact-controls.cjs','grounded-ui':'verify-microduck-grounded-ui.cjs','grounded':'verify-microduck-grounded.cjs','live-layout':'verify-microduck-live-layout.cjs'}[args.suite]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=os.getcwd()))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
    result=subprocess.run(['node','scripts/'+script],env={**os.environ,'MICRODUCK_WASM_ORIGIN':f'http://127.0.0.1:{server.server_port}'},timeout=1800 if args.suite=='long-trial' else 600)
finally:server.shutdown();server.server_close()
raise SystemExit(result.returncode)

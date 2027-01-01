"""Restart an isolated service while a real evaluation worker remains active."""
import http.cookiejar
import json
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import psutil

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from microduck_service.common import PROJECT


def main():
    reference=json.loads((PROJECT/".microduck-validation/eval-final-id.json").read_text())
    source=PROJECT/".microduck/runs"/reference["run_id"]
    with tempfile.TemporaryDirectory(dir=PROJECT/".microduck-validation") as directory:
        root=Path(directory)
        target=root/"runs"/source.name
        target.mkdir(parents=True)
        shutil.copyfile(source/"config.json",target/"config.json")
        shutil.copytree(source/"checkpoints",target/"checkpoints")
        (root/"cache").symlink_to(PROJECT/".microduck/cache",target_is_directory=True)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1",0));port=sock.getsockname()[1]
        command=[sys.executable,"-m","microduck_service.server","--port",str(port),"--data",str(root)]
        client=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        csrf="";server=None;pid=None;folder=None

        def api(path,data=None):
            req=urllib.request.Request(f"http://127.0.0.1:{port}/api/"+path,headers={"Content-Type":"application/json","X-Microduck-CSRF":csrf},data=json.dumps(data).encode() if data is not None else None)
            return json.load(client.open(req,timeout=10))

        def start():
            nonlocal csrf,server
            server=subprocess.Popen(command,cwd=PROJECT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            for _ in range(100):
                try:
                    csrf=api("connect",{"code":(root/"access-code").read_text().strip()})["csrf"]
                    return
                except (OSError,urllib.error.URLError):time.sleep(.1)
            raise TimeoutError("Isolated service failed to start")

        try:
            start()
            files=sorted(x.name for x in (target/"checkpoints").glob("*.pt"))[:3]
            task=api("evaluations",dict(run_id=source.name,checkpoints=files,duration_seconds=5,max_seconds=300))
            folder=root/"evaluations"/task["id"]
            deadline=time.monotonic()+180
            while time.monotonic()<deadline:
                before=api("evaluations/"+task["id"])
                assert before["status"]["process_alive"],before["status"]
                if before["status"]["stage"]=="environment":break
                time.sleep(.1)
            else:raise TimeoutError("Evaluation environment never started")
            pid=json.loads((folder/"process.json").read_text())["pid"]
            server.send_signal(signal.SIGINT);server.wait(timeout=10)
            assert psutil.Process(pid).is_running()
            start()
            after=api("evaluations/"+task["id"])
            assert after["status"]["process_alive"],after["status"]
            assert json.loads((folder/"process.json").read_text())["pid"]==pid
            api(f"evaluations/{task['id']}/stop",{})
            deadline=time.monotonic()+90
            while time.monotonic()<deadline:
                ended=api("evaluations/"+task["id"])
                if not ended["status"]["process_alive"]:break
                time.sleep(.2)
            assert ended["status"]["state"]=="stopped"
            record=dict(active_evaluation_survived_service_restart=True,same_worker_pid=True,
                        stopped=True,no_worker_remaining=not ended["status"]["process_alive"],android_tested=False)
            (PROJECT/".microduck-validation/evaluation-restart-check.json").write_text(json.dumps(record,indent=2)+"\n")
            print("Active evaluation survived service restart with the same PID and stopped",flush=True)
        finally:
            if server and server.poll() is None:
                if folder:
                    try:api(f"evaluations/{folder.name}/force",{})
                    except Exception:pass
                server.send_signal(signal.SIGINT);server.wait(timeout=10)
            if pid:
                try:
                    proc=psutil.Process(pid)
                    if str(folder) in proc.cmdline() and os.getpgid(pid)==pid:os.killpg(pid,signal.SIGKILL)
                except psutil.NoSuchProcess:pass


if __name__=="__main__":main()

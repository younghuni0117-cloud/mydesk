"""Verify service restart reattaches to a real detached CPU training process."""
import http.cookiejar
import json
from pathlib import Path
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
import urllib.error

import psutil

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from microduck_service.common import PROJECT


def main():
    with tempfile.TemporaryDirectory(dir=PROJECT / ".microduck-validation") as directory:
        root = Path(directory)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        command = [sys.executable, "-m", "microduck_service.server", "--port", str(port), "--data", str(root)]
        child = None
        run_id = None
        csrf = None
        client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

        def api(path, data=None):
            req = urllib.request.Request(f"http://127.0.0.1:{port}/api/{path}",
                   headers={"Content-Type": "application/json", "X-Microduck-CSRF": csrf or ""},
                   data=json.dumps(data).encode() if data is not None else None)
            return json.load(client.open(req, timeout=10))

        def start():
            nonlocal csrf, child
            child = subprocess.Popen(command, cwd=PROJECT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            for _ in range(100):
                try:
                    csrf = api("connect", {"code": (root/"access-code").read_text().strip()})["csrf"]
                    return
                except (OSError, urllib.error.URLError):
                    time.sleep(0.1)
            raise TimeoutError("Test service did not start")

        try:
            # Share the validated compiler cache; this test checks process persistence, not compile speed.
            (root/"cache").symlink_to(PROJECT/".microduck/cache", target_is_directory=True)
            start()
            run = api("runs", {"iterations": 10000, "rollout_steps": 8, "max_seconds": 300})
            run_id = run["id"]
            deadline = time.monotonic()+240
            while time.monotonic() < deadline:
                before = api("runs/"+run_id)
                if before["metrics"]:
                    break
                assert before["status"]["process_alive"], before["status"]
                time.sleep(0.5)
            else:
                raise TimeoutError("PPO did not start")
            pid = json.loads((root/"runs"/run_id/"process.json").read_text())["pid"]
            child.send_signal(signal.SIGINT)
            child.wait(timeout=10)
            assert psutil.Process(pid).is_running(), "Worker ended with service"
            start()
            after = api("runs/"+run_id)
            assert after["status"]["process_alive"]
            assert json.loads((root/"runs"/run_id/"process.json").read_text())["pid"] == pid
            api(f"runs/{run_id}/stop", {})
            deadline = time.monotonic()+90
            while time.monotonic() < deadline:
                stopped = api("runs/"+run_id)
                if not stopped["status"]["process_alive"]:
                    break
                time.sleep(0.5)
            assert stopped["status"]["state"] == "stopped"
            assert stopped["checkpoints"]
            evidence = dict(restart_reattached=True, worker_pid_preserved=True, stopped_state=stopped["status"]["state"],
                            process_alive=stopped["status"]["process_alive"],
                            final_environment_steps=stopped["status"]["environment_steps"],
                            final_checkpoint=stopped["status"]["checkpoint"], android_tested=False)
            (PROJECT/".microduck-validation/restart-check.json").write_text(json.dumps(evidence, indent=2)+"\n")
            print("Detached CPU worker survived service restart and stopped with a checkpoint", flush=True)
        finally:
            if run_id and child and child.poll() is None:
                try:
                    api(f"runs/{run_id}/force", {})
                except Exception:
                    pass
            if child and child.poll() is None:
                child.send_signal(signal.SIGINT)
                child.wait(timeout=10)
            if run_id:
                meta_path = root/"runs"/run_id/"process.json"
                if meta_path.exists():
                    meta = json.loads(meta_path.read_text())
                    try:
                        proc = psutil.Process(meta["pid"])
                        if str(root/"runs"/run_id) in proc.cmdline() and abs(proc.create_time()-meta["create_time"]) < .01:
                            proc.kill()
                    except psutil.NoSuchProcess:
                        pass


if __name__ == "__main__":
    main()

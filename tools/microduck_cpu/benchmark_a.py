"""Bounded, sequential official-engine CPU smoke benchmarks; not gait training."""
import argparse
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time

import psutil


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--timeout", type=int, default=900)
    args = parser.parse_args()
    if not 10 <= args.timeout <= 1800:
        parser.error("timeout must be 10..1800 seconds per process")
    root = args.output.resolve()
    root.mkdir(parents=True, exist_ok=True)
    here = Path(__file__).resolve().parent
    results = []
    for count in (1, 2, 4, 8):
        run = root / str(count)
        run.mkdir(exist_ok=True)
        (run / "probe-a.json").unlink(missing_ok=True)
        command = [sys.executable, str(here / "probe_a.py"), str(run),
                   "--num-envs", str(count), "--cache", str(root / "cache")]
        start = time.perf_counter()
        peak = 0
        cpu_s = 0.0
        timed_out = False
        with (run / "process.log").open("w") as log:
            child = subprocess.Popen(command, stdout=log, stderr=subprocess.STDOUT,
                                     env={**os.environ, "PYTHONUNBUFFERED": "1"}, start_new_session=True)
            process = psutil.Process(child.pid)
            while child.poll() is None:
                try:
                    peak = max(peak, process.memory_info().rss)
                    times = process.cpu_times()
                    cpu_s = times.user + times.system
                except psutil.NoSuchProcess:
                    pass
                if time.perf_counter() - start > args.timeout:
                    timed_out = True
                    os.killpg(child.pid, signal.SIGTERM)
                    try:
                        child.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        os.killpg(child.pid, signal.SIGKILL)
                        child.wait()
                    break
                time.sleep(0.2)
        elapsed = time.perf_counter() - start
        result_file = run / "probe-a.json"
        result = json.loads(result_file.read_text()) if result_file.exists() else {}
        result.update(num_envs=count, process_returncode=child.returncode,
                      timed_out=timed_out, process_wall_s=elapsed,
                      sampled_peak_rss_bytes=peak, sampled_cpu_s=cpu_s,
                      average_cpu_percent_one_core=100 * cpu_s / elapsed)
        if timed_out or child.returncode != 0:
            result["status"] = "failed"
        results.append(result)
        (root / "benchmark.json").write_text(json.dumps(results, indent=2) + "\n")
        print(json.dumps({k: v for k, v in result.items() if k not in ("traceback", "parameter_changes")}), flush=True)
        if result.get("status") != "passed":
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

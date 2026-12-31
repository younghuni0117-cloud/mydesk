"""Bound a locally constructed diagnostic subprocess and its process group."""
import os
from pathlib import Path
import shutil
import signal
import subprocess
import time

import psutil


def run_guarded(command, *, log, cwd, env, max_seconds, memory_mb, min_disk_mb=128, cancelled=None):
    start = time.monotonic()
    peak = 0
    cpu = {}
    reason = "completed"
    child = None
    try:
        with Path(log).open("w") as output:
            child = subprocess.Popen(command, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                                     stdout=output, stderr=subprocess.STDOUT, start_new_session=True)
            process = psutil.Process(child.pid)
            while child.poll() is None:
                if cancelled and cancelled():
                    reason = "interrupted"
                    break
                rss = 0
                try:
                    members = [process, *process.children(recursive=True)]
                    for member in members:
                        try:
                            rss += member.memory_info().rss
                            times = member.cpu_times()
                            key = (member.pid, member.create_time())
                            cpu[key] = max(cpu.get(key, 0), times.user + times.system)
                        except psutil.NoSuchProcess:
                            continue
                        except psutil.AccessDenied as exc:
                            raise RuntimeError("Cannot monitor diagnostic process resources on this system") from exc
                except psutil.NoSuchProcess:
                    pass
                peak = max(peak, rss)
                if rss > memory_mb * 2**20:
                    reason = "memory_limit"
                    break
                if time.monotonic() - start > max_seconds:
                    reason = "time_limit"
                    break
                if shutil.disk_usage(Path(log).parent).free < min_disk_mb * 2**20:
                    reason = "disk_limit"
                    break
                time.sleep(0.1)
            if reason == "completed" and child.poll() is not None and child.returncode != 0:
                reason = "exit_error"
    except BaseException:
        reason = "interrupted"
        raise
    finally:
        if child is not None:
            # The group was created by this invocation. Clean compiler/other descendants too.
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            child.wait(timeout=10)
    elapsed = time.monotonic() - start
    return dict(reason=reason, returncode=child.returncode, wall_seconds=elapsed,
                sampled_peak_tree_rss_bytes=peak, sampled_tree_cpu_seconds=sum(cpu.values()),
                sampled_cpu_percent_one_core=100 * sum(cpu.values()) / max(elapsed, 1e-6),
                sampling_seconds=0.1, scope="Sampled process-tree RSS/CPU; not a kernel memory quota")

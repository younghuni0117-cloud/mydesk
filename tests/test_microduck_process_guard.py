"""Exercise real diagnostic processes, limits and cleanup; no RL results are simulated."""
import os
from pathlib import Path
import sys
import tempfile
import time
import unittest

import psutil

from microduck_service.process_guard import run_guarded


class GuardTests(unittest.TestCase):
    def run_child(self, code, root, **limits):
        return run_guarded([sys.executable, "-c", code], log=root / "process.log", cwd=root,
                           env=os.environ.copy(), memory_mb=128, max_seconds=3, min_disk_mb=0, **limits)

    def test_exit_error_never_becomes_success(self):
        with tempfile.TemporaryDirectory() as folder:
            result = self.run_child("raise SystemExit(7)", Path(folder))
            self.assertEqual(result["reason"], "exit_error")
            self.assertEqual(result["returncode"], 7)

    def test_timeout_cleans_the_spawned_descendant(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            code = "import subprocess,sys,time; from pathlib import Path; p=subprocess.Popen([sys.executable,'-c','import time; time.sleep(30)']); Path('descendant.pid').write_text(str(p.pid)); time.sleep(30)"
            result = run_guarded([sys.executable, "-c", code], log=root / "process.log", cwd=root,
                                 env=os.environ.copy(), memory_mb=128, max_seconds=0.5, min_disk_mb=0)
            self.assertEqual(result["reason"], "time_limit")
            pid = int((root / "descendant.pid").read_text())
            deadline = time.monotonic() + 2
            while psutil.pid_exists(pid) and time.monotonic() < deadline:
                if psutil.Process(pid).status() == psutil.STATUS_ZOMBIE:
                    break
                time.sleep(0.05)
            self.assertTrue(not psutil.pid_exists(pid) or psutil.Process(pid).status() == psutil.STATUS_ZOMBIE)

    def test_memory_limit_counts_descendants(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            code = "import subprocess,sys,time; subprocess.Popen([sys.executable,'-c','import time; a=bytearray(64*1024*1024); time.sleep(30)']); time.sleep(30)"
            result = run_guarded([sys.executable, "-c", code], log=root / "process.log", cwd=root,
                                 env=os.environ.copy(), memory_mb=32, max_seconds=3, min_disk_mb=0)
            self.assertEqual(result["reason"], "memory_limit")
            self.assertGreater(result["sampled_peak_tree_rss_bytes"], 32 * 2**20)


if __name__ == "__main__":
    unittest.main()

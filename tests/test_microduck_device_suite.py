"""Preflight exclusion; fixture records are not evidence of successful training."""
from pathlib import Path
import tempfile
import unittest

from microduck_service.device_suite import verify
from microduck_service.server import Manager


class SuiteTests(unittest.TestCase):
    def test_busy_service_rejects_suite_without_changing_records_or_spawning_probes(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            record = root / "android-check.json"
            record.write_text('{"status":"passed","fixture":true}')
            original = record.read_bytes()
            manager = Manager(root)
            try:
                with self.assertRaises(BlockingIOError):
                    verify(root)
                self.assertEqual(record.read_bytes(), original)
                self.assertFalse((root / "device-check").exists())
            finally:
                manager.close()


if __name__ == "__main__":
    unittest.main()

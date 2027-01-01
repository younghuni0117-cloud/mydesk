"""Privacy and stale-evidence boundaries; fixtures are not training results."""
import json
from pathlib import Path
import platform
import tempfile
import unittest

from microduck_service.common import SOURCE_COMMIT, adapter_digest
from microduck_service.device_report import device_report, runtime_versions


class ReportTests(unittest.TestCase):
    def test_missing_corrupt_and_symlink_records_never_pass(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            self.assertFalse(device_report(root)["checks"]["cpu_training"]["passed_for_current_runtime"])
            (root / "android-check.json").write_text("{")
            self.assertEqual(device_report(root)["checks"]["cpu_training"]["recorded_status"], "no_record")
            (root / "private.json").write_text('{"status":"passed"}')
            (root / "android-check.json").unlink()
            (root / "android-check.json").symlink_to(root / "private.json")
            self.assertEqual(device_report(root)["checks"]["cpu_training"]["recorded_status"], "no_record")

    def test_export_allowlist_and_version_binding(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            evidence = dict(status="passed", machine=platform.machine(), kernel=platform.release(),
                            source_commit=SOURCE_COMMIT, adapter_digest=adapter_digest(), runtime_versions=runtime_versions(),
                            timestamp=1, run_id="PRIVATE_RUN", validation_directory="PRIVATE_PATH", token="PRIVATE_TOKEN")
            (root / "android-check.json").write_text(json.dumps(evidence))
            report = device_report(root)
            self.assertTrue(report["checks"]["cpu_training"]["passed_for_current_runtime"])
            self.assertNotIn("PRIVATE_", json.dumps(report))
            evidence["runtime_versions"] = {"torch": "different"}
            (root / "android-check.json").write_text(json.dumps(evidence))
            result = device_report(root)["checks"]["cpu_training"]
            self.assertEqual(result["recorded_status"], "passed")
            self.assertFalse(result["passed_for_current_runtime"])

    def test_suite_exports_only_finite_measurements_and_known_stages(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            suite = dict(status="failed", stage="official", error="PRIVATE_PATH", stages={
                "official": dict(reason="memory_limit", sampled_peak_tree_rss_bytes=123,
                                 wall_seconds=float("nan"), token="PRIVATE_TOKEN")})
            (root / "device-suite.json").write_text(json.dumps(suite))
            report = device_report(root)
            self.assertNotIn("PRIVATE_", json.dumps(report))
            self.assertEqual(report["suite"]["stage"], "official")
            self.assertNotIn("wall_seconds", report["suite"]["process_measurements"]["official"])


if __name__ == "__main__":
    unittest.main()

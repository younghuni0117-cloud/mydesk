"""Allowlisted device evidence; never export codes, paths, raw logs, or model files."""
import argparse
import importlib.metadata
import json
import math
import os
from pathlib import Path
import platform
import time

from .common import PROJECT, SOURCE_COMMIT, adapter_digest, write_json


def record(root, name):
    file = root / name
    if file.is_symlink() or not file.is_file() or file.stat().st_size > 262144:
        return {}
    try:
        value = json.loads(file.read_text())
        return value if isinstance(value, dict) else {}
    except (ValueError, OSError):
        return {}


def runtime_versions():
    versions = {}
    for package in ("torch", "mujoco", "mujoco-warp", "mjlab", "warp-lang", "rsl-rl-lib", "onnxruntime"):
        try:
            versions[package] = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError:
            versions[package] = None
    return versions


def device_report(root):
    root = Path(root)
    digest = adapter_digest()
    versions = runtime_versions()
    checks = {}
    for name, file in (("cpu_training", "android-check.json"), ("cpu_evaluation_export", "android-evaluation-check.json")):
        previous = record(root, file)
        status = previous.get("status")
        matches = bool(previous and previous.get("machine") == platform.machine()
                       and previous.get("kernel") == platform.release()
                       and previous.get("source_commit") == SOURCE_COMMIT
                       and previous.get("adapter_digest") == digest
                       and previous.get("runtime_versions") == versions)
        checks[name] = dict(recorded_status=status if status in ("passed", "failed", "running") else "no_record",
                            evidence_matches_runtime=matches,
                            passed_for_current_runtime=matches and status == "passed")
        stamp = previous.get("timestamp")
        if type(stamp) in (int, float) and math.isfinite(stamp):
            checks[name]["recorded_at_unix"] = stamp
    return dict(schema="mydesk-device-report-v1", generated_at_unix=time.time(),
                machine=platform.machine(), python=platform.python_version(), system=platform.system(),
                android_proot_declared=os.environ.get("MYDESK_ANDROID") == "1",
                source_commit=SOURCE_COMMIT, adapter_digest=digest, installed_versions=versions, checks=checks,
                unverified=["Android sustained background execution", "Browser WebGL performance", "Walking policy improvement", "Official Workshop integration"],
                scope="Local CPU smoke evidence only. A Linux report does not verify an Android device.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=PROJECT / ".microduck/android-report.json")
    args = parser.parse_args()
    report = device_report(PROJECT / ".microduck")
    write_json(args.output, report)
    print("Device report saved:", args.output)


if __name__ == "__main__":
    main()

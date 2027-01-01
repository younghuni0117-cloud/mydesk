"""Allowlisted device evidence; never export codes, paths, raw logs, or model files."""
import argparse
import hashlib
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


def suite_digest():
    digest = hashlib.sha256()
    for name in ("device_suite.py", "process_guard.py", "device_report.py"):
        digest.update(Path(__file__).with_name(name).read_bytes())
    return digest.hexdigest()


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
        checks[name] = dict(recorded_status=status if status in ("passed", "failed", "running", "pending", "interrupted") else "no_record",
                            evidence_matches_runtime=matches,
                            passed_for_current_runtime=matches and status == "passed")
        stamp = previous.get("timestamp")
        if type(stamp) in (int, float) and math.isfinite(stamp):
            checks[name]["recorded_at_unix"] = stamp
        if previous.get("failed_stage") in ("preflight", "official", "replay", "adapter", "evaluation"):
            checks[name]["failed_stage"] = previous["failed_stage"]
    suite = record(root, "device-suite.json")
    summary = {}
    if suite.get("status") in ("passed", "failed", "running", "interrupted"):
        summary["recorded_status"] = suite["status"]
        identity = suite.get("identity")
        summary["evidence_matches_runtime"] = bool(isinstance(identity, dict)
            and identity.get("source_commit") == SOURCE_COMMIT and identity.get("adapter_digest") == digest
            and identity.get("machine") == platform.machine() and identity.get("kernel") == platform.release()
            and identity.get("runtime_versions") == versions and identity.get("suite_digest") == suite_digest())
        if suite.get("stage") in ("preflight", "official", "replay", "adapter", "evaluation", "complete"):
            summary["stage"] = suite["stage"]
        summary["process_measurements"] = {}
        stages = suite.get("stages")
        if isinstance(stages, dict):
            for name in ("official", "replay"):
                item = stages.get(name)
                if not isinstance(item, dict):
                    continue
                safe = {}
                if item.get("reason") in ("completed", "exit_error", "time_limit", "memory_limit", "disk_limit", "interrupted"):
                    safe["reason"] = item["reason"]
                for key in ("wall_seconds", "sampled_peak_tree_rss_bytes", "sampled_tree_cpu_seconds",
                            "sampled_cpu_percent_one_core", "learning_environment_steps_per_s", "onnx_max_abs_error"):
                    value = item.get(key)
                    if type(value) in (int, float) and math.isfinite(value) and value >= 0:
                        safe[key] = value
                summary["process_measurements"][name] = safe
    return dict(schema="mydesk-device-report-v1", generated_at_unix=time.time(),
                machine=platform.machine(), python=platform.python_version(), system=platform.system(),
                android_proot_declared=os.environ.get("MYDESK_ANDROID") == "1",
                source_commit=SOURCE_COMMIT, adapter_digest=digest, installed_versions=versions, checks=checks,
                suite=summary,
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

"""Inspect a real completed CPU suite, then exercise real memory/interruption failures."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time

import psutil


def read(path):
    return json.loads(path.read_text())


def assert_clean(root):
    for process in psutil.process_iter(["cmdline"]):
        command = process.info["cmdline"] or []
        diagnostic = any(value in command for value in ("microduck_service.device_suite", "microduck_service.worker", "microduck_service.evaluator"))
        diagnostic = diagnostic or any(value.endswith(("/probe_a.py", "/replay_a.py")) for value in command)
        if diagnostic and any(str(root) in value for value in command):
            raise AssertionError("A suite process is still alive")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True, help="Existing real successful suite directory")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    root = args.data.resolve()
    suite = read(root / "device-suite.json")
    assert suite["status"] == "passed" and suite["stage"] == "complete"
    check = read(root / "android-check.json")
    results = Path(check["validation_directory"])
    official = read(results / "official/probe-a.json")
    replay = read(results / "replay/replay.json")
    assert official["status"] == "passed" and official["ppo_update"] and official["checkpoint_roundtrip"]
    assert official["reset"] and official["step"] and not official["cuda_available"]
    assert replay["optimizer_and_normalizer_exact"] and replay["onnx_provider"] == ["CPUExecutionProvider"]
    assert hashlib.sha256((results / "official/updated.pt").read_bytes()).hexdigest() == replay["checkpoint_sha256"]
    assert replay["onnx_input_shape"][-1] == 65 and replay["onnx_output_shape"][-1] == 15
    assert suite["stages"]["adapter"]["actor_weight_max_abs_delta"] > 0
    evaluation_id = suite["stages"]["evaluation"]["evaluation_id"]
    evaluation = read(root / "evaluations" / evaluation_id / "result.json")
    assert evaluation["complete"] and len(evaluation["policies"]) == 2
    assert all(policy["export"]["verified"] and len(policy["episodes"]) == 3 for policy in evaluation["policies"])
    assert_clean(root)

    faults = root.parent / (root.name + "-faults")
    faults.mkdir(exist_ok=True)
    memory = faults / "memory"
    with (faults / "memory.log").open("w") as log:
        process = subprocess.run([sys.executable, "-m", "microduck_service.device_suite", "--data", str(memory),
                                  "--memory-mb", "512", "--max-seconds", "30"], stdout=log, stderr=subprocess.STDOUT, timeout=45)
    assert process.returncode != 0
    memory_result = read(memory / "device-suite.json")
    assert memory_result["status"] == "failed" and memory_result["stages"]["official"]["reason"] == "memory_limit"
    assert read(memory / "android-check.json")["status"] == "failed"
    assert not read(memory / "android-report.json")["checks"]["cpu_training"]["passed_for_current_runtime"]
    assert_clean(memory)

    interrupted = faults / "interrupted"
    with (faults / "interrupted.log").open("w") as log:
        child = subprocess.Popen([sys.executable, "-m", "microduck_service.device_suite", "--data", str(interrupted),
                                  "--max-seconds", "30"], stdout=log, stderr=subprocess.STDOUT)
        try:
            deadline = time.monotonic() + 10
            while True:
                assert child.poll() is None and time.monotonic() < deadline
                children = psutil.Process(child.pid).children(recursive=True)
                if any(any(value.endswith("/probe_a.py") for value in item.cmdline()) for item in children):
                    break
                time.sleep(0.05)
            child.terminate()
            assert child.wait(timeout=10) != 0
        finally:
            if child.poll() is None:
                child.kill()
                child.wait(timeout=10)
    assert read(interrupted / "device-suite.json")["status"] == "interrupted"
    assert read(interrupted / "android-check.json")["status"] == "interrupted"
    assert_clean(interrupted)
    output = dict(all_passed=True, android_hardware_tested=False, successful_suite=suite["stages"],
                  cpu_only=True, checkpoint_restore_and_onnx=True, actual_observations=65, actual_actions=15,
                  evaluation_episodes=sum(len(p["episodes"]) for p in evaluation["policies"]),
                  memory_failure=memory_result["stages"]["official"], signal_interruption_cleaned=True,
                  scope="Linux CPU verification and fault handling; no gait improvement claim")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(output, indent=2) + "\n")
    print("Real CPU suite, memory failure and interruption cleanup passed")


if __name__ == "__main__":
    main()

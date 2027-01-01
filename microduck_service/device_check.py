"""Validate the real local adapter after the official device smoke/replay tests."""
import platform
import argparse
from pathlib import Path
import time

from .common import PROJECT, SOURCE_COMMIT, adapter_digest, read_json, write_json
from .server import Manager
from .device_report import runtime_versions


def main():
    root = PROJECT / ".microduck"
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, default=root / "device-check")
    args = parser.parse_args()
    official = read_json(args.results / "official/probe-a.json", {})
    replay = read_json(args.results / "replay/replay.json", {})
    if official.get("status") != "passed" or not replay.get("optimizer_and_normalizer_exact"):
        raise RuntimeError("Official CPU physics/PPO/replay tests must pass first")
    manager = Manager(root)
    run = manager.create({"iterations": 1, "max_seconds": 600})
    try:
        while True:
            result = manager.detail(run["id"])
            if not result["status"]["process_alive"]:
                break
            time.sleep(1)
        passed = result["status"]["state"] == "completed" and result["metrics"][-1]["actor_weight_max_abs_delta"] > 0
        record = dict(status="passed" if passed else "failed", source_commit=SOURCE_COMMIT,
                      adapter_digest=adapter_digest(), validation_directory=str(args.results.resolve()),
                      machine=platform.machine(), kernel=platform.release(), python=platform.python_version(),
                      run_id=run["id"], timestamp=time.time(), runtime_versions=runtime_versions(), scope="CPU smoke only; not gait or background endurance")
        write_json(root / "android-check.json", record)
        if not passed:
            raise RuntimeError(result["status"].get("error", "Adapter test failed; inspect the run log"))
        print("Official adapter PPO/update/checkpoint passed:", run["id"])
    finally:
        manager.close()


if __name__ == "__main__":
    main()

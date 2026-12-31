"""Device-side CPU evaluation/export smoke check; browser rendering is checked separately."""
import platform
import time

from .common import PROJECT, SOURCE_COMMIT, adapter_digest, read_json, write_json
from .device_report import runtime_versions
from .server import Manager


def main():
    root=PROJECT/".microduck"
    previous=read_json(root/"android-check.json", {})
    if previous.get("status")!="passed" or not previous.get("run_id"):
        raise RuntimeError("Run android-check.sh successfully before checking evaluation")
    manager=Manager(root)
    try:
        detail=manager.detail(previous["run_id"])
        files=detail["checkpoints"]
        selected=list(dict.fromkeys([files[0]["file"],files[-1]["file"]]))
        evaluation=manager.evaluate(dict(run_id=detail["id"],checkpoints=selected,duration_seconds=1,max_seconds=900,export_onnx=True))
        while True:
            result=manager.evaluation_detail(evaluation["id"])
            if not result["status"]["process_alive"]:
                break
            time.sleep(1)
        passed=result["status"]["state"]=="completed" and result["result"]["complete"] and all(p.get("export",{}).get("verified") for p in result["result"]["policies"])
        write_json(root/"android-evaluation-check.json", dict(status="passed" if passed else "failed",evaluation_id=evaluation["id"],
                   machine=platform.machine(),kernel=platform.release(),source_commit=SOURCE_COMMIT,
                   adapter_digest=adapter_digest(),runtime_versions=runtime_versions(),timestamp=time.time(),
                   profile=result["result"]["profile"],scope="CPU evaluation/pose/export only; browser WebGL and gait performance unverified"))
        if not passed:
            raise RuntimeError(result["status"].get("error") or "Device evaluation failed; inspect process.log")
        print("CPU evaluation, real model poses and ONNX comparison passed. Open the evaluation tab to check WebGL on this device.")
    finally:
        manager.close()


if __name__=="__main__":
    main()

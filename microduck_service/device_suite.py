"""One bounded, sequential real CPU verification suite. No Android success is inferred from Linux."""
import argparse
import os
from pathlib import Path
import platform
import signal
import sys
import threading
import time
import uuid

from .common import PROJECT, SOURCE_COMMIT, adapter_digest, read_json, write_json
from .device_report import device_report, runtime_versions, suite_digest
from .process_guard import run_guarded
from .server import Manager


def identity():
    return dict(source_commit=SOURCE_COMMIT, adapter_digest=adapter_digest(), machine=platform.machine(),
                suite_digest=suite_digest(),
                kernel=platform.release(), python=platform.python_version(), runtime_versions=runtime_versions(),
                timestamp=time.time(), scope="CPU smoke only; not gait, browser rendering or Android background endurance")


def verify(root, *, max_seconds=1200, memory_mb=2048, cancel=None):
    root = Path(root).resolve()
    cancel = cancel or threading.Event()
    manager = Manager(root)  # Reserve the same lock as the web service BEFORE any physics subprocess.
    run_id = None
    evaluation_id = None
    started = False
    stage = "preflight"
    results = root / "device-check" / uuid.uuid4().hex
    suite = dict(status="running", stage=stage, started_at_unix=time.time(), identity=identity(), stages={})

    def save():
        suite["stage"] = stage
        write_json(results / "suite.json", suite)
        write_json(root / "device-suite.json", suite)

    def managed_wait(kind, operation_id):
        deadline = time.monotonic() + max_seconds + 65
        while True:
            if cancel.is_set():
                raise InterruptedError("Verification interrupted by signal")
            detail = manager.detail(operation_id) if kind == "training" else manager.evaluation_detail(operation_id)
            if not detail["status"]["process_alive"]:
                return detail
            if time.monotonic() > deadline:
                raise RuntimeError("Managed process did not stop within its time limit and shutdown grace")
            time.sleep(0.25)

    try:
        if any(manager._process(folder) for folder in manager._folders()):
            raise RuntimeError("Existing training/evaluation is active. Stop it before running device verification.")
        results.mkdir(parents=True)
        started = True
        for name in ("android-check.json", "android-evaluation-check.json"):
            write_json(root / name, dict(status="pending", **identity()))
        save()
        cache = root / "cache"
        env = {**os.environ, "PYTHONUNBUFFERED": "1", "CUDA_VISIBLE_DEVICES": "", "HF_HUB_OFFLINE": "1",
               "WANDB_MODE": "disabled", "OMP_NUM_THREADS": "1", "OPENBLAS_NUM_THREADS": "1"}
        scripts = PROJECT / "tools/microduck_cpu"
        for name, command in (
            ("official", [sys.executable, str(scripts / "probe_a.py"), str(results / "official"), "--cache", str(cache)]),
            ("replay", [sys.executable, str(scripts / "replay_a.py"), str(results / "official/updated.pt"),
                        str(results / "replay"), "--cache", str(cache)]),
        ):
            if cancel.is_set():
                raise InterruptedError("Verification interrupted by signal")
            stage = name
            save()
            print(f"[{stage}] real CPU test started", flush=True)
            result = run_guarded(command, log=results / f"{name}.log", cwd=PROJECT, env=env,
                                 max_seconds=max_seconds, memory_mb=memory_mb, cancelled=cancel.is_set)
            suite["stages"][name] = result
            save()
            if result["reason"] == "interrupted":
                raise InterruptedError("Verification interrupted by signal")
            if result["reason"] != "completed" or result["returncode"] != 0:
                raise RuntimeError(f"{stage}: {result['reason']}. Inspect {stage}.log in this suite's local directory.")
        official = read_json(results / "official/probe-a.json", {})
        replay = read_json(results / "replay/replay.json", {})
        if official.get("status") != "passed" or not replay.get("optimizer_and_normalizer_exact"):
            raise RuntimeError("Official physics/PPO/checkpoint evidence is incomplete")
        suite["stages"]["official"]["learning_environment_steps_per_s"] = official["learning_environment_steps_per_s"]
        suite["stages"]["replay"]["onnx_max_abs_error"] = replay["onnx_max_abs_error"]

        stage = "adapter"
        save()
        print("[adapter] real flat CPU PPO update started", flush=True)
        run = manager.create(dict(iterations=1, max_seconds=max_seconds, memory_mb=memory_mb))
        run_id = run["id"]
        detail = managed_wait("training", run_id)
        metrics = detail.get("metrics") or []
        passed = (detail["status"]["state"] == "completed" and metrics
                  and metrics[-1].get("actor_weight_max_abs_delta", 0) > 0 and len(detail["checkpoints"]) >= 2)
        if not passed:
            raise RuntimeError("Adapter PPO/update/checkpoint failed; inspect the training process.log")
        suite["stages"][stage] = dict(status="passed", run_id=run_id,
                                     actor_weight_max_abs_delta=metrics[-1]["actor_weight_max_abs_delta"])
        write_json(root / "android-check.json", dict(status="passed", run_id=run_id,
                   validation_directory=str(results), **identity()))

        stage = "evaluation"
        save()
        print("[evaluation] independent CPU evaluation and ONNX comparison started", flush=True)
        selected = [detail["checkpoints"][0]["file"], detail["checkpoints"][-1]["file"]]
        evaluation = manager.evaluate(dict(run_id=run_id, checkpoints=selected, duration_seconds=1,
                                          max_seconds=max_seconds, export_onnx=True))
        evaluation_id = evaluation["id"]
        detail = managed_wait("evaluation", evaluation_id)
        result = detail.get("result") or {}
        policies = result.get("policies") or []
        if (detail["status"]["state"] != "completed" or not result.get("complete")
                or len(policies) != len(selected) or not all(p.get("export", {}).get("verified") for p in policies)):
            raise RuntimeError("Independent evaluation/export failed; inspect the evaluation process.log")
        suite["stages"][stage] = dict(status="passed", evaluation_id=evaluation_id,
                                     onnx_max_abs_errors=[p["export"]["max_abs_error"] for p in policies])
        write_json(root / "android-evaluation-check.json", dict(status="passed", evaluation_id=evaluation_id,
                   profile=result["profile"], **identity()))
        stage = "complete"
        suite["status"] = "passed"
    except BaseException as exc:
        if started:
            suite.update(status="interrupted" if isinstance(exc, (KeyboardInterrupt, InterruptedError)) else "failed",
                         error=f"{type(exc).__name__}: {exc}")
            target = "android-evaluation-check.json" if stage == "evaluation" else "android-check.json"
            write_json(root / target, dict(status=suite["status"], failed_stage=stage, **identity()))
        raise
    finally:
        try:
            if run_id:
                manager.stop(run_id, force=True, reason="Device suite cleanup")
            if evaluation_id:
                manager.stop_evaluation(evaluation_id, force=True, reason="Device suite cleanup")
            if started:
                suite["finished_at_unix"] = time.time()
                save()
                write_json(root / "android-report.json", device_report(root))
        finally:
            # Also covers a launch failing after Popen but before metadata/return-value assignment.
            for child in manager.children.values():
                if child.poll() is None:
                    try:
                        os.killpg(child.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                    child.wait(timeout=10)
            manager.close()
    return suite


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=PROJECT / ".microduck")
    parser.add_argument("--max-seconds", type=int, default=1200, help="per stage, 30..1800 seconds")
    parser.add_argument("--memory-mb", type=int, default=2048, help="sampled RSS limit, 512..16384 MiB")
    args = parser.parse_args()
    if not 30 <= args.max_seconds <= 1800 or not 512 <= args.memory_mb <= 16384:
        parser.error("max-seconds must be 30..1800; memory-mb must be 512..16384")

    cancel = threading.Event()

    def interrupted(signum, frame):
        cancel.set()

    signal.signal(signal.SIGINT, interrupted)
    signal.signal(signal.SIGTERM, interrupted)
    try:
        verify(args.data, max_seconds=args.max_seconds, memory_mb=args.memory_mb, cancel=cancel)
    except (Exception, KeyboardInterrupt) as exc:
        print(f"Verification did not pass: {exc}", file=sys.stderr)
        return 1
    print("CPU verification passed. Android background execution, WebGL and walking performance remain unverified.")
    print("Local report:", args.data / "android-report.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

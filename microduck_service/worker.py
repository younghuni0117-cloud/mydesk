"""One detached job. Run through the service; no shell commands accepted."""
import argparse
from dataclasses import asdict
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import signal
import shutil
import threading
import time
import traceback

from .common import ADAPTER_VERSION, SOURCE_COMMIT, TASK, adapter_digest, checkpoint_path, fingerprint, read_json, validate_config, write_json


class NormalStop(Exception):
    pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("run", type=Path)
    args = parser.parse_args()
    run = args.run.resolve()
    root = run.parent.parent
    config = validate_config(read_json(run / "config.json"))
    cache = root / "cache"
    cache.mkdir(exist_ok=True)
    os.environ.update(CUDA_VISIBLE_DEVICES="", HF_HUB_OFFLINE="1", WANDB_MODE="disabled",
                      OMP_NUM_THREADS=str(config["threads"]), OPENBLAS_NUM_THREADS=str(config["threads"]),
                      MKL_NUM_THREADS=str(config["threads"]), XDG_CACHE_HOME=str(cache),
                      MPLCONFIGDIR=str(cache / "matplotlib"), WARP_CACHE_PATH=str(cache / "warp"))
    started = time.time()
    stop = threading.Event()
    finished = threading.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())
    state = dict(state="starting", stage="imports", started_at=started, checkpoint=None,
                 completed_iterations=0, environment_steps=0, error=None)

    def status(**values):
        state.update(values)
        state["updated_at"] = time.time()
        state["elapsed_seconds"] = time.time() - started
        write_json(run / "status.json", state)

    status()
    import psutil

    def watchdog():
        process = psutil.Process()
        while not finished.wait(0.5):
            reason = None
            if process.memory_info().rss > config["memory_mb"] * 2**20:
                reason = "메모리 한도 초과"
            elif time.time()-started >= config["max_seconds"]:
                reason = "실행 시간 한도 도달"
            elif shutil.disk_usage(root).free < 128 * 2**20:
                reason = "저장 공간 부족"
            elif stop.is_set():
                reason = "정상 종료 signal 수신"
            if reason and not (run / "stop.request").exists():
                write_json(run / "stop.request", {"requested_at": time.time(), "reason": reason})
            request = read_json(run / "stop.request")
            if reason == "메모리 한도 초과" and os.getpgid(0) == os.getpid():
                os.killpg(os.getpid(), signal.SIGKILL)
            if request and time.time()-request["requested_at"] > 60 and os.getpgid(0) == os.getpid():
                os.killpg(os.getpid(), signal.SIGKILL)

    threading.Thread(target=watchdog, daemon=True).start()
    env = None
    runner = None
    completed = 0
    base_iterations = 0
    base_steps = 0
    latest = None
    try:
        import torch
        from mjlab.envs import ManagerBasedRlEnv
        from mjlab.rl import RslRlVecEnvWrapper
        from mjlab.rl.runner import MjlabOnPolicyRunner
        from mjlab.tasks.registry import load_runner_cls
        from mjlab.utils.os import dump_yaml
        from .engine import configs

        assert torch.version.cuda is None and not torch.cuda.is_available(), "CPU-only PyTorch required"
        expected = {"mjlab": "1.3.0", "mujoco": "3.10.0", "mujoco-warp": "3.8.1", "warp-lang": "1.12.0", "rsl-rl-lib": "5.0.1"}
        versions = {name: importlib.metadata.version(name) for name in expected}
        if versions != expected:
            raise RuntimeError("검증한 공식 엔진 버전과 다릅니다. CPU lockfile로 설치하세요.")
        torch.set_num_threads(config["threads"])
        torch.set_num_interop_threads(1)
        env_cfg, agent_cfg = configs(config)
        (run / "checkpoints").mkdir(exist_ok=True)
        status(stage="environment")
        env = ManagerBasedRlEnv(env_cfg, device="cpu")
        wrapped = RslRlVecEnvWrapper(env, clip_actions=agent_cfg.clip_actions)
        dump_yaml(run / "env.yaml", asdict(env_cfg))
        dump_yaml(run / "agent.yaml", asdict(agent_cfg))
        runner = load_runner_cls(TASK)(wrapped, asdict(agent_cfg), str(run / "tensorboard"), "cpu")
        provenance = dict(engine="A", task=TASK, source_commit=SOURCE_COMMIT, adapter=ADAPTER_VERSION,
                          adapter_digest=adapter_digest(), runtime_versions=versions,
                          torch=torch.__version__, device="cpu", layout="mouth-v1", actor_dim=65, action_dim=15,
                          physics_dt=env.physics_dt, control_dt=env.step_dt, config_fingerprint=fingerprint(config))
        write_json(run / "provenance.json", provenance)
        if config["mode"] != "new":
            path = checkpoint_path(root, config["checkpoint"])
            saved = torch.load(path, map_location="cpu", weights_only=False)
            info = saved["infos"]["mydesk"]
            if info["source_commit"] != SOURCE_COMMIT or info["adapter"] != ADAPTER_VERSION or info.get("adapter_digest") != adapter_digest():
                raise ValueError("Checkpoint code/model version mismatch")
            if config["mode"] == "resume":
                if info["config_fingerprint"] != fingerprint(config):
                    raise ValueError("Resume configuration mismatch; use a compatible warm start")
                runner.load(str(path), map_location="cpu")
                runner.alg.learning_rate = runner.alg.optimizer.param_groups[0]["lr"]
                base_iterations = info["completed_iterations"]
                base_steps = info["environment_steps"]
                runner.current_learning_iteration = base_iterations
            else:
                # Keep weights and observation normalizers; start fresh optimizer and counters.
                runner.load(str(path), load_cfg={"actor": True, "critic": True, "optimizer": False, "iteration": False}, map_location="cpu")
                env.common_step_counter = 0
                runner.current_learning_iteration = 0
        completed = base_iterations
        first_weight = next(runner.alg.actor.mlp.parameters()).detach().clone()
        batch = config["num_envs"] * config["rollout_steps"]

        def save_checkpoint():
            nonlocal latest
            name = f"checkpoint-{completed:08d}.pt"
            target = run / "checkpoints" / name
            info = {**provenance, "completed_iterations": completed,
                    "environment_steps": base_steps + (completed - base_iterations) * batch}
            if not target.exists():
                temp = target.with_suffix(".pt.tmp")
                MjlabOnPolicyRunner.save(runner, str(temp), infos={"mydesk": info})
                with temp.open("rb") as stream:
                    os.fsync(stream.fileno())
                temp.replace(target)
                write_json(target.with_suffix(".json"), {**info, "file": name,
                           "sha256": hashlib.sha256(target.read_bytes()).hexdigest(), "bytes": target.stat().st_size})
            latest = name
            status(checkpoint=name)

        # The official learning loop remains in charge of rollout and PPO. Checkpoint I/O is local/atomic.
        runner.save = lambda *_, **__: None
        original_log = runner.logger.log
        process = psutil.Process()
        process.cpu_percent()

        def log(**values):
            nonlocal completed
            original_log(**values)
            completed = values["it"] + 1
            duration = values["collect_time"] + values["learn_time"]
            rate = batch / duration
            mean_reward = sum(runner.logger.rewbuffer) / len(runner.logger.rewbuffer) if runner.logger.rewbuffer else None
            episode_length = sum(runner.logger.lenbuffer) / len(runner.logger.lenbuffer) if runner.logger.lenbuffer else None
            metric = dict(iteration=completed, local_iteration=completed-base_iterations,
                          environment_steps=base_steps+(completed-base_iterations)*batch,
                          steps_per_second=rate, mean_reward=mean_reward, episode_length=episode_length,
                          losses={key: float(value) for key, value in values["loss_dict"].items()},
                          learning_rate=float(values["learning_rate"]),
                          eta_seconds=max(0, config["iterations"]-(completed-base_iterations))*batch/rate,
                          cpu_percent=process.cpu_percent(), rss_bytes=process.memory_info().rss,
                          elapsed_seconds=time.time()-started, timestamp=time.time(),
                          actor_weight_max_abs_delta=float((next(runner.alg.actor.mlp.parameters()).detach()-first_weight).abs().max()))
            with (run / "metrics.jsonl").open("a") as stream:
                stream.write(json.dumps(metric, allow_nan=False) + "\n")
            status(state="running", stage="learning", completed_iterations=completed,
                   environment_steps=metric["environment_steps"], metric=metric)
            if completed % config["checkpoint_interval"] == 0:
                save_checkpoint()
            if stop.is_set() or (run / "stop.request").exists() or time.time()-started >= config["max_seconds"]:
                raise NormalStop()

        runner.logger.log = log
        save_checkpoint()  # Record the actual initial policy, including normalization state.
        status(state="running", stage="learning")
        if stop.is_set() or (run / "stop.request").exists():
            raise NormalStop()
        runner.learn(num_learning_iterations=config["iterations"], init_at_random_ep_len=False)
        save_checkpoint()
        status(state="completed", stage="complete")
    except NormalStop:
        if runner is not None:
            save_checkpoint()
        request = read_json(run / "stop.request", {})
        status(state="stopped", stage="stopped", reason=request.get("reason", "실행 시간 한도 또는 정상 중단 요청"))
    except Exception as exc:
        traceback.print_exc()
        status(state="failed", stage=state.get("stage"), error=f"{type(exc).__name__}: {exc}", checkpoint=latest)
        return 1
    finally:
        finished.set()
        stop.set()
        if env is not None:
            env.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

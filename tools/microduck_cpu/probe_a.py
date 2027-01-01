"""Run official flat-walking reset/step/PPO/save/load on CPU, or record failure."""
import argparse
import json
import os
import time
import traceback
from dataclasses import asdict
from pathlib import Path

os.environ["CUDA_VISIBLE_DEVICES"] = ""
os.environ["WANDB_MODE"] = "disabled"
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["OMP_NUM_THREADS"] = "1"
os.environ["OPENBLAS_NUM_THREADS"] = "1"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--num-envs", type=int, choices=(1, 2, 4, 8), default=1)
    parser.add_argument("--cache", type=Path)
    parser.add_argument("--checkpoint", type=Path, help="Resume a trusted checkpoint from this probe")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    cache = (args.cache or args.output / "cache").resolve()
    cache.mkdir(parents=True, exist_ok=True)
    os.environ["XDG_CACHE_HOME"] = str(cache)
    os.environ["MPLCONFIGDIR"] = str(cache / "matplotlib")
    os.environ["WARP_CACHE_PATH"] = str(cache / "warp")
    result = {"engine": "A", "task": "Mjlab-Velocity-Flat-MicroDuck", "status": "failed",
              "num_envs": args.num_envs,
              "stage": "imports", "reset": False, "step": False, "ppo_update": False,
              "checkpoint_roundtrip": False}
    env = None
    start = time.perf_counter()
    try:
        import torch
        import mjlab_microduck.tasks  # noqa: F401
        from mjlab.envs import ManagerBasedRlEnv
        from mjlab.rl import RslRlVecEnvWrapper
        from mjlab.tasks.registry import load_env_cfg, load_rl_cfg, load_runner_cls

        torch.set_num_threads(1)
        result.update(torch=torch.__version__, cuda_available=torch.cuda.is_available())
        assert torch.version.cuda is None, "CPU-only PyTorch required"
        cfg = load_env_cfg(result["task"])
        cfg.scene.num_envs = args.num_envs
        cfg.seed = 1
        result.update(physics_dt_s=cfg.sim.mujoco.timestep, decimation=cfg.decimation)
        result["stage"] = "environment_creation"
        env = ManagerBasedRlEnv(cfg, device="cpu")
        result["stage"] = "reset"
        env.reset()
        result["reset"] = True
        result["stage"] = "step"
        step_start = time.perf_counter()
        for _ in range(24):
            observations, rewards, terminated, truncated, extras = env.step(
                torch.zeros((args.num_envs, env.action_space.shape[-1]), device="cpu"))
            assert torch.isfinite(rewards).all()
            assert all(torch.isfinite(v).all() for v in observations.values())
        result["step"] = True
        result["rollout_elapsed_s"] = time.perf_counter() - step_start
        result["rollout_environment_steps_per_s"] = 24 * args.num_envs / result["rollout_elapsed_s"]
        result["stage"] = "ppo_update"
        rl = load_rl_cfg(result["task"])
        rl.seed = 1
        rl.logger = "tensorboard"
        rl.upload_model = False
        rl.num_steps_per_env = 24
        rl.algorithm.num_mini_batches = 1
        rl.algorithm.num_learning_epochs = 1
        runner_cls = load_runner_cls(result["task"])
        wrapped = RslRlVecEnvWrapper(env)
        runner = runner_cls(wrapped, asdict(rl), str(args.output), "cpu")
        if args.checkpoint:
            runner.load(str(args.checkpoint.resolve()))
            result["resumed_from"] = str(args.checkpoint)
            result["resume_common_step_counter"] = env.common_step_counter
        initial_path = args.output / "initial.pt"
        runner.save(str(initial_path))
        before = torch.load(initial_path, weights_only=False)
        learn_start = time.perf_counter()
        runner.learn(num_learning_iterations=1, init_at_random_ep_len=False)
        result["learning_elapsed_s"] = time.perf_counter() - learn_start
        result["learning_environment_steps_per_s"] = 24 * args.num_envs / result["learning_elapsed_s"]
        final_path = args.output / "updated.pt"
        runner.save(str(final_path))
        after = torch.load(final_path, weights_only=False)
        changes = {}
        for key in before:
            if isinstance(before[key], dict):
                for name, value in before[key].items():
                    other = after[key].get(name)
                    if torch.is_tensor(value) and torch.is_tensor(other) and value.is_floating_point():
                        changes[f"{key}/{name}"] = float((other - value).abs().max())
        result["parameter_changes"] = changes
        result["ppo_update"] = any(v > 0 for k, v in changes.items() if "weight" in k)
        assert result["ppo_update"], "No measured neural-network weight update"
        result["stage"] = "checkpoint_restore"
        restored_runner = runner_cls(wrapped, asdict(rl), str(args.output), "cpu")
        restored_runner.load(str(final_path))
        restored = restored_runner.alg.save()
        for key in ("actor_state_dict", "critic_state_dict"):
            for name, value in after[key].items():
                assert torch.equal(value, restored[key][name]), f"Restore mismatch {key}/{name}"
        result["saved_common_step_counter"] = after["infos"]["env_state"]["common_step_counter"]
        assert env.common_step_counter == result["saved_common_step_counter"]
        assert bool(restored["optimizer_state_dict"]["state"])
        result["optimizer_restored"] = True
        result["checkpoint_roundtrip"] = True
        result["status"] = "passed"
        result["stage"] = "complete"
    except Exception as exc:
        result["error"] = f"{type(exc).__name__}: {exc}"
        result["traceback"] = traceback.format_exc()
        print(result["traceback"], flush=True)
    finally:
        if env is not None:
            try:
                env.close()
            except Exception as exc:
                result["close_error"] = str(exc)
                result["status"] = "failed"
        result["elapsed_s"] = time.perf_counter() - start
        (args.output / "probe-a.json").write_text(json.dumps(result, indent=2) + "\n")
        print(json.dumps({k: v for k, v in result.items() if k != "traceback"}), flush=True)
    return 0 if result["status"] == "passed" else 1


if __name__ == "__main__":
    raise SystemExit(main())

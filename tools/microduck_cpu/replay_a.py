"""Replay a trusted probe checkpoint in a fresh official CPU environment (headless)."""
import argparse
from dataclasses import asdict
import hashlib
import json
import os
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkpoint", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--cache", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    cache = args.cache.resolve()
    os.environ.update(CUDA_VISIBLE_DEVICES="", WANDB_MODE="disabled", HF_HUB_OFFLINE="1",
                      OMP_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1",
                      XDG_CACHE_HOME=str(cache), MPLCONFIGDIR=str(cache / "matplotlib"),
                      WARP_CACHE_PATH=str(cache / "warp"))
    import torch
    import numpy as np
    import onnxruntime as ort
    import mjlab_microduck.tasks  # noqa: F401
    from mjlab.envs import ManagerBasedRlEnv
    from mjlab.rl import RslRlVecEnvWrapper
    from mjlab.tasks.registry import load_env_cfg, load_rl_cfg, load_runner_cls

    torch.set_num_threads(1)
    assert torch.version.cuda is None
    task = "Mjlab-Velocity-Flat-MicroDuck"
    cfg = load_env_cfg(task)
    cfg.scene.num_envs = 1
    cfg.seed = 101
    env = ManagerBasedRlEnv(cfg, device="cpu")
    try:
        wrapped = RslRlVecEnvWrapper(env)
        rl = load_rl_cfg(task)
        rl.logger = "tensorboard"
        rl.upload_model = False
        rl.algorithm.num_mini_batches = 1
        rl.algorithm.num_learning_epochs = 1
        runner = load_runner_cls(task)(wrapped, asdict(rl), str(args.output), "cpu")
        runner.load(str(args.checkpoint.resolve()))
        expected = torch.load(args.checkpoint, weights_only=False, map_location="cpu")
        actual = runner.alg.save()

        def equal(a, b):
            if torch.is_tensor(a):
                return torch.equal(a, b)
            if isinstance(a, dict):
                return a.keys() == b.keys() and all(equal(a[k], b[k]) for k in a)
            if isinstance(a, (list, tuple)):
                return len(a) == len(b) and all(equal(x, y) for x, y in zip(a, b))
            return a == b

        for key in ("actor_state_dict", "critic_state_dict", "optimizer_state_dict"):
            assert equal(expected[key], actual[key]), f"Checkpoint restore mismatch: {key}"
        counter = env.common_step_counter
        policy = runner.get_inference_policy(device="cpu")
        runner.export_policy_to_onnx(str(args.output), "replay-policy.onnx")
        ort_options = ort.SessionOptions()
        ort_options.intra_op_num_threads = 1
        ort_options.inter_op_num_threads = 1
        session = ort.InferenceSession(str(args.output / "replay-policy.onnx"),
                                      sess_options=ort_options, providers=["CPUExecutionProvider"])
        obs = wrapped.get_observations()
        frames = []
        max_export_error = 0.0
        with torch.inference_mode():
            for step in range(24):
                action = policy(obs)
                assert torch.isfinite(action).all()
                raw_input = torch.cat([obs[group] for group in policy.obs_groups], dim=-1).numpy()
                onnx_action = session.run(None, {session.get_inputs()[0].name: raw_input})[0]
                max_export_error = max(max_export_error, float(np.max(np.abs(onnx_action - action.numpy()))))
                assert np.allclose(onnx_action, action.numpy(), atol=1e-5, rtol=1e-4)
                obs, reward, done, _ = wrapped.step(action)
                robot = env.scene["robot"].data
                frames.append({"step": step + 1, "reward": float(reward[0]), "done": bool(done[0]),
                               "root_pos_m": robot.root_link_pos_w[0].tolist(),
                               "root_quat_wxyz": robot.root_link_quat_w[0].tolist(),
                               "joint_pos_rad": robot.joint_pos[0].tolist()})
        result = {"scope": "Fresh-process, headless checkpoint replay smoke test; not gait evaluation",
                  "checkpoint_sha256": hashlib.sha256(args.checkpoint.read_bytes()).hexdigest(),
                  "seed": 101, "device": "cpu", "optimizer_and_normalizer_exact": True,
                  "restored_common_step_counter": counter, "control_dt_s": env.step_dt,
                  "onnx_provider": session.get_providers(), "onnx_max_abs_error": max_export_error,
                  "onnx_observation_groups": policy.obs_groups,
                  "onnx_input_shape": session.get_inputs()[0].shape,
                  "onnx_output_shape": session.get_outputs()[0].shape,
                  "frames": frames}
        (args.output / "replay.json").write_text(json.dumps(result, indent=2) + "\n")
        print(json.dumps({k: v for k, v in result.items() if k != "frames"}))
    finally:
        env.close()


if __name__ == "__main__":
    main()

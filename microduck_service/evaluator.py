"""Independent CPU evaluation, official model replay traces and verified ONNX."""
import argparse
import gc
import hashlib
import json
import math
import os
from pathlib import Path
import signal
import threading
import time
import traceback
from dataclasses import asdict

from .common import SOURCE_COMMIT, TASK, adapter_digest, checkpoint_path, read_json, run_path, write_json
from .evaluation_store import profile
from .view_geometry import export_model, snapshot, write_binary


class StopEvaluation(Exception):
    pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    folder = parser.parse_args().folder.resolve()
    root = folder.parent.parent
    request = read_json(folder/"config.json")
    config = read_json(run_path(root, request["run_id"])/"config.json")
    cache = root/"cache"
    cache.mkdir(exist_ok=True)
    os.environ.update(CUDA_VISIBLE_DEVICES="", WANDB_MODE="disabled", HF_HUB_OFFLINE="1", OMP_NUM_THREADS="1",
                      OPENBLAS_NUM_THREADS="1", MKL_NUM_THREADS="1", XDG_CACHE_HOME=str(cache),
                      MPLCONFIGDIR=str(cache/"matplotlib"), WARP_CACHE_PATH=str(cache/"warp"))
    started = time.time()
    finished = threading.Event()
    stop = threading.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())
    state = dict(state="starting", stage="imports", started_at=started, completed_episodes=0,
                 total_episodes=len(request["checkpoints"])*len(request["seeds"]), error=None)

    def status(**values):
        state.update(values)
        state.update(updated_at=time.time(), elapsed_seconds=time.time()-started)
        write_json(folder/"status.json", state)

    status()
    report = dict(profile=profile(config, request), run_id=request["run_id"], complete=False,
                  source_commit=SOURCE_COMMIT, adapter_digest=adapter_digest(), policies=[])
    write_json(folder/"result.json", report)
    import psutil

    def guard():
        process = psutil.Process()
        while not finished.wait(.5):
            memory = process.memory_info().rss > request["memory_mb"]*2**20
            reason = "평가 메모리 한도 초과" if memory else "평가 실행 시간 한도" if time.time()-started > request["max_seconds"] else "평가 종료 signal" if stop.is_set() else None
            if reason and not (folder/"stop.request").exists():
                write_json(folder/"stop.request", dict(requested_at=time.time(), reason=reason))
            pending = read_json(folder/"stop.request")
            if (memory or (pending and time.time()-pending["requested_at"] > 60)) and os.getpgid(0) == os.getpid():
                os.killpg(os.getpid(), signal.SIGKILL)

    threading.Thread(target=guard, daemon=True).start()
    env = None
    try:
        import mujoco
        import numpy as np
        import torch
        from tensordict import TensorDict
        from mjlab.envs import ManagerBasedRlEnv
        from mjlab.rl import RslRlVecEnvWrapper
        from mjlab.tasks.registry import load_runner_cls
        from .engine import configs

        assert torch.version.cuda is None and not torch.cuda.is_available()
        torch.set_num_threads(1)
        torch.set_num_interop_threads(1)
        manifest = None
        for filename in request["checkpoints"]:
            path = checkpoint_path(root, {"run_id": request["run_id"], "file": filename})
            expected = read_json(path.with_suffix(".json"))
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            if digest != expected["sha256"]:
                raise ValueError("Checkpoint SHA-256 mismatch")
            item = dict(checkpoint=filename, checkpoint_sha256=digest, environment_steps=expected["environment_steps"], episodes=[])
            report["policies"].append(item)
            onnx_session = None
            max_onnx_error = 0.0
            for seed in request["seeds"]:
                if stop.is_set() or (folder/"stop.request").exists():
                    raise StopEvaluation()
                status(stage="environment", checkpoint=filename, seed=seed, episode_step=0)
                env_cfg, agent_cfg = configs({**config, "num_envs": 1, "seed": seed})
                env_cfg.auto_reset = False
                env_cfg.episode_length_s = request["duration_seconds"]
                env = ManagerBasedRlEnv(env_cfg, device="cpu")
                wrapped = RslRlVecEnvWrapper(env, clip_actions=agent_cfg.clip_actions)
                runner = load_runner_cls(TASK)(wrapped, asdict(agent_cfg), None, "cpu")
                runner.load(str(path), map_location="cpu")
                env.common_step_counter = 0
                policy = runner.get_inference_policy(device="cpu")
                before = {name: value.clone() for name, value in policy.state_dict().items()}
                if manifest is None:
                    manifest = export_model(env.sim.mj_model, folder)
                body_ids = [body["id"] for body in manifest["bodies"]]
                if [env.sim.mj_model.body(i).name for i in body_ids] != [body["name"] for body in manifest["bodies"]]:
                    raise RuntimeError("Compiled model body mapping changed between episodes")
                native = mujoco.MjData(env.sim.mj_model)
                if request["export_onnx"] and onnx_session is None:
                    import onnx
                    import onnxruntime as ort
                    from mjlab.rl.exporter_utils import get_base_metadata
                    from mjlab_microduck import layout
                    pending = path.stem+".onnx.pending"
                    runner.export_policy_to_onnx(str(folder), pending)
                    metadata = get_base_metadata(env, "local-evaluation")
                    if tuple(metadata["joint_names"]) != layout.JOINT_NAMES:
                        raise RuntimeError("Export joint order does not match the actual official layout")
                    graph = onnx.load(folder/pending)
                    tags = {**metadata, "task_id": TASK, "layout": layout.LAYOUT_NAME, "mouth": "robot",
                            "checkpoint_sha256": digest, "source_commit": SOURCE_COMMIT, "adapter_digest": adapter_digest(),
                            "control_dt_s": env.step_dt}
                    onnx.helper.set_model_props(graph, {key: value if isinstance(value, str) else json.dumps(value) for key, value in tags.items()})
                    onnx.save(graph, folder/pending)
                    options = ort.SessionOptions()
                    options.intra_op_num_threads = options.inter_op_num_threads = 1
                    onnx_session = ort.InferenceSession(str(folder/pending), sess_options=options, providers=["CPUExecutionProvider"])
                    if onnx_session.get_inputs()[0].shape != [1, 65] or onnx_session.get_outputs()[0].shape != [1, 15]:
                        raise RuntimeError("Unexpected export input/output dimensions")
                # Export/model loading must not consume the evaluation RNG stream.
                obs_dict, _ = env.reset(seed=seed)
                obs = TensorDict(obs_dict, batch_size=[1])
                poses, qpos, fidelity = snapshot(env, native, body_ids)
                frames, qposes, times = [poses], [qpos], [0.0]
                start_pos = env.scene["robot"].data.root_link_pos_w[0].detach().numpy().copy()
                previous = start_pos.copy()
                distance = reward_sum = speed_sum = error_sum = 0.0
                reasons = []
                fell = invalid = False
                count = 0
                status(state="running", stage="rollout")
                with torch.inference_mode():
                    for step in range(1, math.ceil(request["duration_seconds"]/env.step_dt)+1):
                        if stop.is_set() or (folder/"stop.request").exists():
                            raise StopEvaluation()
                        action = policy(obs)
                        if not torch.isfinite(action).all():
                            raise RuntimeError("Non-finite policy output")
                        if onnx_session:
                            inputs = torch.cat([obs[group] for group in policy.obs_groups], dim=-1).numpy()
                            exported = onnx_session.run(None, {onnx_session.get_inputs()[0].name: inputs})[0]
                            error = float(np.max(np.abs(exported-action.numpy())))
                            max_onnx_error = max(max_onnx_error, error)
                            if not np.allclose(exported, action.numpy(), atol=1e-5, rtol=1e-4):
                                raise RuntimeError("ONNX output mismatch with normalized PyTorch policy")
                        obs, reward, done, extras = wrapped.step(action)
                        count = step
                        robot = env.scene["robot"].data
                        current = robot.root_link_pos_w[0].detach().numpy().copy()
                        if not np.isfinite(current).all() or not torch.isfinite(reward).all():
                            invalid = True
                            reasons.append("non_finite_state")
                            break
                        distance += float(np.linalg.norm(current[:2]-previous[:2]))
                        previous = current
                        speed = float(robot.root_link_lin_vel_b[0, 0])
                        target = float(env.command_manager.get_command("twist")[0, 0])
                        speed_sum += speed
                        error_sum += abs(speed-target)
                        reward_sum += float(reward[0])
                        ended = bool(done[0])
                        if step % 2 == 0 or ended or step == math.ceil(request["duration_seconds"]/env.step_dt):
                            pose, qpos, error = snapshot(env, native, body_ids)
                            frames.append(pose)
                            qposes.append(qpos)
                            times.append(step*env.step_dt)
                            fidelity = max(fidelity, error)
                        if ended:
                            reasons = [name for name in env.termination_manager.active_terms if bool(env.termination_manager.get_term(name)[0])]
                            fell = "fell_over" in reasons
                            invalid = "nan_state" in reasons
                            break
                        if step % 25 == 0:
                            status(episode_step=step)
                if any(not torch.equal(value, policy.state_dict()[name]) for name, value in before.items()):
                    raise RuntimeError("Evaluation mutated policy weights or normalizer state")
                elapsed = count*env.step_dt
                terminated = bool(env.reset_terminated[0])
                survived = not terminated and not invalid and elapsed+1e-8 >= request["duration_seconds"]
                metrics = dict(seed=seed, episode_steps=count, episode_seconds=elapsed,
                    displacement_x_m=float(previous[0]-start_pos[0]), path_distance_m=distance,
                    displacement_speed_mps=float(previous[0]-start_pos[0])/elapsed,
                    mean_forward_velocity_body_mps=speed_sum/count, target_velocity_mae_mps=error_sum/count,
                    cumulative_reward=reward_sum, fell_over=fell, non_finite=invalid, termination_reasons=reasons,
                    survived_horizon=survived, policy_and_normalizer_unchanged=True)
                if invalid:
                    for key in ("displacement_x_m", "path_distance_m", "displacement_speed_mps", "mean_forward_velocity_body_mps", "target_velocity_mae_mps", "cumulative_reward"):
                        metrics[key] = None
                stem=f"{path.stem}-seed-{seed}"
                trace = dict(format="mujoco-body-poses-v1", checkpoint=filename, checkpoint_sha256=digest, seed=seed,
                    profile_id=report["profile"]["id"], body_ids=body_ids, frame_count=len(frames), times=times,
                    pose_stride=len(body_ids)*7, poses_file=stem+".bin", qpos=qposes, metrics=metrics,
                    pose_fidelity_max_error_m=fidelity, interpolation="none; recorded samples only")
                trace["poses_sha256"] = write_binary(folder/(stem+".bin"), np.stack(frames).astype("<f4").tobytes())
                write_json(folder/(stem+".json"), trace)
                item["episodes"].append({**metrics, "trace_file": stem+".json", "pose_fidelity_max_error_m": fidelity})
                status(completed_episodes=state["completed_episodes"]+1, episode_step=count)
                write_json(folder/"result.json", report)
                env.close()
                env = None
                del policy, runner, wrapped, native, before, obs
                gc.collect()
            episodes = item["episodes"]
            average = lambda key: None if any(row[key] is None for row in episodes) else sum(row[key] for row in episodes)/len(episodes)
            item["summary"] = {"seed_count": len(episodes), **{key: average(key) for key in
                ("displacement_x_m", "path_distance_m", "displacement_speed_mps", "target_velocity_mae_mps", "episode_steps", "cumulative_reward")},
                "fall_fraction": average("fell_over"), "non_finite_fraction": average("non_finite"), "survived_horizon_fraction": average("survived_horizon")}
            if onnx_session:
                final=path.stem+".onnx"
                (folder/(final+".pending")).replace(folder/final)
                item["export"] = dict(verified=True, file=final, max_abs_error=max_onnx_error,
                    providers=onnx_session.get_providers(), observation_shape=[1,65], action_shape=[1,15],
                    contract="official observation order + frozen normalizer + official action metadata; hardware untested")
            if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                raise RuntimeError("Source checkpoint changed during evaluation")
            write_json(folder/"result.json", report)
        report["complete"] = True
        write_json(folder/"result.json", report)
        status(state="completed", stage="complete")
        print(json.dumps({"evaluation": folder.name, "complete": True, "episodes": state["completed_episodes"]}), flush=True)
    except StopEvaluation:
        status(state="stopped", stage="stopped", reason=read_json(folder/"stop.request", {}).get("reason", "평가 중단"))
    except Exception as exc:
        traceback.print_exc()
        status(state="failed", error=f"{type(exc).__name__}: {exc}")
        return 1
    finally:
        finished.set()
        if env is not None:
            env.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Developer reference: compiled official model + actual BAM torque/friction in native MuJoCo.

Constant HOME target, no policy or walking controller. Delay/observation/reward/PPO are not validated here.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
CACHE = ROOT / ".microduck/cache"
CACHE.mkdir(parents=True, exist_ok=True)
os.environ.update(CUDA_VISIBLE_DEVICES="", OMP_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1",
                  XDG_CACHE_HOME=str(CACHE), MPLCONFIGDIR=str(CACHE / "matplotlib"), WARP_CACHE_PATH=str(CACHE / "warp"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    import mujoco
    import numpy as np
    import torch
    from mjlab.envs import ManagerBasedRlEnv
    from microduck_service.common import validate_config, SOURCE_COMMIT
    from microduck_service.engine import configs
    from mjlab_microduck import bam_servos, layout
    from mjlab_microduck.actuator.friction_dr_bam import FrictionDRBamActuator
    from mjlab_microduck.robot.microduck_constants import METAL_GEAR_PER_JOINT_MOTORS
    torch.set_num_threads(1)
    assert torch.version.cuda is None
    cfg, agent = configs(validate_config({}))
    env = ManagerBasedRlEnv(cfg, device="cpu")
    try:
        env.reset(seed=1)
        model = env.sim.mj_model
        qpos = env.sim.data.qpos[0].cpu().numpy().copy()
        qvel = env.sim.data.qvel[0].cpu().numpy().copy()
        carrier, models, names = bam_servos.resolve_joint_models(layout.JOINT_NAMES, "xl330", "m6", METAL_GEAR_PER_JOINT_MOTORS)
        bam_servos.vectorize_parameters(carrier, models, lambda value: torch.tensor(value, dtype=torch.float64))
        fixture = json.loads((ROOT / ".microduck-validation/browser/bam-reference.json").read_text())
        parameters = fixture["parameters"]
        act = carrier.actuator
        actuator = object.__new__(FrictionDRBamActuator)
        actuator._bam_model = carrier
        actuator._joint_models = models
        actuator.friction_scale = torch.ones((1, 1), dtype=torch.float64)
        ids, joints, qadr, dadr = [], [], [], []
        for name in layout.JOINT_NAMES:
            jid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, "robot/" + name)
            aid = next(i for i in range(model.nu) if int(model.actuator_trnid[i, 0]) == jid)
            if jid < 0:
                raise RuntimeError("Joint mapping missing")
            ids.append(aid);joints.append(jid);qadr.append(int(model.jnt_qposadr[jid]));dadr.append(int(model.jnt_dofadr[jid]))
        target = env.scene["robot"].data.default_joint_pos[0].cpu().numpy().copy()
        if len(target) != 15:
            raise RuntimeError("Unexpected HOME mapping")
        args.output.mkdir(parents=True, exist_ok=True)
        binary = args.output / "bam-model.mjb"
        mujoco.mj_saveModel(model, str(binary))
        data = mujoco.MjData(model)
        data.qpos[:] = qpos
        data.qvel[:] = qvel
        mujoco.mj_forward(model, data)
        previous = np.zeros(15)
        rows = []
        for _ in range(100):
            friction_force = np.zeros(model.nv)
            for i in range(data.nefc):
                if data.efc_type[i] == mujoco.mjtConstraint.mjCNSTR_FRICTION_DOF:
                    friction_force[data.efc_id[i]] += data.efc_force[i]
            external = -data.qfrc_bias[dadr] + data.qfrc_constraint[dadr] - friction_force[dadr]
            vel = torch.tensor(data.qvel[dadr].copy())
            vin = max(parameters["vin_min"], 7.5 - 0.1 * np.abs(previous).sum())
            act.vin = vin;act.kp = parameters["kp"]
            voltage = act.compute_control(torch.tensor(target), torch.tensor(data.qpos[qadr].copy()), vel, model.opt.timestep)
            torque = act.compute_torque(voltage, True, torch.tensor(data.qpos[qadr].copy()), vel)
            coeff = torch.exp(-torch.pow(torch.abs(vel) / carrier.dtheta_stribeck.value, carrier.alpha.value))
            friction = actuator._compute_friction_budget(torch.tensor(data.qfrc_actuator[dadr].copy()).unsqueeze(0),
                torch.tensor(external).unsqueeze(0), coeff.unsqueeze(0))[0]
            model.dof_frictionloss[dadr] = friction.numpy()
            model.dof_damping[dadr] = carrier.friction_viscous.value.numpy()
            data.ctrl[ids] = torque.numpy()
            previous = torque.numpy().copy()
            mujoco.mj_step(model, data)
            if not np.isfinite(data.qpos).all():
                raise RuntimeError("Native BAM bridge non-finite")
            rows.append(dict(qpos=data.qpos.tolist(), qvel=data.qvel.tolist(), motor_torque=previous.tolist(),
                             frictionloss=friction.tolist(), nefc=int(data.nefc)))
        result = dict(scope="Native/wasm BAM bridge comparison, constant HOME only; not full delayed RL environment",
                      source_commit=SOURCE_COMMIT, parameters=parameters, actuator_ids=ids, joint_ids=joints,
                      qpos_addresses=qadr, dof_addresses=dadr, initial_qpos=qpos.tolist(), initial_qvel=qvel.tolist(),
                      target=target.tolist(), vin=7.5, drop_gain=0.1, physics_timestep_s=model.opt.timestep,
                      binary_sha256=hashlib.sha256(binary.read_bytes()).hexdigest(), rows=rows)
        action = cfg.actions["joint_pos"]
        result["smoke_contract"] = dict(
            label="Explicit reduced-reward, noise-disabled browser smoke profile; not official default training",
            observation_dim=65, action_dim=15, hidden_dims=list(agent.actor.hidden_dims), activation=agent.actor.activation,
            action_scale=action.scale, use_default_offset=action.use_default_offset,
            action_clip="additional hard joint target limits for this browser smoke profile",
            joint_ranges=model.jnt_range[joints].tolist(), joint_limited=model.jnt_limited[joints].tolist(),
            observation_scales={name:term.scale for name,term in cfg.observations["actor"].terms.items()},
            target_speed=0.1, mouth_command=layout.MOUTH_CLOSED, control_decimation=cfg.decimation,
            reward_terms={name:dict(weight=cfg.rewards[name].weight, std=cfg.rewards[name].params.get("std"),
                function=cfg.rewards[name].func.__module__+"."+cfg.rewards[name].func.__name__)
                for name in ("track_linear_velocity", "track_angular_velocity", "upright", "action_rate_l2")},
            disabled_reward_terms=[name for name in cfg.rewards if name not in {"track_linear_velocity","track_angular_velocity","upright","action_rate_l2"}],
            fell_over_angle=cfg.terminations["fell_over"].params["limit_angle"], episode_seconds=1.0,
            fixed_action_delay=cfg.scene.entities["robot"].articulation.actuators[0].delay_min_lag,
            original_action_delay_range=[cfg.scene.entities["robot"].articulation.actuators[0].delay_min_lag,cfg.scene.entities["robot"].articulation.actuators[0].delay_max_lag],
            observation_noise=False, joint_velocity_observation_lag=1)
        (args.output / "bam-bridge-reference.json").write_text(json.dumps(result, indent=2) + "\n")
        print("Exported official compiled model and", len(rows), "native BAM bridge steps")
    finally:
        env.close()


if __name__ == "__main__":
    main()

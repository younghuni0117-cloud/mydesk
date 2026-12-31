"""Inspect the unmodified official walk scene; no claim of PPO validation."""
import argparse
import hashlib
import json
import time
from pathlib import Path

import mujoco
import numpy as np


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    scene = args.source.resolve() / "src/mjlab_microduck/robot/microduck/scene_walk.xml"
    model = mujoco.MjModel.from_xml_path(str(scene))
    data = mujoco.MjData(model)
    key = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_KEY, "STAND")
    if key < 0:
        raise RuntimeError("Official STAND keyframe missing")
    mujoco.mj_resetDataKeyframe(model, data, key)
    mujoco.mj_forward(model, data)
    initial = data.qpos.copy()
    actuators = []
    for i in range(model.nu):
        j = int(model.actuator_trnid[i, 0])
        actuators.append({
            "index": i,
            "name": model.actuator(i).name,
            "joint": model.joint(j).name,
            "range_rad": model.jnt_range[j].tolist(),
            "limited": bool(model.jnt_limited[j]),
            "ctrlrange": model.actuator_ctrlrange[i].tolist(),
            "forcerange": model.actuator_forcerange[i].tolist(),
            "gainprm": model.actuator_gainprm[i].tolist(),
            "biasprm": model.actuator_biasprm[i].tolist(),
            "home_rad": float(initial[model.jnt_qposadr[j]]),
        })
    start = time.perf_counter()
    for _ in range(1000):
        mujoco.mj_step(model, data)
        if not np.isfinite(data.qpos).all() or not np.isfinite(data.qvel).all():
            raise RuntimeError("Non-finite physics state")
    elapsed = time.perf_counter() - start
    result = {
        "scope": "Native CPU XML actuator physics only; NOT official BAM training environment or PPO",
        "mujoco": mujoco.__version__, "scene": str(scene.relative_to(args.source.resolve())),
        "scene_sha256": hashlib.sha256(scene.read_bytes()).hexdigest(),
        "nq": model.nq, "nv": model.nv, "nu": model.nu,
        "body_mass_kg": model.body_mass.tolist(), "total_mass_kg": float(model.body_mass.sum()),
        "body_inertia_kg_m2": model.body_inertia.tolist(),
        "geom_names": [model.geom(i).name for i in range(model.ngeom)],
        "geom_friction": model.geom_friction.tolist(),
        "geom_contype": model.geom_contype.tolist(), "geom_conaffinity": model.geom_conaffinity.tolist(),
        "xml_physics_timestep_s": model.opt.timestep,
        "initial_qpos": initial.tolist(), "actuators": actuators,
        "steps": 1000, "elapsed_s": elapsed, "physics_steps_per_s": 1000 / elapsed,
        "simulated_s": data.time, "qpos_delta_l2": float(np.linalg.norm(data.qpos - initial)),
        "finite": True,
        "warning_counts": [int(w.number) for w in data.warning],
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps({k: result[k] for k in ("scope", "nu", "total_mass_kg", "steps", "physics_steps_per_s", "finite")}))


if __name__ == "__main__":
    main()

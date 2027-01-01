"""Native reference of exactly the same unmodified XML; no BAM/training claim."""
import argparse
import json
from pathlib import Path

import mujoco


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    model = mujoco.MjModel.from_xml_path(str(args.source / "src/mjlab_microduck/robot/microduck/scene_walk.xml"))
    data = mujoco.MjData(model)
    key = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_KEY, "STAND")
    if key < 0:
        raise RuntimeError("STAND missing")
    mujoco.mj_resetDataKeyframe(model, data, key)
    mujoco.mj_forward(model, data)
    initial = data.qpos.tolist()
    early = []
    for _ in range(8):
        mujoco.mj_step(model, data)
        early.append(data.qpos.tolist())
    result = dict(mujoco=mujoco.__version__, nq=model.nq, nv=model.nv, nu=model.nu,
                  body_mass_kg=model.body_mass.tolist(), body_inertia_kg_m2=model.body_inertia.reshape(-1).tolist(),
                  physics_timestep_s=model.opt.timestep, initial_qpos=initial, early_qpos=early)
    args.output.write_text(json.dumps(result, indent=2) + "\n")


if __name__ == "__main__":
    main()

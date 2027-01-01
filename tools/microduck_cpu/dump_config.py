"""Save the selected official task defaults, including real reward weights."""
from dataclasses import asdict
import json
import os
from pathlib import Path
import sys

root = Path(sys.argv[1]).resolve()
root.mkdir(parents=True, exist_ok=True)
os.environ.update(CUDA_VISIBLE_DEVICES="", HF_HUB_OFFLINE="1", WANDB_MODE="disabled",
                  MPLCONFIGDIR=str(root / "cache" / "matplotlib"), XDG_CACHE_HOME=str(root / "cache"))

import mjlab_microduck.tasks  # noqa: E402,F401
from mjlab_microduck import layout  # noqa: E402
from mjlab.tasks.registry import load_env_cfg, load_rl_cfg  # noqa: E402
from mjlab.utils.os import dump_yaml  # noqa: E402

task = "Mjlab-Velocity-Flat-MicroDuck"
cfg = load_env_cfg(task)
rl = load_rl_cfg(task)
dump_yaml(root / "official-env.yaml", asdict(cfg))
dump_yaml(root / "official-agent.yaml", asdict(rl))
contract = {"task": task, "layout": layout.LAYOUT_NAME, "actor_observation_dim": layout.OBS_LEN,
            "actions": list(layout.JOINT_NAMES), "observation_slices": layout.OBS,
            "physics_timestep_s": cfg.sim.mujoco.timestep, "decimation": cfg.decimation,
            "control_timestep_s": cfg.sim.mujoco.timestep * cfg.decimation,
            "reward_initial_weights": {name: term.weight for name, term in cfg.rewards.items()},
            "note": "Initial official weights only. Curricula may change weights; YAML records functions and schedules."}
(root / "official-contract.json").write_text(json.dumps(contract, indent=2) + "\n")
print(json.dumps(contract))

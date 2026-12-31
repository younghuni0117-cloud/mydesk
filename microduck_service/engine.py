"""Official engine configuration adapter. No model, actuator or PPO substitution."""
from .common import TASK


def outside_flat_area(env):
    import torch
    pos = env.scene["robot"].data.root_link_pos_w - env.scene.env_origins
    return torch.linalg.vector_norm(pos[:, :2], dim=1) > 5.0


def configs(config):
    import mjlab_microduck.tasks  # noqa: F401
    from mjlab.tasks.registry import load_env_cfg, load_rl_cfg
    from mjlab.managers import TerminationTermCfg
    from mjlab_microduck import layout

    env = load_env_cfg(TASK)
    env.scene.num_envs = config["num_envs"]
    env.seed = config["seed"]
    env.curriculum = {}
    # Keep mandatory BAM field expansion, reset and zeroed encoder calibration.
    keep = {"reset_base", "reset_robot_joints", "reset_action_history", "expand_bam_friction_fields", "encoder_bias"}
    env.events = {key: value for key, value in env.events.items() if key in keep}
    if "encoder_bias" in env.events:
        env.events["encoder_bias"].params["bias_range"] = (0.0, 0.0)
    base = env.events["reset_base"].params["pose_range"]
    base.update(x=(0.0, 0.0), y=(0.0, 0.0), yaw=(0.0, 0.0))
    for term in env.observations["actor"].terms.values():
        if "max_angle_deg" in term.params:
            term.params["max_angle_deg"] = 0.0
    cmd = env.commands["twist"]
    cmd.ranges.lin_vel_x = (config["target_speed"], config["target_speed"])
    cmd.ranges.lin_vel_y = (0.0, 0.0)
    cmd.ranges.ang_vel_z = (0.0, 0.0)
    cmd.ranges.heading = None
    cmd.heading_command = False
    for name in ("rel_standing_envs", "rel_heading_envs", "rel_world_envs", "rel_forward_envs", "rel_turn_in_place_envs", "init_velocity_prob"):
        if hasattr(cmd, name):
            setattr(cmd, name, 0.0)
    for name in ("head_pose", "body_pose", "mouth"):
        term = env.commands[name]
        value = layout.MOUTH_CLOSED if name == "mouth" else 0.0
        term.ranges = tuple((value, value) for _ in term.ranges)
        if hasattr(term, "zero_command_prob"):
            term.zero_command_prob = 0.0
    for key, value in config["reward_overrides"].items():
        env.rewards[key].weight = value
    env.terminations["outside_flat_area"] = TerminationTermCfg(func=outside_flat_area)
    agent = load_rl_cfg(TASK)
    agent.seed = config["seed"]
    agent.logger = "tensorboard"
    agent.upload_model = False
    agent.num_steps_per_env = config["rollout_steps"]
    agent.algorithm.num_learning_epochs = config["epochs"]
    agent.algorithm.num_mini_batches = config["mini_batches"]
    agent.algorithm.learning_rate = config["learning_rate"]
    return env, agent

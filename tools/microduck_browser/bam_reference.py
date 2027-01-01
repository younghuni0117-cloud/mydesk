"""Export true BAM reference evaluations. These inputs are parity cases, not learning results."""
import argparse
import hashlib
import inspect
import json
import os
from pathlib import Path

os.environ["CUDA_VISIBLE_DEVICES"] = ""
_cache = Path(__file__).resolve().parents[2] / ".microduck-validation/browser/cache/matplotlib"
_cache.mkdir(parents=True, exist_ok=True)
os.environ["MPLCONFIGDIR"] = str(_cache)

import numpy as np
import torch
import mjlab.tasks  # Load the task entry points before importing their actuator classes.

from bam.actuator import VoltageControlledActuator
from bam.dynamixel.actuator import XL330SupplyCurrentLimitedActuator
from mjlab_microduck import bam_servos, layout
from mjlab_microduck.actuator.friction_dr_bam import FrictionDRBamActuator
from mjlab_microduck.robot.microduck_constants import METAL_GEAR_PER_JOINT_MOTORS, _BAM_ACTUATOR_KWARGS


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    assert torch.version.cuda is None
    torch.set_num_threads(1)
    joints = layout.JOINT_NAMES
    carrier, models, names = bam_servos.resolve_joint_models(joints, "xl330", "m6", METAL_GEAR_PER_JOINT_MOTORS)
    if not isinstance(carrier.actuator, XL330SupplyCurrentLimitedActuator):
        raise RuntimeError("Unsupported actuator family")
    if not all(getattr(carrier, key) for key in ("stribeck", "load_dependent", "directional", "quadratic")):
        raise RuntimeError("m6 flags changed")
    bam_servos.vectorize_parameters(carrier, models, lambda value: torch.tensor(value, dtype=torch.float64))
    parameters = dict(joints=joints, motor_names=names, p={key: value.value.tolist() for key, value in carrier.get_parameters().items()},
                      kp=_BAM_ACTUATOR_KWARGS["kp_fw"], error_gain=carrier.actuator.error_gain,
                      max_pwm=carrier.actuator.max_pwm, vin_min=_BAM_ACTUATOR_KWARGS["vin_min"])
    actuator = object.__new__(FrictionDRBamActuator)
    actuator._bam_model = carrier
    actuator._joint_models = models
    rng = np.random.default_rng(2027)
    cases = []
    for index in range(96):
        q = rng.uniform(-1, 1, 15)
        velocity = rng.uniform(-30, 30, 15)
        if index < 16:
            velocity[:] = (0, 0.001, -0.001, 0.2, -0.2, 4, -4, 30)[index % 8]
        previous = rng.uniform(-2, 2, 15)
        previous_actuator = rng.uniform(-2, 2, 15)
        external = rng.uniform(-4, 4, 15)
        target = q + rng.uniform(-4, 4, 15)
        base_vin = (6.5, 7.5, 8.2)[index % 3]
        drop = (0.0, 0.1, 0.2)[index % 3]
        kp_scale = (0.8, 1.0, 1.2)[index % 3]
        kd_scale = (0.8, 1.0, 1.2)[(index // 3) % 3]
        friction_scale = (0.5, 1.0, 1.5)[(index // 9) % 3]
        inp = dict(target=target.tolist(), position=q.tolist(), velocity=velocity.tolist(), previous_motor_torque=previous.tolist(),
                   previous_actuator_torque=previous_actuator.tolist(), external_torque=external.tolist(), vin=base_vin,
                   drop_gain=drop, kp_scale=kp_scale, kd_scale=kd_scale, friction_scale=friction_scale)
        effective_vin = max(parameters["vin_min"], base_vin - drop * np.abs(previous).sum())
        act = carrier.actuator
        act.vin = effective_vin
        act.kp = parameters["kp"] * kp_scale
        scaled_velocity = torch.tensor(velocity * kd_scale, dtype=torch.float64)
        control = act.compute_control(torch.tensor(target), torch.tensor(q), scaled_velocity, 0.005)
        torque = act.compute_torque(control, True, torch.tensor(q), scaled_velocity)
        coeff = torch.exp(-torch.pow(torch.abs(torch.tensor(velocity)) / carrier.dtheta_stribeck.value, carrier.alpha.value))
        actuator.friction_scale = torch.tensor([[friction_scale]], dtype=torch.float64)
        friction = actuator._compute_friction_budget(torch.tensor(previous_actuator).unsqueeze(0),
                      torch.tensor(external).unsqueeze(0), coeff.unsqueeze(0))[0]
        expected = dict(vin=effective_vin, duty=act.duty_cycle.tolist(), control=control.tolist(), motor_torque=torque.tolist(),
                        frictionloss=friction.tolist(), damping=carrier.friction_viscous.value.tolist())
        cases.append(dict(input=inp, expected=expected))
    files = [inspect.getfile(VoltageControlledActuator), inspect.getfile(XL330SupplyCurrentLimitedActuator), inspect.getfile(FrictionDRBamActuator)]
    result = dict(scope="Pure actuator-math parity only; no MuJoCo closed-loop or PPO claim", parameters=parameters, cases=cases,
                  source_sha256={Path(file).name + f"-{i}": hashlib.sha256(Path(file).read_bytes()).hexdigest() for i, file in enumerate(files)})
    args.output.write_text(json.dumps(result, indent=2) + "\n")
    print("Generated", len(cases), "actual BAM reference cases,", len(joints), "joints; not training metrics")


if __name__ == "__main__":
    main()

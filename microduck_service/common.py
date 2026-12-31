import hashlib
import json
import math
from pathlib import Path
import re
import tempfile
import os

PROJECT = Path(__file__).resolve().parents[1]
SOURCE_COMMIT = "5cb94acc14fdaeca0e0e2b20e076b18761db0aaf"
ADAPTER_VERSION = "flat-cpu-v1"
TASK = "Mjlab-Velocity-Flat-MicroDuck"
ACTIVE = {"starting", "running", "stopping"}
DEFAULTS = dict(num_envs=1, iterations=10, seed=1, rollout_steps=24, epochs=1,
                mini_batches=1, learning_rate=0.001, target_speed=0.1,
                checkpoint_interval=5, max_seconds=600, memory_mb=2048, threads=1,
                mode="new", checkpoint=None, reward_overrides={})
LIMITS = dict(num_envs=(1, 8), iterations=(1, 100000), seed=(0, 2147483647),
              rollout_steps=(8, 256), epochs=(1, 10), mini_batches=(1, 16),
              learning_rate=(0.000001, 0.01), target_speed=(0.0, 0.4),
              checkpoint_interval=(1, 10000), max_seconds=(30, 86400),
              memory_mb=(512, 16384), threads=(1, 2))


def read_json(path, default=None):
    try:
        return json.loads(Path(path).read_text())
    except FileNotFoundError:
        return default


def write_json(path, data):
    path = Path(path)
    fd, name = tempfile.mkstemp(prefix=".write-", dir=path.parent)
    temp = Path(name)
    try:
        with os.fdopen(fd, "w") as stream:
            stream.write(json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2) + "\n")
            stream.flush()
            os.fsync(stream.fileno())
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def reward_defaults():
    return read_json(PROJECT / "docs/microduck/evidence/config/official-contract.json")["reward_initial_weights"]


def validate_config(data):
    if not isinstance(data, dict) or set(data) - DEFAULTS.keys():
        raise ValueError("알 수 없는 설정 항목입니다.")
    cfg = {**DEFAULTS, **data}
    for name, (low, high) in LIMITS.items():
        value = cfg[name]
        expected = (int, float) if name in ("learning_rate", "target_speed") else (int,)
        if isinstance(value, bool) or not isinstance(value, expected) or not math.isfinite(value) or not low <= value <= high:
            raise ValueError(f"{name}: {low}~{high} 범위의 유효한 수가 필요합니다.")
    if cfg["num_envs"] not in (1, 2, 4, 8):
        raise ValueError("환경 수는 1/2/4/8 중 선택하세요.")
    batch = cfg["num_envs"] * cfg["rollout_steps"]
    if batch % cfg["mini_batches"] or batch // cfg["mini_batches"] < 2:
        raise ValueError("전체 rollout 배치는 mini-batch 수로 나누어져야 하며 각 배치는 2개 이상입니다.")
    if cfg["mode"] not in ("new", "resume", "warm_start"):
        raise ValueError("학습 모드가 올바르지 않습니다.")
    cp = cfg["checkpoint"]
    if cfg["mode"] == "new" and cp is not None:
        raise ValueError("새 학습은 checkpoint를 지정하지 않습니다.")
    if cfg["mode"] != "new" and (not isinstance(cp, dict) or set(cp) != {"run_id", "file"}):
        raise ValueError("재개할 로컬 checkpoint를 선택하세요.")
    weights = cfg["reward_overrides"]
    if not isinstance(weights, dict) or set(weights) - reward_defaults().keys():
        raise ValueError("공식 설정에 존재하는 reward만 변경할 수 있습니다.")
    for value in weights.values():
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or abs(value) > 100:
            raise ValueError("Reward 가중치는 -100~100의 유한한 수여야 합니다.")
    return cfg


def run_path(root, run_id):
    if not isinstance(run_id, str) or not re.fullmatch(r"[0-9a-f]{32}", run_id):
        raise ValueError("유효하지 않은 run ID입니다.")
    path = (Path(root) / "runs" / run_id).resolve()
    if path.parent != (Path(root) / "runs").resolve():
        raise ValueError("작업 경로를 벗어날 수 없습니다.")
    return path


def checkpoint_path(root, reference):
    if not isinstance(reference, dict) or set(reference) != {"run_id", "file"}:
        raise ValueError("유효하지 않은 checkpoint입니다.")
    name = reference["file"]
    if not isinstance(name, str) or not re.fullmatch(r"checkpoint-\d{8}\.pt", name):
        raise ValueError("이 서비스가 생성한 PT checkpoint만 사용할 수 있습니다.")
    folder = run_path(root, reference["run_id"]) / "checkpoints"
    path = (folder / name).resolve()
    if path.parent != folder.resolve() or not path.is_file():
        raise ValueError("Checkpoint가 없거나 허용되지 않은 경로입니다.")
    return path


def fingerprint(cfg):
    excluded = {"iterations", "checkpoint_interval", "max_seconds", "memory_mb", "threads", "mode", "checkpoint"}
    payload = {k: v for k, v in cfg.items() if k not in excluded}
    payload.update(source_commit=SOURCE_COMMIT, adapter=ADAPTER_VERSION, adapter_digest=adapter_digest(), layout="mouth-v1")
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def adapter_digest():
    digest = hashlib.sha256()
    for name in ("common.py", "engine.py", "worker.py"):
        digest.update(name.encode())
        digest.update(Path(__file__).with_name(name).read_bytes())
    return digest.hexdigest()

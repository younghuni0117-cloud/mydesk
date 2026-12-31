"""Evaluation schema and storage boundaries; independent of training compatibility."""
import hashlib
import json
from pathlib import Path
import re

from .common import adapter_digest, checkpoint_path, fingerprint, read_json, run_path

SEEDS = (101, 202, 303)
VERSION = "flat-evaluation-v1"


def evaluation_path(root, evaluation_id):
    path = run_path(root, evaluation_id)
    parent = (Path(root).resolve()/"evaluations").resolve()
    result = (parent/path.name).resolve()
    if result.parent != parent:
        raise ValueError("평가 경로를 벗어날 수 없습니다.")
    return result


def validate_evaluation(root, data):
    allowed = {"run_id", "checkpoints", "duration_seconds", "max_seconds", "export_onnx"}
    if not isinstance(data, dict) or set(data)-allowed or not {"run_id", "checkpoints"} <= data.keys():
        raise ValueError("평가 요청 항목이 올바르지 않습니다.")
    run = run_path(root, data["run_id"])
    config = read_json(run / "config.json")
    if not config:
        raise ValueError("평가할 학습 작업이 없습니다.")
    files = data["checkpoints"]
    if not isinstance(files, list) or not 1 <= len(files) <= 3 or any(not isinstance(x, str) for x in files) or len(set(files)) != len(files):
        raise ValueError("Checkpoint는 중복 없이 1~3개 선택하세요.")
    for name in files:
        path = checkpoint_path(root, {"run_id": run.name, "file": name})
        meta = read_json(path.with_suffix(".json"), {})
        if meta.get("adapter_digest") != adapter_digest() or meta.get("config_fingerprint") != fingerprint(config):
            raise ValueError("현재 코드·학습 설정과 호환되는 checkpoint만 평가할 수 있습니다.")
    duration = data.get("duration_seconds", 5)
    limit = data.get("max_seconds", 600)
    if type(duration) is not int or not 1 <= duration <= 10:
        raise ValueError("평가 horizon은 1~10초 정수입니다.")
    if type(limit) is not int or not 30 <= limit <= 1800:
        raise ValueError("평가 실행 한도는 30~1800초입니다.")
    export = data.get("export_onnx", False)
    if type(export) is not bool:
        raise ValueError("export_onnx는 boolean입니다.")
    return dict(run_id=run.name, checkpoints=files, duration_seconds=duration, max_seconds=limit,
                seeds=list(SEEDS), export_onnx=export, memory_mb=config["memory_mb"])


def profile(config, request):
    result = dict(version=VERSION, seeds=list(SEEDS), duration_seconds=request["duration_seconds"],
                  training_fingerprint=fingerprint(config), policy="deterministic mean; frozen normalizer",
                  reset="fresh official environment for each checkpoint and seed", auto_reset=False,
                  survival_definition="No physical termination or NaN before the requested horizon; not walking success")
    digest = hashlib.sha256()
    for name in ("evaluation_store.py", "view_geometry.py", "evaluator.py"):
        digest.update(Path(__file__).with_name(name).read_bytes())
    result["evaluation_code_sha256"] = digest.hexdigest()
    result["id"] = hashlib.sha256(json.dumps(result, sort_keys=True).encode()).hexdigest()
    return result


def evaluation_file(root, evaluation_id, name):
    allowed = name in {"model.json", "model.bin", "result.json"} or re.fullmatch(
        r"checkpoint-\d{8}(?:-seed-(?:101|202|303)\.(?:json|bin)|\.onnx)", name)
    if not allowed:
        raise ValueError("허용되지 않은 평가 파일입니다.")
    folder = evaluation_path(root, evaluation_id)
    path = (folder/name).resolve()
    if path.parent != folder.resolve() or not path.is_file():
        raise ValueError("평가 파일이 아직 없거나 허용되지 않은 경로입니다.")
    if path.suffix == ".onnx":
        report = read_json(folder / "result.json", {})
        if not any(item.get("export", {}).get("verified") and item["export"]["file"] == name for item in report.get("policies", [])):
            raise ValueError("출력 일치 검증이 완료된 ONNX만 다운로드할 수 있습니다.")
    return path

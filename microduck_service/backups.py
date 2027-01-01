"""Checkpoint-only packages and authenticated, unpublished GitHub draft backups."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
import uuid
import zipfile

import psutil

from .common import SOURCE_COMMIT, adapter_digest, checkpoint_path, fingerprint, read_json, run_path, validate_config, write_json


def digest(file):
    result = hashlib.sha256()
    with Path(file).open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()


def folder(root, identifier):
    if not isinstance(identifier, str) or not re.fullmatch(r"[0-9a-f]{32}", identifier):
        raise ValueError("잘못된 백업 ID")
    base = Path(root).resolve() / "backups"
    target = base / identifier
    if target.is_symlink() or not target.resolve().is_relative_to(base):
        raise ValueError("백업 경로 이탈")
    return target


def checked(file, base, limit):
    if file.is_symlink() or not file.resolve().is_relative_to(base.resolve()) or not file.is_file() or file.stat().st_size > limit:
        raise ValueError("백업 파일 경로·크기 확인에 실패했습니다.")
    return file


def detail(root, identifier):
    target = folder(root, identifier)
    meta = read_json(target / "metadata.json")
    if not meta:
        raise ValueError("백업이 없습니다.")
    if meta["github_state"] == "uploading":
        process = read_json(target / "process.json", {})
        alive = False
        try:
            proc = psutil.Process(process["pid"])
            alive = (abs(proc.create_time() - process["create_time"]) < 0.01 and proc.status() != psutil.STATUS_ZOMBIE
                     and "microduck_service.backups" in proc.cmdline() and str(target) in proc.cmdline())
        except (KeyError, psutil.NoSuchProcess, psutil.AccessDenied):
            pass
        if not alive and time.time() - meta.get("upload_started_at", 0) > 5:
            meta.update(github_state="failed", error="GitHub 백업 프로세스가 종료되었습니다. 로컬 ZIP은 유지됩니다.")
            write_json(target / "metadata.json", meta)
    return meta


def listing(root):
    base = Path(root) / "backups"
    if not base.exists():
        return []
    return [detail(root, path.name) for path in sorted(base.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True)
            if re.fullmatch(r"[0-9a-f]{32}", path.name) and not path.is_symlink()][:100]


def create(root, data):
    if not isinstance(data, dict) or set(data) != {"run_id", "file"}:
        raise ValueError("백업할 run_id와 checkpoint file만 지정하세요.")
    root = Path(root).resolve()
    run = run_path(root, data["run_id"])
    source = checkpoint_path(root, data)
    checked(source, run, 256 * 2**20)
    meta = read_json(checked(source.with_suffix(".json"), run, 2**20))
    config = validate_config(read_json(checked(run / "config.json", run, 2**20)))
    if (meta.get("source_commit") != SOURCE_COMMIT or meta.get("adapter_digest") != adapter_digest()
            or meta.get("config_fingerprint") != fingerprint(config)):
        raise ValueError("현재 공식 코드·adapter와 호환되는 checkpoint만 백업할 수 있습니다.")
    source_sha = digest(source)
    if source_sha != meta.get("sha256"):
        raise ValueError("Checkpoint SHA-256이 원본 metadata와 다릅니다.")
    base = root / "backups"
    base.mkdir(exist_ok=True)
    if len(list(base.iterdir())) >= 100 or shutil.disk_usage(root).free < source.stat().st_size + 128 * 2**20:
        raise ValueError("백업 개수/저장 공간 한도를 확인하세요.")
    target = folder(root, uuid.uuid4().hex)
    target.mkdir()
    try:
        records = []
        metrics = run / "metrics.jsonl"
        if metrics.exists():
            checked(metrics, run, 1024 * 2**20)
            with metrics.open("rb") as stream:
                offset = max(0, metrics.stat().st_size - 2 * 2**20)
                stream.seek(offset)
                lines = stream.read().decode(errors="replace").splitlines()
            if offset:
                lines = lines[1:]
            for line in lines[-2000:]:
                try:
                    item = json.loads(line)
                    records.append({key: item[key] for key in ("iteration", "environment_steps", "mean_reward", "episode_length", "steps_per_second", "actor_weight_max_abs_delta")
                                    if type(item.get(key)) in (int, float) and math.isfinite(item[key])})
                except (ValueError, TypeError):
                    continue
        evaluations = []
        for file in (root / "evaluations").glob("*/result.json"):
            checked(file, root / "evaluations", 5 * 2**20)
            value = read_json(file)
            if value.get("run_id") != run.name or not value.get("complete"):
                continue
            for policy in value.get("policies", []):
                if policy.get("checkpoint_sha256") == source_sha:
                    episode_keys = {"seed", "episode_steps", "episode_seconds", "displacement_x_m", "path_distance_m",
                                    "displacement_speed_mps", "mean_forward_velocity_body_mps", "target_velocity_mae_mps",
                                    "cumulative_reward", "fell_over", "non_finite", "termination_reasons", "survived_horizon",
                                    "policy_and_normalizer_unchanged", "pose_fidelity_max_error_m"}
                    episodes = [{key: item for key, item in episode.items() if key in episode_keys}
                                for episode in policy["episodes"]]
                    evaluations.append(dict(profile=value["profile"], summary=policy["summary"], episodes=episodes))
        metadata_keys = ("engine", "task", "source_commit", "adapter", "adapter_digest", "runtime_versions", "torch", "device", "layout", "actor_dim", "action_dim", "physics_dt", "control_dt", "config_fingerprint", "completed_iterations", "environment_steps", "sha256", "bytes")
        documents = {"config.json": config, "checkpoint.json": {key: meta[key] for key in metadata_keys if key in meta},
                     "recent-training-metrics.json": records, "evaluations.json": evaluations}
        hashes = {"checkpoint.pt": source_sha}
        with zipfile.ZipFile(target / "backup.tmp", "w", zipfile.ZIP_STORED) as archive:
            archive.write(source, "checkpoint.pt")
            for name, value in documents.items():
                raw = (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + "\n").encode()
                hashes[name] = hashlib.sha256(raw).hexdigest()
                archive.writestr(name, raw)
            archive.writestr("manifest.json", json.dumps(dict(schema="mydesk-checkpoint-backup-v1", files_sha256=hashes,
                checkpoint_name=source.name, run_id=run.name, source_commit=SOURCE_COMMIT,
                notes=["PT includes optimizer and normalizer; trusted source only", "Recent metrics: last 2000 records within a 2 MiB tail", "No meshes, raw logs, access code or environment credentials"]), indent=2) + "\n")
        (target / "backup.tmp").replace(target / "backup.zip")
        result = dict(id=target.name, created_at=time.time(), run_id=run.name, checkpoint=source.name,
                      checkpoint_sha256=source_sha, sha256=digest(target / "backup.zip"), bytes=(target / "backup.zip").stat().st_size,
                      local_state="ready", github_state="not_uploaded")
        write_json(target / "metadata.json", result)
        return result
    except BaseException:
        shutil.rmtree(target)
        raise


def repository(value):
    if not isinstance(value, str) or len(value) > 140 or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9][A-Za-z0-9_.-]*", value):
        raise ValueError("GitHub 저장소는 owner/repository 형식이어야 합니다.")
    return value


def github_upload(target, repo):
    """Use gh's local login. Always draft; never publish or replace an existing asset."""
    repository(repo)
    meta = read_json(target / "metadata.json")
    env = {**os.environ, "GH_PROMPT_DISABLED": "1", "GH_HOST": "github.com"}
    stage = "repository"
    def gh(args, payload=None, timeout=120):
        result = subprocess.run(["gh", *args], input=json.dumps(payload) if payload is not None else None,
                                text=True, capture_output=True, env=env, timeout=timeout)
        if result.returncode:
            if "HTTP 401" in result.stderr:
                raise RuntimeError(f"GitHub 인증 401 ({stage}). 기기에서 gh auth login과 해당 작업의 권한을 확인하세요.")
            raise RuntimeError("GitHub 요청 실패. 기기에서 gh auth login 및 저장소 쓰기 권한을 확인하세요.")
        return result.stdout
    try:
        if digest(target / "backup.zip") != meta["sha256"]:
            raise ValueError("로컬 ZIP 무결성 검사 실패")
        info = json.loads(gh(["api", f"repos/{repo}"]))
        if not info.get("permissions", {}).get("push"):
            raise ValueError("이 저장소에 대한 GitHub 쓰기 권한이 없습니다.")
        stage = "draft"
        tag = "mydesk-microduck-" + target.name
        existing = meta.get("github")
        if existing and existing["repository"] != repo:
            raise ValueError("이미 생성한 GitHub draft의 저장소는 변경할 수 없습니다.")
        if existing:
            release = json.loads(gh(["api", f"repos/{repo}/releases/{existing['release_id']}"]))
        else:
            try:
                release = json.loads(gh(["api", f"repos/{repo}/releases/tags/{tag}"]))
            except RuntimeError:
                release = json.loads(gh(["api", "--method", "POST", f"repos/{repo}/releases", "--input", "-"],
                    dict(tag_name=tag, name=f"Microduck CPU backup {target.name[:8]}", draft=True,
                         target_commitish=info["default_branch"], body=f"Unpublished CPU checkpoint backup.\nZIP SHA-256: {meta['sha256']}\nOfficial source: {SOURCE_COMMIT}")))
            meta["github"] = dict(repository=repo, release_id=release["id"], tag=tag, url=release["html_url"], draft=bool(release.get("draft")))
            write_json(target / "metadata.json", meta)
        if not release.get("draft"):
            raise ValueError("이 기능은 미공개 draft 백업만 지원합니다.")
        stage = "upload"
        assets = json.loads(gh(["api", f"repos/{repo}/releases/{release['id']}/assets"]))
        if not any(asset["name"] == "backup.zip" for asset in assets):
            gh(["release", "upload", tag, str(target / "backup.zip"), "--repo", repo])
        assets = json.loads(gh(["api", f"repos/{repo}/releases/{release['id']}/assets"]))
        asset = next(item for item in assets if item["name"] == "backup.zip")
        if asset["size"] != meta["bytes"]:
            raise ValueError("GitHub asset 크기가 원본과 다릅니다.")
        stage = "verify_download"
        if shutil.disk_usage(target).free < meta["bytes"] + 128 * 2**20:
            raise ValueError("GitHub 재다운로드 무결성 검사를 위한 저장 공간이 부족합니다.")
        with tempfile.TemporaryDirectory(dir=target) as temporary:
            gh(["release", "download", tag, "--repo", repo, "--pattern", "backup.zip", "--dir", temporary])
            if digest(Path(temporary) / "backup.zip") != meta["sha256"]:
                raise ValueError("GitHub에서 다시 받은 ZIP의 SHA-256이 다릅니다.")
        release = json.loads(gh(["api", f"repos/{repo}/releases/{release['id']}"]))
        if not release.get("draft"):
            raise ValueError("백업 draft가 외부에서 공개 상태로 변경되었습니다.")
        meta.update(github_state="verified_draft", verified_at=time.time(), error=None)
        stage = "complete"
    except Exception as exc:
        meta.update(github_state="failed", error=str(exc) if isinstance(exc, (ValueError, RuntimeError)) else "GitHub 백업 처리 오류")
    meta["github_stage"] = stage
    write_json(target / "metadata.json", meta)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--repo", required=True, type=repository)
    args = parser.parse_args()
    github_upload(args.folder, args.repo)

"""Loopback-only MyDesk CPU training service; uses no external API."""
import argparse
import fcntl
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import importlib.metadata
import json
import mimetypes
import os
from pathlib import Path
import platform
import re
import secrets
import shutil
import signal
import subprocess
import sys
import threading
import time
from urllib.parse import unquote, urlsplit
import uuid

import psutil

from .common import ACTIVE, ADAPTER_VERSION, DEFAULTS, PROJECT, SOURCE_COMMIT, adapter_digest, checkpoint_path, fingerprint, read_json, reward_defaults, run_path, validate_config, write_json
from .evaluation_store import evaluation_file, evaluation_path, validate_evaluation
from .device_report import device_report
from .pairing import Pairing, validate_origin
from . import backups


class Manager:
    def __init__(self, root, homepage_origin=None):
        self.pairing = Pairing(homepage_origin)
        self.root = Path(root).resolve()
        self.root.mkdir(parents=True, exist_ok=True)
        (self.root / "runs").mkdir(exist_ok=True)
        (self.root / "evaluations").mkdir(exist_ok=True)
        self.lock_file = (self.root / "service.lock").open("a")
        try:
            fcntl.flock(self.lock_file, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BaseException:
            self.lock_file.close()
            raise
        token_file = self.root / "access-code"
        if not token_file.exists():
            fd = os.open(token_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w") as stream:
                stream.write(secrets.token_urlsafe(32))
        self.token = token_file.read_text().strip()
        if not re.fullmatch(r"[A-Za-z0-9_-]{43,128}", self.token):
            self.lock_file.close()
            raise RuntimeError("로컬 연결 코드 파일이 손상되었습니다. 파일을 별도 보관한 뒤 새 코드를 생성하세요.")
        self.csrf = secrets.token_urlsafe(32)
        self.lock = threading.RLock()
        self.children = {}
        self.closed = threading.Event()
        self.monitor = threading.Thread(target=self._monitor, daemon=True)
        self.monitor.start()

    def close(self):
        self.closed.set()
        self.monitor.join(timeout=3)
        self.lock_file.close()

    def _process(self, run):
        meta = read_json(run / "process.json")
        if not meta:
            return None
        try:
            proc = psutil.Process(meta["pid"])
            if abs(proc.create_time()-meta["create_time"]) > 0.01 or proc.status() == psutil.STATUS_ZOMBIE:
                return None
            command = proc.cmdline()
            if not any(module in command for module in ("microduck_service.worker", "microduck_service.evaluator")) or str(run) not in command:
                return None
            return proc
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            return None

    def _folders(self):
        return [p for name in ("runs", "evaluations") for p in (self.root/name).iterdir()
                if p.is_dir() and re.fullmatch(r"[0-9a-f]{32}", p.name)]

    def _status(self, run):
        state = read_json(run / "status.json", {"state": "failed", "error": "상태 파일이 없습니다."})
        proc = self._process(run)
        state = dict(state)
        state["process_alive"] = proc is not None
        if state.get("state") in ACTIVE and proc is None:
            request = read_json(run / "stop.request", {})
            state.update(state="failed", error="학습 프로세스가 종료되었습니다. 마지막 체크포인트에서 재개할 수 있습니다.", reason=request.get("reason"))
            if run.parent.name == "evaluations":
                state["error"] = "평가 프로세스가 종료되었습니다. 완료된 평가 기록과 로그를 확인하세요."
            write_json(run / "status.json", state)
        if proc and (run / "stop.request").exists():
            state["state"] = "stopping"
            state["reason"] = read_json(run / "stop.request", {}).get("reason")
        if proc:
            try:
                state["rss_bytes"] = proc.memory_info().rss
                state["elapsed_seconds"] = time.time()-state.get("started_at", proc.create_time())
            except psutil.NoSuchProcess:
                pass
        return state

    def list_runs(self):
        with self.lock:
            folders = sorted((p for p in (self.root / "runs").iterdir() if re.fullmatch(r"[0-9a-f]{32}", p.name)),
                             key=lambda p: p.stat().st_mtime, reverse=True)
            return [{"id": p.name, "config": read_json(p / "config.json"), "status": self._status(p)} for p in folders[:100]]

    def detail(self, run_id):
        with self.lock:
            run = run_path(self.root, run_id)
            if not (run / "config.json").is_file():
                raise ValueError("작업을 찾을 수 없습니다.")
            metrics = []
            for line in self._tail(run / "metrics.jsonl", 512000).splitlines()[-500:]:
                try:
                    metrics.append(json.loads(line))
                except json.JSONDecodeError:
                    pass
            checkpoints = []
            for path in sorted((run / "checkpoints").glob("checkpoint-????????.json")):
                item = read_json(path)
                if path.with_suffix(".pt").is_file():
                    checkpoints.append(item)
            return dict(id=run_id, config=read_json(run / "config.json"), status=self._status(run),
                        metrics=metrics, log=self._tail(run / "process.log", 64000), checkpoints=checkpoints)

    @staticmethod
    def _tail(path, size):
        try:
            with path.open("rb") as stream:
                stream.seek(max(0, path.stat().st_size-size))
                return re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", stream.read(size).decode(errors="replace"))
        except FileNotFoundError:
            return ""

    def create(self, data):
        with self.lock:
            cfg = validate_config(data)
            if any(self._process(p) for p in self._folders()):
                raise ValueError("실행 중인 학습 또는 평가가 있습니다. 정상 종료 후 시작하세요.")
            if sum(1 for p in (self.root / "runs").iterdir() if p.is_dir()) >= 500:
                raise ValueError("작업 기록 한도(500개)에 도달했습니다. 로컬 기록을 보관·정리하세요.")
            if shutil.disk_usage(self.root).free < 512 * 2**20:
                raise ValueError("사용 가능한 저장 공간이 512 MiB보다 적습니다.")
            if importlib.util.find_spec("torch") is None or importlib.util.find_spec("mjlab_microduck") is None:
                raise ValueError("공식 CPU 환경 설치가 필요합니다. 설치 문서를 확인하세요.")
            if cfg["mode"] != "new":
                cp = checkpoint_path(self.root, cfg["checkpoint"])
                meta = read_json(cp.with_suffix(".json"), {})
                if meta.get("source_commit") != SOURCE_COMMIT or meta.get("adapter") != ADAPTER_VERSION or meta.get("adapter_digest") != adapter_digest():
                    raise ValueError("공식 코드·adapter 버전이 다른 checkpoint입니다.")
                if cfg["mode"] == "resume" and meta.get("config_fingerprint") != fingerprint(cfg):
                    raise ValueError("재개는 원래 환경·PPO·Seed 설정이 일치해야 합니다. 가중치 시작을 선택할 수 있습니다.")
            run_id = uuid.uuid4().hex
            run = run_path(self.root, run_id)
            run.mkdir()
            write_json(run / "config.json", cfg)
            write_json(run / "status.json", dict(state="starting", stage="launch", started_at=time.time(), checkpoint=None))
            with (run / "process.log").open("w") as output:
                child = subprocess.Popen([sys.executable, "-m", "microduck_service.worker", str(run)], cwd=PROJECT,
                                         stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.STDOUT,
                                         start_new_session=True, env={**os.environ, "PYTHONUNBUFFERED": "1"})
            self.children[run_id] = child
            proc = psutil.Process(child.pid)
            write_json(run / "process.json", dict(pid=child.pid, create_time=proc.create_time()))
            return self.detail(run_id)

    def stop(self, run_id, force=False, reason="사용자 정상 중단 요청"):
        return self._stop(run_path(self.root, run_id), force, reason)

    def stop_evaluation(self, evaluation_id, force=False, reason="사용자 평가 중단 요청"):
        return self._stop(evaluation_path(self.root, evaluation_id), force, reason)

    def _stop(self, run, force, reason):
        with self.lock:
            run_id = run.name
            proc = self._process(run)
            if proc is not None:
                if force:
                    # Recheck PID identity immediately before addressing its process group.
                    if self._process(run) and os.getpgid(proc.pid) == proc.pid:
                        os.killpg(proc.pid, signal.SIGKILL)
                    child = self.children.get(run_id)
                    if child:
                        child.wait(timeout=5)
                    else:
                        try:
                            proc.wait(timeout=5)
                        except psutil.TimeoutExpired:
                            pass
                    if self._process(run) is None:
                        state = read_json(run / "status.json", {})
                        state.update(state="killed", reason=reason, error="강제 중단되었습니다. 마지막 저장 checkpoint만 복원 가능합니다.")
                        if run.parent.name == "evaluations":
                            state["error"] = "평가가 강제 중단되었습니다. 완료된 평가 파일은 보존됩니다."
                        write_json(run / "status.json", state)
                elif not (run / "stop.request").exists():
                    write_json(run / "stop.request", {"requested_at": time.time(), "reason": reason})
            return self.evaluation_detail(run_id) if run.parent.name == "evaluations" else self.detail(run_id)

    def evaluate(self, data):
        with self.lock:
            cfg = validate_evaluation(self.root, data)
            versions = {}
            for name in cfg["checkpoints"]:
                path = checkpoint_path(self.root, {"run_id": cfg["run_id"], "file": name})
                meta = read_json(path.with_suffix(".json"))
                for package, expected in {**meta.get("runtime_versions", {}), "torch": meta.get("torch")}.items():
                    try:
                        actual = importlib.metadata.version(package)
                    except importlib.metadata.PackageNotFoundError as exc:
                        raise ValueError(f"평가 패키지가 없습니다: {package}") from exc
                    if actual != expected:
                        raise ValueError(f"Checkpoint와 runtime 버전이 다릅니다: {package}")
                    versions[package] = actual
            cfg["runtime_versions"] = versions
            if any(self._process(p) for p in self._folders()):
                raise ValueError("학습과 평가는 한 번에 하나만 실행합니다.")
            if len(list((self.root/"evaluations").iterdir())) >= 100:
                raise ValueError("평가 기록 한도(100개)에 도달했습니다.")
            if shutil.disk_usage(self.root).free < 512*2**20:
                raise ValueError("평가 저장 공간이 부족합니다. 512 MiB 이상 여유가 필요합니다.")
            folder = evaluation_path(self.root, uuid.uuid4().hex)
            folder.mkdir()
            write_json(folder/"config.json", cfg)
            write_json(folder/"status.json", dict(state="starting", stage="launch", started_at=time.time()))
            with (folder/"process.log").open("w") as output:
                child = subprocess.Popen([sys.executable, "-m", "microduck_service.evaluator", str(folder)], cwd=PROJECT,
                    stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.STDOUT, start_new_session=True,
                    env={**os.environ, "PYTHONUNBUFFERED": "1"})
            self.children[folder.name] = child
            proc = psutil.Process(child.pid)
            write_json(folder/"process.json", dict(pid=child.pid, create_time=proc.create_time()))
            return self.evaluation_detail(folder.name)

    def list_evaluations(self):
        with self.lock:
            folders = sorted((p for p in (self.root/"evaluations").iterdir() if re.fullmatch(r"[0-9a-f]{32}", p.name)),
                             key=lambda p: p.stat().st_mtime, reverse=True)
            return [dict(id=p.name, request=read_json(p/"config.json"), status=self._status(p)) for p in folders]

    def evaluation_detail(self, evaluation_id):
        with self.lock:
            folder = evaluation_path(self.root, evaluation_id)
            request = read_json(folder/"config.json")
            if not request:
                raise ValueError("평가 작업이 없습니다.")
            return dict(id=folder.name, request=request, status=self._status(folder),
                        result=read_json(folder/"result.json"), log=self._tail(folder/"process.log", 32000))

    def _monitor(self):
        while not self.closed.wait(1):
            with self.lock:
                for run in self._folders():
                    if not run.is_dir():
                        continue
                    child = self.children.get(run.name)
                    if child:
                        child.poll()
                    proc = self._process(run)
                    if proc is None:
                        continue
                    try:
                        cfg = read_json(run / "config.json")
                        state = read_json(run / "status.json", {})
                        reason = None
                        if proc.memory_info().rss > cfg["memory_mb"]*2**20:
                            reason = "메모리 한도 초과"
                        elif time.time()-state.get("started_at", proc.create_time()) > cfg["max_seconds"]:
                            reason = "실행 시간 한도 도달"
                        elif shutil.disk_usage(self.root).free < 128*2**20:
                            reason = "저장 공간 부족"
                        if reason:
                            self._stop(run, force=reason == "메모리 한도 초과", reason=reason)
                        request = read_json(run / "stop.request")
                        if request and time.time()-request["requested_at"] > 60:
                            self._stop(run, force=True, reason="정상 중단 대기 60초 초과: " + request["reason"])
                    except (psutil.NoSuchProcess, ProcessLookupError):
                        pass


class Handler(BaseHTTPRequestHandler):
    server_version = "MyDeskCPU/1"

    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def log_message(self, *_):
        pass

    @property
    def manager(self):
        return self.server.manager

    def _host_ok(self):
        return self.headers.get("Host") in {f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"}

    def _authorized(self):
        if self._remote():
            return self.manager.pairing.authorized(self.headers.get("Origin"), self.headers.get("Authorization", ""))
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get("Cookie", ""))
            value = cookie["microduck"].value if "microduck" in cookie else ""
            return secrets.compare_digest(value, self.manager.token)
        except Exception:
            return False

    def _remote(self):
        origin = self.headers.get("Origin")
        return bool(origin and origin not in self._local_origins())

    def _local_origins(self):
        return {f"http://127.0.0.1:{self.server.server_port}", f"http://localhost:{self.server.server_port}"}

    def _origin_ok(self):
        origin = self.headers.get("Origin")
        return not origin or origin in self._local_origins() or origin == self.manager.pairing.origin

    def end_headers(self):
        origin = self.headers.get("Origin")
        if self._host_ok() and origin and origin == self.manager.pairing.origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Expose-Headers", "Content-Disposition")
        super().end_headers()

    def _send(self, data, code=200, cookie=None, attachment=None):
        raw = json.dumps(data, ensure_ascii=False, allow_nan=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if attachment:
            self.send_header("Content-Disposition", f'attachment; filename="{attachment}"')
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self):
        requested = {item.strip().lower() for item in self.headers.get("Access-Control-Request-Headers", "").split(",") if item.strip()}
        if (not self._host_ok() or not self.manager.pairing.origin
                or self.headers.get("Origin") != self.manager.pairing.origin
                or not urlsplit(self.path).path.startswith("/api/")
                or self.headers.get("Access-Control-Request-Method") not in {"GET", "POST"}
                or requested - {"authorization", "content-type", "x-microduck-csrf"}):
            return self._send({"error": "허용되지 않은 기기 연결 요청"}, 403)
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "GET, POST")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Microduck-CSRF")
        if self.headers.get("Access-Control-Request-Private-Network") == "true":
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        if not self._host_ok():
            return self._send({"error": "허용되지 않은 Host"}, 403)
        path = unquote(urlsplit(self.path).path)
        if not path.startswith("/api/"):
            return self._static(path)
        if not self._origin_ok():
            return self._send({"error": "허용되지 않은 Origin"}, 403)
        if not self._authorized():
            return self._send({"error": "로컬 연결 코드를 입력하세요."}, 401)
        try:
            if path == "/api/session":
                return self._send({"csrf": self.manager.csrf})
            if path == "/api/device-report":
                return self._send(device_report(self.manager.root), attachment="microduck-device-report.json")
            if path == "/api/environment":
                report = device_report(self.manager.root)
                verified = (os.environ.get("MYDESK_ANDROID") == "1" and platform.machine() == "aarch64"
                            and report["checks"]["cpu_training"]["passed_for_current_runtime"])
                return self._send(dict(platform=platform.platform(), machine=platform.machine(),
                    python=platform.python_version(), android_proot=os.environ.get("MYDESK_ANDROID") == "1",
                    android_device_verified=verified, cpu_count=psutil.cpu_count(),
                    available_memory_mb=psutil.virtual_memory().available//2**20,
                    free_disk_mb=shutil.disk_usage(self.manager.root).free//2**20, data_path=str(self.manager.root),
                    engine="A", device="CPU", defaults=DEFAULTS, reward_defaults=reward_defaults(),
                    workshop="미연동: 공식 Workshop은 61관측/14동작과 NVIDIA GPU 실행을 전제합니다. 현재 CPU 모델은 65관측/15동작입니다. 기존 checkpoint를 유지하며 MyDesk 로컬 제어·평가를 사용합니다."))
            if path == "/api/runs":
                return self._send(self.manager.list_runs())
            if path == "/api/evaluations":
                return self._send(self.manager.list_evaluations())
            if path == "/api/backups":
                with self.manager.lock:
                    return self._send({"items": backups.listing(self.manager.root), "github_cli_available": shutil.which("gh") is not None})
            parts = path.strip("/").split("/")
            if len(parts) == 4 and parts[:2] == ["api", "backups"] and parts[3] == "download":
                target = backups.folder(self.manager.root, parts[2])
                file = backups.checked(target / "backup.zip", target, 512 * 2**20)
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Length", str(file.stat().st_size))
                self.send_header("Content-Disposition", f'attachment; filename="microduck-{parts[2]}.zip"')
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                with file.open("rb") as stream:
                    shutil.copyfileobj(stream, self.wfile)
                return
            if len(parts) == 3 and parts[:2] == ["api", "evaluations"]:
                return self._send(self.manager.evaluation_detail(parts[2]))
            if len(parts) == 5 and parts[:2] == ["api", "evaluations"] and parts[3] == "files":
                file = evaluation_file(self.manager.root, parts[2], parts[4])
                self.send_response(200)
                self.send_header("Content-Type", "application/json" if file.suffix == ".json" else "application/octet-stream")
                self.send_header("Content-Length", str(file.stat().st_size))
                self.send_header("Cache-Control", "no-store")
                self.send_header("X-Content-Type-Options", "nosniff")
                if file.suffix == ".onnx":
                    self.send_header("Content-Disposition", f'attachment; filename="{file.name}"')
                self.end_headers()
                with file.open("rb") as stream:
                    shutil.copyfileobj(stream, self.wfile)
                return
            if len(parts) == 3 and parts[:2] == ["api", "runs"]:
                return self._send(self.manager.detail(parts[2]))
            if len(parts) == 5 and parts[:2] == ["api", "runs"] and parts[3] == "checkpoints":
                file = checkpoint_path(self.manager.root, {"run_id": parts[2], "file": parts[4]})
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Disposition", f'attachment; filename="{file.name}"')
                self.send_header("Content-Length", str(file.stat().st_size))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                with file.open("rb") as stream:
                    shutil.copyfileobj(stream, self.wfile)
                return
            return self._send({"error": "API를 찾을 수 없습니다."}, 404)
        except ValueError as exc:
            return self._send({"error": str(exc)}, 400)

    def do_POST(self):
        if not self._host_ok():
            return self._send({"error": "허용되지 않은 Host"}, 403)
        if not self._origin_ok():
            return self._send({"error": "허용되지 않은 Origin"}, 403)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 <= length <= 65536:
                raise ValueError("요청 크기 한도 초과")
            body = json.loads(self.rfile.read(length) or b"{}")
            path = urlsplit(self.path).path
            if path in {"/api/connect", "/api/pair"}:
                if (path == "/api/pair") != self._remote():
                    return self._send({"error": "페이지에 맞는 기기 연결 방식을 사용하세요."}, 403)
                code = body.get("code", "") if isinstance(body, dict) else ""
                if not isinstance(code, str) or not secrets.compare_digest(code, self.manager.token):
                    return self._send({"error": "연결 코드가 일치하지 않습니다."}, 401)
                if path == "/api/pair":
                    return self._send({**self.manager.pairing.issue(self.headers.get("Origin")), "csrf": self.manager.csrf})
                return self._send({"csrf": self.manager.csrf}, cookie=f"microduck={self.manager.token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400")
            if not self._authorized():
                return self._send({"error": "로컬 연결 코드를 입력하세요."}, 401)
            if not secrets.compare_digest(self.headers.get("X-Microduck-CSRF", ""), self.manager.csrf):
                return self._send({"error": "유효하지 않은 요청 토큰"}, 403)
            if path == "/api/disconnect":
                if self._remote():
                    self.manager.pairing.revoke(self.headers.get("Authorization", ""))
                    return self._send({"disconnected": True})
                return self._send({"disconnected": True}, cookie="microduck=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0")
            if path == "/api/runs":
                return self._send(self.manager.create(body), 201)
            if path == "/api/evaluations":
                return self._send(self.manager.evaluate(body), 201)
            if path == "/api/backups":
                with self.manager.lock:
                    if any(self.manager._process(p) for p in self.manager._folders()):
                        raise ValueError("학습/평가를 저장 후 중단하고 백업을 만드세요.")
                    return self._send(backups.create(self.manager.root, body), 201)
            parts = path.strip("/").split("/")
            if len(parts) == 4 and parts[:2] == ["api", "backups"] and parts[3] == "github":
                if not isinstance(body, dict) or set(body) != {"repository"}:
                    raise ValueError("GitHub 저장소만 지정하세요.")
                repo = backups.repository(body["repository"])
                if shutil.which("gh") is None:
                    raise ValueError("기기에 GitHub CLI 설치와 gh auth login이 필요합니다.")
                with self.manager.lock:
                    if any(item["github_state"] == "uploading" for item in backups.listing(self.manager.root)):
                        raise ValueError("GitHub 백업은 한 번에 하나만 저장합니다.")
                    meta = backups.detail(self.manager.root, parts[2])
                    if meta["github_state"] == "uploading":
                        raise ValueError("이 백업은 GitHub 저장 중입니다.")
                    target = backups.folder(self.manager.root, parts[2])
                    meta.update(github_state="uploading", upload_started_at=time.time(), error=None)
                    write_json(target / "metadata.json", meta)
                    with (target / "upload.log").open("a") as output:
                        child = subprocess.Popen([sys.executable, "-m", "microduck_service.backups", str(target), "--repo", repo],
                            cwd=PROJECT, stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.STDOUT,
                            start_new_session=True, env={**os.environ, "PYTHONUNBUFFERED": "1"})
                    self.manager.children[target.name] = child
                    write_json(target / "process.json", {"pid": child.pid, "create_time": psutil.Process(child.pid).create_time()})
                    return self._send(meta, 202)
            if len(parts) == 4 and parts[:2] == ["api", "evaluations"] and parts[3] in ("stop", "force"):
                return self._send(self.manager.stop_evaluation(parts[2], force=parts[3] == "force"))
            if len(parts) == 4 and parts[:2] == ["api", "runs"] and parts[3] in ("stop", "force"):
                return self._send(self.manager.stop(parts[2], force=parts[3] == "force", reason="사용자 강제 중단" if parts[3] == "force" else "사용자 정상 중단 요청"))
            return self._send({"error": "API를 찾을 수 없습니다."}, 404)
        except (ValueError, TypeError) as exc:
            return self._send({"error": str(exc)}, 400)
        except OSError as exc:
            return self._send({"error": f"로컬 프로세스/저장 오류: {exc}"}, 500)

    def _static(self, path):
        relative = path.lstrip("/") or "microduck-rl.html"
        file = (PROJECT / relative).resolve()
        public = file.suffix in {".html", ".css", ".js", ".mjs", ".svg", ".png", ".ico", ".jpg", ".jpeg", ".webp", ".woff2", ".json"}
        if not file.is_relative_to(PROJECT) or any(part.startswith(".") for part in Path(relative).parts) or not public or not file.is_file():
            return self._send({"error": "공개 파일을 찾을 수 없습니다."}, 404)
        public_folders = {"assets", "vendor", "auto-adventure-rpg", "snake", "neon-jump", "rl-mesh", "content", "archive", "llm", "previews"}
        if len(Path(relative).parts) > 1 and Path(relative).parts[0] not in public_folders:
            return self._send({"error": "비공개 경로입니다."}, 404)
        if file.suffix == ".json" and file.parent == PROJECT and file.name not in {"blog-seed.json", "lg-display-news.json"}:
            return self._send({"error": "비공개 JSON입니다."}, 404)
        raw = file.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if file.name == "microduck-rl.html":
            self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' http://127.0.0.1:*; object-src 'none'; frame-ancestors 'none'")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(raw)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--data", type=Path, default=PROJECT / ".microduck")
    parser.add_argument("--show-code", action="store_true", help="Show the local connection code in this terminal")
    parser.add_argument("--homepage-origin", type=validate_origin, help="Opt in to pairing from one exact HTTPS origin")
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error("port must be 1024..65535")
    manager = Manager(args.data, homepage_origin=args.homepage_origin)
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
        server.manager = manager
        print(f"MyDesk CPU: http://127.0.0.1:{args.port}/microduck-rl.html", flush=True)
        print(f"로컬 연결 코드 파일: {manager.root / 'access-code'}", flush=True)
        if args.show_code:
            print(f"로컬 연결 코드: {manager.token}", flush=True)
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        manager.close()


if __name__ == "__main__":
    main()

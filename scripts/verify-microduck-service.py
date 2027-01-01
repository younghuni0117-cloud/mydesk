"""Real PPO integration test against the local service. Creates only its own runs."""
import argparse
import http.cookiejar
import json
from pathlib import Path
import platform
import time
import urllib.error
import urllib.request


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path(".microduck"))
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--base-run")
    parser.add_argument("--output", type=Path, default=Path(".microduck-validation/integration.json"))
    args = parser.parse_args()
    root = args.data.resolve()
    client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    csrf = None

    def api(path, data=None):
        headers = {"Content-Type": "application/json", "X-Microduck-CSRF": csrf or ""}
        request = urllib.request.Request(f"http://127.0.0.1:{args.port}/api/{path}", headers=headers,
                                         data=json.dumps(data).encode() if data is not None else None)
        with client.open(request, timeout=15) as response:
            return json.load(response)

    csrf = api("connect", {"code": (root / "access-code").read_text().strip()})["csrf"]
    assert not any(r["status"]["process_alive"] for r in api("runs")), "Stop existing jobs before integration tests"
    evidence = {"platform": platform.platform(), "android_tested": False, "cases": {}}

    def record(label, detail):
        evidence["cases"][label] = {k: detail[k] for k in ("id", "config", "status", "metrics", "checkpoints")}
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(evidence, indent=2) + "\n")
        print(label, detail["status"]["state"], detail["status"].get("environment_steps"), flush=True)

    def wait(run_id, predicate, timeout=240):
        deadline = time.monotonic()+timeout
        while time.monotonic() < deadline:
            detail = api("runs/"+run_id)
            if predicate(detail):
                return detail
            time.sleep(0.5)
        raise TimeoutError("Job did not reach the expected state: "+run_id)

    ended = lambda detail: not detail["status"]["process_alive"]
    if args.base_run:
        base = api("runs/"+args.base_run)
    else:
        base = api("runs", {"iterations": 2, "rollout_steps": 8, "max_seconds": 180, "checkpoint_interval": 1})
        base = wait(base["id"], ended)
    assert base["status"]["state"] == "completed"
    assert base["metrics"][-1]["actor_weight_max_abs_delta"] > 0
    record("new", base)
    parent = {"run_id": base["id"], "file": base["status"]["checkpoint"]}
    resumed = api("runs", {**base["config"], "mode": "resume", "checkpoint": parent, "iterations": 2})
    resumed = wait(resumed["id"], ended)
    assert resumed["status"]["state"] == "completed"
    assert resumed["status"]["completed_iterations"] == base["status"]["completed_iterations"]+2
    assert resumed["status"]["environment_steps"] == base["status"]["environment_steps"]+16
    record("resume", resumed)
    warm = api("runs", {**base["config"], "mode": "warm_start", "checkpoint": parent, "iterations": 1})
    warm = wait(warm["id"], ended)
    assert warm["status"]["state"] == "completed" and warm["status"]["completed_iterations"] == 1
    record("warm_start", warm)

    import torch
    load = lambda job, file: torch.load(root/"runs"/job/"checkpoints"/file, map_location="cpu", weights_only=False)
    original = load(base["id"], parent["file"])
    restored = load(resumed["id"], f"checkpoint-{base['status']['completed_iterations']:08d}.pt")
    initialized = load(warm["id"], "checkpoint-00000000.pt")
    for name, value in original["actor_state_dict"].items():
        assert torch.equal(value, restored["actor_state_dict"][name])
        assert torch.equal(value, initialized["actor_state_dict"][name])
    assert not initialized["optimizer_state_dict"]["state"]
    for key, value in original["optimizer_state_dict"]["state"].items():
        for name, tensor in value.items():
            assert torch.equal(tensor, restored["optimizer_state_dict"]["state"][key][name])
    evidence["checkpoint_checks"] = dict(resume_actor_normalizer_optimizer_exact=True, warm_start_optimizer_empty=True)

    stopping = api("runs", {"iterations": 10000, "rollout_steps": 8, "max_seconds": 180})
    wait(stopping["id"], lambda detail: bool(detail["metrics"]))
    try:
        api("runs", {})
        raise AssertionError("Concurrent job was accepted")
    except urllib.error.HTTPError as exc:
        assert exc.code == 400
    api(f"runs/{stopping['id']}/stop", {})
    stopped = wait(stopping["id"], ended)
    assert stopped["status"]["state"] == "stopped"
    assert stopped["checkpoints"][-1]["environment_steps"] == stopped["status"]["environment_steps"]
    record("graceful_stop", stopped)
    forced = api("runs", {"iterations": 10000})
    killed = api(f"runs/{forced['id']}/force", {})
    assert killed["status"]["state"] == "killed" and not killed["status"]["process_alive"]
    record("force_stop", killed)
    limited = api("runs", {"iterations": 10000, "memory_mb": 512})
    limited = wait(limited["id"], ended)
    assert limited["status"]["state"] in ("failed", "killed") and "메모리" in limited["status"].get("reason", "")
    record("memory_limit", limited)
    assert not any(r["status"]["process_alive"] for r in api("runs"))
    evidence["all_passed"] = True
    args.output.write_text(json.dumps(evidence, indent=2) + "\n")
    print("Real CPU integration checks passed", flush=True)


if __name__ == "__main__":
    main()

"""Read pinned official Git objects without running or modifying upstream code."""
import argparse
import ast
import hashlib
import json
from pathlib import Path
import subprocess
import tomllib

HERE = Path(__file__).resolve().parent


def git(root, *args):
    return subprocess.run(["git", "-C", str(root), *args], check=True,
                          capture_output=True, text=True, timeout=30).stdout


def audit(sources):
    pins = json.loads((HERE / "sources.json").read_text())
    files = {}
    revisions = {}

    def read(repo, file):
        revision = pins[repo]["commit"]
        text = git(sources / repo, "show", f"{revision}:{file}")
        files[f"{repo}/{file}"] = {"sha256": hashlib.sha256(text.encode()).hexdigest()}
        return text

    licenses = {}
    for repo in ("microduck-arena", "microduck-challenges"):
        revision = pins[repo]["commit"]
        revisions[repo] = git(sources / repo, "rev-parse", f"{revision}^{{commit}}").strip()
        names = git(sources / repo, "ls-tree", "--name-only", revision).splitlines()
        licenses[repo] = [name for name in names if name.upper().startswith(("LICENSE", "COPYING"))]

    constants = ast.parse(read("microduck-arena", "arena/constants.py"))
    shape = {}
    for node in constants.body:
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id in ("NUM_JOINTS", "OBS_SIZE"):
                    shape[target.id] = ast.literal_eval(node.value)
    tree = ast.parse(read("microduck-arena", "arena/workshop/app.py"))
    functions = {node.name: node for node in tree.body if isinstance(node, ast.FunctionDef)}
    gpu_guard = any(isinstance(node, ast.If) and isinstance(node.test, ast.UnaryOp)
                    and isinstance(node.test.op, ast.Not) and isinstance(node.test.operand, ast.Call)
                    and isinstance(node.test.operand.func, ast.Name) and node.test.operand.func.id == "has_gpu"
                    for node in ast.walk(functions["launch"]))
    detector = ast.unparse(functions["has_gpu"])
    read("microduck-arena", "app/src/workshop/trainform.js")
    read("microduck-arena", "arena/workshop/cli.py")
    config = tomllib.loads(read("microduck-challenges", "pyproject.toml"))
    bindings = config["tool"]["uv"]["sources"]
    if shape != {"NUM_JOINTS": 14, "OBS_SIZE": 61} or not gpu_guard:
        raise RuntimeError("Upstream assumptions changed; manually review before updating the compatibility report")
    return dict(schema="mydesk-workshop-audit-v1", method="static inspection of pinned Git objects; not a runtime test",
                status="blocked", training_integrated=False, revisions=revisions, file_evidence=files,
                selected_cpu_sources={repo: pins[repo] for repo in ("microduck_rl", "bam")},
                official_interface=dict(observations=shape["OBS_SIZE"], actions=shape["NUM_JOINTS"]),
                official_local_training_gpu_guard=gpu_guard, gpu_detector=detector,
                challenges_rl_source=bindings["mjlab-microduck"],
                challenges_bam_source=bindings["better-actuator-models"],
                root_license_files=licenses,
                reasons=["Official Workshop expects 61 observations / 14 actions; selected CPU model uses 65 / 15.",
                         "Official local launch requires NVIDIA GPU; removing this guard does not port training or replay.",
                         "Challenges selects a different RL branch and BAM revision from the measured CPU adapter.",
                         "No root LICENSE/COPYING file was found in the selected Arena/Challenges trees; UI redistribution rights need clarification."],
                decision="Keep the measured official-engine CPU adapter and MyDesk local controls. Do not launch HF Jobs or change existing checkpoint layouts.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    report = audit(args.sources)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    print("Workshop: BLOCKED (source audit only). Report:", args.output)


if __name__ == "__main__":
    main()

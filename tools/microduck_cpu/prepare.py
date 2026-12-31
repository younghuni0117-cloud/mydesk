"""Prepare an isolated Linux CPU environment; Android/proot needs a device smoke test."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess


def main():
    here = Path(__file__).resolve().parent
    project = here.parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=project / ".microduck-validation")
    args = parser.parse_args()
    root = args.output.resolve()
    root.mkdir(exist_ok=True)
    source = root / "microduck_rl"
    pin = json.loads((here / "sources.json").read_text())["microduck_rl"]
    if not source.exists():
        subprocess.run(["git", "clone", "--no-checkout", pin["url"], str(source)], check=True)
        subprocess.run(["git", "-C", str(source), "checkout", "--detach", pin["commit"]], check=True)
    actual = subprocess.check_output(["git", "-C", str(source), "rev-parse", "HEAD"], text=True).strip()
    if actual != pin["commit"]:
        raise RuntimeError(f"Source revision mismatch: {actual}")
    changed = subprocess.check_output(["git", "-C", str(source), "diff", "HEAD", "--name-only"], text=True)
    if set(changed.splitlines()) - {"pyproject.toml"}:
        raise RuntimeError("Validation source contains changes outside the CPU package-index patch")
    source_config = source / "pyproject.toml"
    content = subprocess.check_output(["git", "-C", str(source), "show", "HEAD:pyproject.toml"], text=True)
    start = content.index("torch = [")
    end = content.index("\n]", start) + 2
    content = content[:start] + 'torch = { index = "pytorch-cpu" }\n' + content[end:]
    content = content.replace('name = "pytorch-cu129"', 'name = "pytorch-cpu"')
    content = content.replace("https://download.pytorch.org/whl/cu129", "https://download.pytorch.org/whl/cpu")
    source_config.write_text(content)
    for name in ("pyproject.toml", "uv.lock"):
        shutil.copyfile(here / name, root / name)
    print(f"Prepared {root}; only the source copy's package index changed.")
    print(f"Next: uv sync --frozen --project {root}")


if __name__ == "__main__":
    main()

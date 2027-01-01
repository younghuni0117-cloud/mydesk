"""Developer-only WASM/model probe preparation; nothing here installs on the phone."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import xml.etree.ElementTree as ET

PIN = "5cb94acc14fdaeca0e0e2b20e076b18761db0aaf"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--package", type=Path, required=True, help="Unpacked official @mujoco/mujoco 3.10.0 npm package")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--bam-reference", type=Path)
    parser.add_argument("--bam-bridge-dir", type=Path)
    parser.add_argument("--ppo-smoke", action="store_true")
    args = parser.parse_args()
    if args.ppo_smoke and not args.bam_bridge_dir:
        parser.error("PPO smoke requires the compiled BAM bridge reference")
    source = args.source.resolve()
    actual = subprocess.check_output(["git", "-C", str(source), "rev-parse", "HEAD"], text=True).strip()
    if actual != PIN:
        raise RuntimeError("Official Microduck source revision mismatch")
    package = json.loads((args.package / "package.json").read_text())
    pins = json.loads(Path(__file__).with_name("sources.json").read_text())
    if package["name"] != "@mujoco/mujoco" or package["version"] != "3.10.0":
        raise RuntimeError("Official MuJoCo 3.10.0 package required")
    target = args.output.resolve()
    (target / "engine").mkdir(parents=True, exist_ok=True)
    for name in ("mujoco.js", "mujoco.wasm"):
        if hashlib.sha256((args.package / name).read_bytes()).hexdigest() != pins["mujoco"]["files_sha256"][name]:
            raise RuntimeError("WASM package content integrity mismatch")
        shutil.copyfile(args.package / name, target / "engine" / name)
    for name in ("probe.html", "probe-worker.mjs", "probe-bridge.mjs", "probe-ppo.mjs"):
        shutil.copyfile(Path(__file__).with_name(name), target / name)
    shutil.copyfile(Path(__file__).resolve().parents[2] / "microduck-browser/bam-m6.mjs", target / "bam-m6.mjs")
    shutil.copyfile(Path(__file__).resolve().parents[2] / "microduck-browser/ppo.mjs", target / "ppo.mjs")
    if args.bam_reference:
        shutil.copyfile(args.bam_reference, target / "bam-reference.json")
    if args.bam_bridge_dir:
        for name in ("bam-model.mjb", "bam-bridge-reference.json"):
            shutil.copyfile(args.bam_bridge_dir / name, target / name)
    robot = source / "src/mjlab_microduck/robot/microduck"
    pending = ["scene_walk.xml"]
    files = {}
    while pending:
        name = pending.pop()
        if name in files:
            continue
        path = (robot / name).resolve()
        if not path.is_relative_to(robot):
            raise RuntimeError("Asset path escape")
        data = path.read_bytes()
        relative = path.relative_to(source).as_posix()
        if data != subprocess.check_output(["git", "-C", str(source), "show", f"{PIN}:{relative}"]):
            raise RuntimeError("Official model was modified: " + name)
        files[name] = dict(bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
        destination = target / "model" / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
        if path.suffix == ".xml":
            tree = ET.fromstring(data)
            compiler = tree.find("compiler")
            meshdir = compiler.get("meshdir", "") if compiler is not None else ""
            for item in tree.iter("include"):
                pending.append(str(Path(name).parent / item.attrib["file"]))
            for item in tree.iter("mesh"):
                if "file" in item.attrib:
                    pending.append(str(Path(name).parent / meshdir / item.attrib["file"]))
    manifest = dict(scope="Unmodified official XML actuator physics only; not BAM/PPO training", source_commit=PIN,
                    mujoco="3.10.0", threading="single", model_license="Apache-2.0 XML; CC-BY-NC-SA-4.0 meshes",
                    attribution="Pollen Robotics Microduck, source revision pinned; assets copied unchanged for local validation", files=files,
                    bam_reference=bool(args.bam_reference), bam_bridge=bool(args.bam_bridge_dir), ppo_smoke=args.ppo_smoke)
    (target / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print("Prepared local-only official WASM probe:", len(files), "unchanged model files")


if __name__ == "__main__":
    main()

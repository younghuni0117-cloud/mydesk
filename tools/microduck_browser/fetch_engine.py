"""Developer-only: download and verify the official prebuilt CPU WASM, without npm install."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import tarfile
import tempfile
from urllib.request import urlopen


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path(".microduck-validation/browser/npm"))
    args = parser.parse_args()
    pin = json.loads(Path(__file__).with_name("sources.json").read_text())["mujoco"]
    args.output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.output.parent) as directory:
        archive = Path(directory) / "mujoco.tgz"
        digest = hashlib.sha512()
        size = 0
        with urlopen(pin["tarball"], timeout=30) as response, archive.open("wb") as stream:
            while block := response.read(1024 * 1024):
                size += len(block)
                if size > 16 * 2**20:
                    raise RuntimeError("Unexpected package size")
                digest.update(block)
                stream.write(block)
        actual = "sha512-" + base64.b64encode(digest.digest()).decode()
        if actual != pin["integrity"]:
            raise RuntimeError("Official package integrity mismatch")
        with tarfile.open(archive) as packed:
            packed.extractall(args.output, filter="data")
    for name, expected in pin["files_sha256"].items():
        if hashlib.sha256((args.output / "package" / name).read_bytes()).hexdigest() != expected:
            raise RuntimeError("Extracted engine hash mismatch")
    print("Official MuJoCo", pin["version"], "verified. Developer preparation only; no phone installation.")


if __name__ == "__main__":
    main()

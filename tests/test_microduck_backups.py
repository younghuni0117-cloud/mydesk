"""Archive privacy/path boundaries using schema fixtures, never learning evidence."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

from microduck_service.backups import create, folder, repository
from microduck_service.common import SOURCE_COMMIT, adapter_digest, fingerprint, validate_config, write_json


class BackupTests(unittest.TestCase):
    def test_package_hash_and_secret_exclusion(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            run_id = "a" * 32
            run = root / "runs" / run_id
            (run / "checkpoints").mkdir(parents=True)
            source = run / "checkpoints/checkpoint-00000001.pt"
            source.write_bytes(b"schema fixture only; not a trained policy")
            config = validate_config({})
            write_json(run / "config.json", config)
            write_json(source.with_suffix(".json"), dict(source_commit=SOURCE_COMMIT, adapter_digest=adapter_digest(),
                       config_fingerprint=fingerprint(config), sha256=hashlib.sha256(source.read_bytes()).hexdigest(), token="SECRET_TOKEN"))
            (root / "access-code").write_text("SECRET_CODE")
            (run / "process.log").write_text("SECRET_LOG")
            meta = create(root, dict(run_id=run_id, file=source.name))
            self.assertEqual(meta["github_state"], "not_uploaded")
            with zipfile.ZipFile(folder(root, meta["id"]) / "backup.zip") as archive:
                self.assertNotIn(b"SECRET_", b"".join(archive.read(name) for name in archive.namelist()))
                manifest = json.loads(archive.read("manifest.json"))
                for name, expected in manifest["files_sha256"].items():
                    self.assertEqual(hashlib.sha256(archive.read(name)).hexdigest(), expected)
            source.write_bytes(b"changed")
            with self.assertRaises(ValueError):
                create(root, dict(run_id=run_id, file=source.name))

    def test_repository_and_archive_paths_reject_escapes(self):
        for value in ("--help", "owner/repo/extra", "https://github.com/owner/repo", "owner/../repo"):
            with self.assertRaises(ValueError):
                repository(value)
        with self.assertRaises(ValueError):
            folder(Path("/tmp"), "../../secret")


if __name__ == "__main__":
    unittest.main()

"""Evaluation schema/file boundaries; fixtures are not training/evaluation results."""
import tempfile
from pathlib import Path
import unittest

from microduck_service.common import PROJECT, adapter_digest, fingerprint, validate_config, write_json
from microduck_service.evaluation_store import SEEDS, evaluation_file, evaluation_path, profile, validate_evaluation


class EvaluationBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=PROJECT/".microduck-validation")
        self.root = Path(self.temp.name)
        self.run_id = "a"*32
        self.config = validate_config({})
        folder = self.root/"runs"/self.run_id
        (folder/"checkpoints").mkdir(parents=True)
        write_json(folder/"config.json", self.config)
        # Only a path/metadata fixture; no simulated weight update or metric.
        (folder/"checkpoints/checkpoint-00000000.pt").write_bytes(b"schema-only-fixture")
        write_json(folder/"checkpoints/checkpoint-00000000.json", dict(adapter_digest=adapter_digest(), config_fingerprint=fingerprint(self.config)))
        self.request = dict(run_id=self.run_id, checkpoints=["checkpoint-00000000.pt"])

    def tearDown(self):
        self.temp.cleanup()

    def test_fixed_conditions_and_limits(self):
        valid = validate_evaluation(self.root, self.request)
        self.assertEqual(valid["seeds"], list(SEEDS))
        for edit in ({"duration_seconds": True}, {"duration_seconds": 11}, {"max_seconds": 1801},
                     {"seeds": [1]}, {"checkpoints": []}, {"checkpoints": ["../../private.pt"]},
                     {"checkpoints": ["checkpoint-00000000.pt"]*2}, {"command": "not-allowed"}):
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                validate_evaluation(self.root, {**self.request, **edit})

    def test_profile_separates_different_conditions(self):
        first = validate_evaluation(self.root, self.request)
        self.assertNotEqual(profile(self.config, first)["id"], profile(self.config, {**first, "duration_seconds": 2})["id"])
        self.assertEqual(profile(self.config, first)["id"], profile(self.config, {**first, "export_onnx": True})["id"])

    def test_private_and_unverified_files_are_blocked(self):
        evaluation_id="b"*32
        folder=evaluation_path(self.root,evaluation_id)
        folder.mkdir(parents=True)
        for name in ("config.json", "process.json", "../access-code", "checkpoint-00000000.onnx.pending"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                evaluation_file(self.root,evaluation_id,name)
        (folder/"checkpoint-00000000.onnx").write_bytes(b"unverified")
        with self.assertRaises(ValueError):
            evaluation_file(self.root,evaluation_id,"checkpoint-00000000.onnx")
        (folder/"model.bin").write_bytes(b"geometry-format-test-only")
        self.assertEqual(evaluation_file(self.root,evaluation_id,"model.bin"), folder/"model.bin")

    def test_evaluation_folder_symlink_cannot_escape(self):
        parent=self.root/"evaluations"
        parent.mkdir()
        (parent/("c"*32)).symlink_to(self.root/"runs"/self.run_id, target_is_directory=True)
        with self.assertRaises(ValueError):
            evaluation_path(self.root,"c"*32)


if __name__ == "__main__":
    unittest.main()

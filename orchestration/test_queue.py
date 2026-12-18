import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

QUEUE = Path(__file__).with_name("queue_store.py").resolve()


class QueueTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def run_queue(self, *args, payload=None, ok=True):
        result = subprocess.run(
            [sys.executable, str(QUEUE), *args], cwd=self.root,
            input=json.dumps(payload) if payload is not None else "",
            text=True, capture_output=True,
        )
        self.assertEqual(result.returncode, 0 if ok else 1, result.stderr)
        return json.loads(result.stdout if ok else result.stderr)

    def task(self, task_id, files=(), deps=()):
        return dict(id=task_id, goal="Check the requested change", role="worker",
                    files=list(files), deps=list(deps))

    def plan(self, *tasks, run="work", ok=True):
        return self.run_queue("plan", run, payload=dict(goal="Build safely", tasks=tasks), ok=ok)

    def test_checkpoints_keep_verified_work_and_retry_corrects_role(self):
        self.plan(self.task("build", ["src"]), self.task("test", deps=["build"]))
        self.run_queue("claim", "work", "test", ok=False)
        self.run_queue("claim", "work", "build")
        self.run_queue("verify", "work", "build", " ", ok=False)
        self.run_queue("verify", "work", "build", "Reviewed the project diff")
        self.run_queue("claim", "work", "test")
        self.run_queue("retry", "work", "test", "Coverage missing", "test-automator")
        self.run_queue("claim", "work", "test")
        self.run_queue("resume", "work")
        state = self.run_queue("status", "work")
        self.assertEqual([task["status"] for task in state["tasks"]], ["verified", "pending"])
        self.assertEqual(state["tasks"][0]["attempts"][0]["evidence"], "Reviewed the project diff")
        self.assertEqual(state["tasks"][1]["role"], "test-automator")
        self.assertEqual([a["status"] for a in state["tasks"][1]["attempts"]], ["failed", "interrupted"])

    def test_writer_scopes_and_concurrency_span_runs(self):
        self.plan(self.task("build", ["src"]), self.task("notes", ["docs"]))
        self.plan(self.task("other", ["src/index"]), self.task("inspect"), run="next")
        self.run_queue("claim", "work", "build")
        self.run_queue("claim", "next", "other", ok=False)
        self.run_queue("claim", "work", "notes")
        self.run_queue("claim", "next", "inspect", ok=False)
        self.run_queue("verify", "work", "build", "Diff inspected")
        self.run_queue("claim", "next", "other")

    def test_concurrent_claims_are_serialized(self):
        self.plan(self.task("first", ["src"]), self.task("second", ["src/component"]))
        children = [
            subprocess.Popen(
                [sys.executable, str(QUEUE), "claim", "work", task_id],
                cwd=self.root, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )
            for task_id in ("first", "second")
        ]
        for child in children:
            child.communicate(timeout=10)
        self.assertEqual(sorted(child.returncode for child in children), [0, 1])
        tasks = self.run_queue("status", "work")["tasks"]
        self.assertEqual(sorted(task["status"] for task in tasks), ["active", "pending"])

    def test_invalid_plans_are_rejected_without_saving(self):
        self.plan(self.task("a", deps=["b"]), self.task("b", deps=["a"]), ok=False)
        self.plan(self.task("a", deps=["missing"]), ok=False)
        self.plan(self.task("a", ["../outside"]), ok=False)
        self.plan(self.task("a"), run="../outside", ok=False)
        self.assertEqual(self.run_queue("status"), [])

    def test_symlinks_are_rejected(self):
        (self.root / "link").symlink_to("/tmp", target_is_directory=True)
        self.plan(self.task("a", ["link/file"]), ok=False)
        self.run_queue("status")
        (self.root / ".agentopia-queue").rename(self.root / "real-queue")
        (self.root / ".agentopia-queue").symlink_to("real-queue", target_is_directory=True)
        self.run_queue("status", ok=False)

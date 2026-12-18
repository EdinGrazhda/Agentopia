"""Opt-in smoke test. Uses the installed Codex account in a disposable workspace."""
import json
from pathlib import Path
import subprocess
import tempfile

request = """Build two independent library implementations and a dependent integration check.
Implement double(n) in numbers_demo.py and export double(n) in numbers_demo.mjs.
Both must multiply signed integers by two. Use the global workflow with parallel specialists
and saved checkpoints. After both are ready, run these checks separately in your sandbox:
python3 -c 'from numbers_demo import double; assert [double(n) for n in [-2,0,5]] == [-4,0,10]; print("PY_PASS")'
node --input-type=module -e 'import {double} from "./numbers_demo.mjs"; import assert from "node:assert/strict"; assert.deepEqual([-2,0,5].map(double),[-4,0,10]); console.log("JS_PASS")'
No external dependencies, network tools or git commits. Work only here. Keep the report short."""


def check(root):
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    result = subprocess.run(["codex", "exec", "--json", "--ephemeral", "--sandbox",
                             "workspace-write", request], cwd=root, capture_output=True,
                            text=True, timeout=600, check=True)
    children = set()
    passed = set()
    for line in result.stdout.splitlines():
        event = json.loads(line)
        item = event.get("item", {})
        if event["type"] != "item.completed" or item.get("status") != "completed":
            continue
        if item.get("type") == "collab_tool_call" and item.get("tool") == "spawn_agent":
            children.update(item.get("receiver_thread_ids", []))
        if item.get("type") == "command_execution" and item.get("exit_code") == 0:
            for marker in ("PY_PASS", "JS_PASS"):
                if marker in item["aggregated_output"].splitlines() and "assert" in item["command"]:
                    passed.add(marker)
    queue = [Path.home()/".local/bin/master-orchestrator", "queue", "status"]
    runs = json.loads(subprocess.check_output(queue, cwd=root))
    print("Native children", len(children), "checks", sorted(passed),
          "checkpoint counts", [run["counts"] for run in runs])
    if len(children) < 2 or len(passed) != 2 or len(runs) != 1:
        raise SystemExit("Missing child events, sandbox results or queue")
    run = json.loads(subprocess.check_output([*queue, runs[0]["id"]], cwd=root))
    if (len(run["tasks"]) < 3 or not any(t["deps"] for t in run["tasks"])
            or not all(t["status"] == "verified" and t["attempts"][-1]["evidence"]
                       for t in run["tasks"])):
        raise SystemExit("Missing dependency or verification evidence")
    for name in ("numbers_demo.py", "numbers_demo.mjs"):
        path = root / name
        if path.is_symlink() or not path.is_file() or not path.stat().st_size:
            raise SystemExit(f"Missing artifact {name}")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="master-live-") as workspace:
        check(Path(workspace))

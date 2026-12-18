"""Opt-in integration test. Uses the current Codex account and a fresh Git directory."""
import json
from pathlib import Path
import subprocess
import tempfile

root = Path(tempfile.mkdtemp(prefix="master-live-"))
print("Disposable project", root, flush=True)
subprocess.run(["git", "init", "-q", str(root)], check=True)
request = """Deliver two independent library implementations and a final integration check in this empty repository.
Implement double(n) in numbers_demo.py and export double(n) in numbers_demo.mjs.
Both must multiply signed integers by two. Validate both for -2, 0 and 5 using Python and Node after the implementations finish.
Use the global workflow with saved checkpoints. No external dependencies, network tools or git commits. Work only here.
Keep the implementation and report short."""
with (root / "events.jsonl").open("w") as out, (root / "error.log").open("w") as err:
    result = subprocess.run(["codex", "exec", "--json", "--ephemeral", "--sandbox",
                             "workspace-write", request], cwd=root, stdout=out, stderr=err,
                            timeout=600)
events = [json.loads(line) for line in (root / "events.jsonl").read_text().splitlines()]
if result.returncode:
    raise SystemExit(f"Codex failed ({result.returncode}). Inspect private logs in {root}")
children = set()
for event in events:
    item = event.get("item", {})
    if item.get("type") == "collab_tool_call" and item.get("tool") == "spawn_agent":
        children.update(item.get("receiver_thread_ids", []))
print("Native children", len(children))
subprocess.run(["python3", "-c", "from numbers_demo import double; assert [double(n) for n in [-2,0,5]] == [-4,0,10]"], cwd=root, check=True)
subprocess.run(["node", "--input-type=module", "-e", "import {double} from './numbers_demo.mjs'; import assert from 'node:assert/strict'; assert.deepEqual([-2,0,5].map(double),[-4,0,10])"], cwd=root, check=True)
runs = json.loads(subprocess.check_output([Path.home()/".local/bin/master-orchestrator", "queue", "status"], cwd=root))
print("Checkpoint counts", [run["counts"] for run in runs])
if len(children) < 2 or not runs or not all(r["counts"]["verified"] and not r["counts"]["active"] and not r["counts"]["pending"] for r in runs):
    raise SystemExit("Missing delegation or verified checkpoints")

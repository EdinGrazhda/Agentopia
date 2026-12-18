#!/usr/bin/env python3
# Agentopia managed master-orchestrator
"""Usage: master-orchestrator [chat|exec] "request"  or  master-orchestrator queue COMMAND ..."""
import os
from pathlib import Path
import sys

args = sys.argv[1:]
if not args or args[0] in ("--help", "-h"):
    print(__doc__)
    sys.exit(0)
if args[0] == "queue":
    store = Path(__file__).resolve().parent.parent / "share/master-orchestrator/queue_store.py"
    os.execv(sys.executable, [sys.executable, "-I", str(store), *args[1:]])
mode = args.pop(0) if args[0] in ("chat", "exec") else "chat"
if len(args) != 1 or not args[0].strip():
    sys.exit(__doc__)
request = (
    "Act as master-orchestrator in this root session. Follow the installed global "
    "master-orchestrator workflow. For substantial work use available native specialist "
    "subagents automatically, checkpoint and verify. Handle simple work directly.\n\n"
    + args[0]
)
os.execvp("codex", ["codex", *(["exec"] if mode == "exec" else []), "--", request])

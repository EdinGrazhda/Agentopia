"""Persist and validate orchestration checkpoints for the current workspace."""

import argparse
from datetime import datetime, timezone
import fcntl
from graphlib import CycleError, TopologicalSorter
import json
import os
from pathlib import Path
import re
import stat
import sys
from uuid import uuid4


QUEUE = ".agentopia-queue"
ID = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}")
LIMIT = 2


def identifier(value):
    if not isinstance(value, str) or not ID.fullmatch(value):
        raise ValueError("Expected an identifier of 1–80 letters, digits, hyphens or underscores")
    return value


def note(value):
    if not isinstance(value, str) or not value.strip() or len(value) > 16000:
        raise ValueError("Expected non-empty text up to 16000 characters")
    return value.strip()


def write_scope(value):
    if not isinstance(value, str) or "\\" in value or any(ord(char) < 32 for char in value):
        raise ValueError("Write scopes must be safe workspace-relative paths")
    parts = value.split("/")
    if any(part in {"", ".", "..", ".git", QUEUE} for part in parts):
        raise ValueError("Write scopes must be safe workspace-relative paths")
    path = Path.cwd()
    for part in parts:
        path /= part
        if path.is_symlink():
            raise ValueError(f"Write scope contains a symlink: {value}")
    return value


def timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def array(value):
    if not isinstance(value, list):
        raise ValueError("Expected an array")
    return value


def new_run(run, payload):
    if not isinstance(payload, dict):
        raise ValueError("Expected a plan object")
    raw_tasks = array(payload.get("tasks"))
    if not 1 <= len(raw_tasks) <= 128:
        raise ValueError("A plan must have 1–128 tasks")
    tasks = []
    graph = {}
    for raw in raw_tasks:
        if not isinstance(raw, dict):
            raise ValueError("Expected a task object")
        task_id = identifier(raw.get("id"))
        if task_id in graph:
            raise ValueError(f"Duplicate task: {task_id}")
        deps = list(dict.fromkeys(map(identifier, array(raw.get("deps", [])))))
        files = list(dict.fromkeys(map(write_scope, array(raw.get("files", [])))))
        graph[task_id] = deps
        tasks.append(dict(id=task_id, role=identifier(raw.get("role")), goal=note(raw.get("goal")),
                          files=files, deps=deps, status="pending", attempts=[]))
    if any(dep not in graph for deps in graph.values() for dep in deps):
        raise ValueError("Unknown task dependency")
    try:
        TopologicalSorter(graph).prepare()
    except CycleError as exc:
        raise ValueError("Task dependencies contain a cycle") from exc
    return dict(id=run, goal=note(payload.get("goal")), created_at=timestamp(), tasks=tasks)


def paths_overlap(left, right):
    return left == right or left.startswith(right + "/") or right.startswith(left + "/")


def claim(runs, current, task):
    if task["status"] != "pending":
        raise ValueError("Only a pending task can be claimed")
    finished = {item["id"] for item in current["tasks"] if item["status"] == "verified"}
    if not finished.issuperset(task["deps"]):
        raise ValueError("Complete and verify dependencies before claiming this task")
    active = [item for run in runs.values() for item in run["tasks"] if item["status"] == "active"]
    if len(active) >= LIMIT:
        raise ValueError(f"The workspace already has {LIMIT} active tasks")
    files = [write_scope(path) for path in task["files"]]
    for other in active:
        if any(paths_overlap(a, b) for a in files for b in other["files"]):
            raise ValueError(f"Write scope overlaps active task {other['id']}")
    task["status"] = "active"
    task["attempts"].append(dict(started_at=timestamp(), status="active", role=task["role"]))


def finish(task, status, **details):
    if task["status"] != "active":
        raise ValueError("Only an active task can close an attempt")
    task["attempts"][-1].update(status=status, ended_at=timestamp(), **details)
    task["status"] = "verified" if status == "verified" else "pending"


def process(args, runs):
    if args.command == "status" and args.run is None:
        return [
            dict(id=run["id"], goal=run["goal"],
                 counts={status: sum(t["status"] == status for t in run["tasks"])
                         for status in ("pending", "active", "verified")})
            for run in runs.values()
        ]
    run_id = identifier(args.run)
    if args.command == "plan":
        if run_id in runs:
            raise ValueError("A run with this ID already exists")
        runs[run_id] = args.plan
        return runs[run_id]
    if run_id not in runs:
        raise ValueError("Unknown run")
    current = runs[run_id]
    if args.command == "status":
        return current
    if args.command == "resume":
        for task in current["tasks"]:
            if task["status"] == "active":
                finish(task, "interrupted")
        return current
    task_id = identifier(args.task)
    task = next((item for item in current["tasks"] if item["id"] == task_id), None)
    if task is None:
        raise ValueError("Unknown task")
    if args.command == "claim":
        claim(runs, current, task)
    elif args.command == "verify":
        finish(task, "verified", evidence=note(args.evidence))
    elif args.command == "retry":
        role = identifier(args.role) if args.role is not None else task["role"]
        finish(task, "failed", reason=note(args.reason), next_role=role)
        task["role"] = role
    return task


def open_regular(directory, name, flags):
    fd = os.open(name, flags | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600, dir_fd=directory)
    info = os.fstat(fd)
    if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or
            info.st_uid != os.geteuid() or info.st_mode & 0o077):
        os.close(fd)
        raise ValueError(f"Queue file is not private and regular: {name}")
    return fd


def save(directory, runs):
    pending = f".state-{uuid4().hex}.tmp"
    fd = open_regular(directory, pending, os.O_WRONLY | os.O_CREAT | os.O_EXCL)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as target:
            json.dump(runs, target, ensure_ascii=False, separators=(",", ":"))
            target.flush()
            os.fsync(target.fileno())
        os.replace(pending, "state.json", src_dir_fd=directory, dst_dir_fd=directory)
        os.fsync(directory)
    finally:
        try:
            os.unlink(pending, dir_fd=directory)
        except FileNotFoundError:
            pass


def transaction(args):
    try:
        os.mkdir(QUEUE, 0o700)
    except FileExistsError:
        pass
    directory = os.open(QUEUE, os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        info = os.fstat(directory)
        if info.st_uid != os.geteuid() or info.st_mode & 0o077:
            raise ValueError("Queue directory must be private and owned by the current user")
        lock = open_regular(directory, "lock", os.O_RDWR | os.O_CREAT)
        try:
            fcntl.flock(lock, fcntl.LOCK_EX)
            try:
                ignore = open_regular(directory, ".gitignore", os.O_WRONLY | os.O_CREAT | os.O_EXCL)
            except FileExistsError:
                with os.fdopen(open_regular(directory, ".gitignore", os.O_RDONLY), "rb") as marker:
                    if marker.read(3) != b"*\n":
                        raise ValueError("Unexpected queue .gitignore contents")
            else:
                with os.fdopen(ignore, "wb") as marker:
                    marker.write(b"*\n")
            try:
                state = open_regular(directory, "state.json", os.O_RDONLY)
            except FileNotFoundError:
                runs = {}
            else:
                with os.fdopen(state, encoding="utf-8") as source:
                    runs = json.load(source)
            result = process(args, runs)
            if args.command != "status":
                save(directory, runs)
            return result
        finally:
            os.close(lock)
    finally:
        os.close(directory)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for command in ("plan", "status", "claim", "verify", "retry", "resume"):
        sub = commands.add_parser(command)
        sub.add_argument("run", **({"nargs": "?"} if command == "status" else {}))
        if command in {"claim", "verify", "retry"}:
            sub.add_argument("task")
        if command == "verify":
            sub.add_argument("evidence")
        if command == "retry":
            sub.add_argument("reason")
            sub.add_argument("role", nargs="?")
    try:
        args = parser.parse_args()
        if args.command == "plan":
            raw = sys.stdin.buffer.read(1048577)
            if len(raw) > 1048576:
                raise ValueError("Plan exceeds the 1 MiB input limit")
            args.plan = new_run(identifier(args.run), json.loads(raw))
        result = transaction(args)
        print(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
    except (ValueError, OSError) as exc:
        print(json.dumps({"error": str(exc)}, separators=(",", ":")), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

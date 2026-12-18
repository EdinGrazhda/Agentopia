"""Install only the managed role, global instructions and launcher for this user."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import tempfile
import tomllib


def write(path, data, mode):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(data)
        os.fchmod(tmp.fileno(), mode)
    os.replace(tmp.name, path)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--remove", action="store_true")
    remove = parser.parse_args().remove
    src = Path(__file__).resolve().parent
    home = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex").resolve()
    local = Path.home() / ".local"
    data = local / "share/master-orchestrator"
    manifest = data / "installed.json"
    override = home / "AGENTS.override.md"
    guide = override if override.exists() else home / "AGENTS.md"
    targets = {
        home / "agents/master-orchestrator.toml": "master-orchestrator.toml",
        local / "bin/master-orchestrator": "launcher.py",
        data / "queue_store.py": "queue_store.py",
    }
    for path in [manifest, guide, override, *targets]:
        if path.is_symlink() or path.parent.is_symlink() or (path.exists() and not path.is_file()):
            raise SystemExit(f"Unsafe installation path: {path}")
    old = json.loads(manifest.read_text()) if manifest.exists() else {}
    if old and old["guide"] != str(guide):
        raise SystemExit("Global instruction location changed. Restore it before updating.")
    if not old and remove:
        return
    for path in targets:
        if path.exists() and digest(path.read_bytes()) != old.get("files", {}).get(str(path)):
            raise SystemExit(f"Existing or modified file, leaving unchanged: {path}")

    original = guide.read_bytes() if guide.exists() else b""
    prior = old.get("block", "").encode()
    if prior and original.count(prior) != 1:
        raise SystemExit("Managed instructions changed. Reconcile before updating.")
    if not prior and b"agentopia:master-orchestrator:" in original:
        raise SystemExit("Found an unmanaged instruction block.")
    base = original.replace(prior, b"", 1) if prior else original
    if remove:
        if not base and not old["existed"]:
            guide.unlink(missing_ok=True)
        else:
            write(guide, base, guide.stat().st_mode & 0o777)
        for path in targets:
            path.unlink(missing_ok=True)
        manifest.unlink()
        return

    files = {path: (src / name).read_bytes() for path, name in targets.items()}
    assert tomllib.loads((src / "master-orchestrator.toml").read_text())["name"] == "master-orchestrator"
    block = (src / "global.md").read_bytes()
    if prior:
        block = (b"\n" if prior.startswith(b"\n") else b"") + block
        updated = original.replace(prior, block, 1)
    else:
        if base and not base.endswith(b"\n"):
            block = b"\n" + block
        updated = base + block
    state = dict(guide=str(guide), existed=old.get("existed", guide.exists()),
                 block=block.decode(), files={str(p): digest(v) for p, v in files.items()})
    if not old and guide.exists():
        backup = data / "instructions.before-install"
        if not backup.exists():
            write(backup, original, 0o600)
    # Restore earlier replacements if a later destination fails.
    changes = [(p, content, 0o700 if p.name == "master-orchestrator" else 0o600)
               for p, content in files.items()]
    changes.append((guide, updated, guide.stat().st_mode & 0o777 if guide.exists() else 0o600))
    changes.append((manifest, json.dumps(state).encode(), 0o600))
    replaced = []
    try:
        for path, content, mode in changes:
            previous = (path.read_bytes(), path.stat().st_mode & 0o777) if path.exists() else None
            write(path, content, mode)
            replaced.append((path, previous))
    except OSError:
        for path, previous in reversed(replaced):
            if previous is None:
                path.unlink()
            else:
                write(path, *previous)
        raise
    print(f"Installed master-orchestrator for {home}")


if __name__ == "__main__":
    main()

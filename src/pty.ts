import { serverDetector } from "./serverUrl";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node-pty";
export function launchTerminal(
  cwd: string,
  kind: "cli" | "shell",
  write: (s: string) => void,
  closed: (code: number) => void,
  onServer: (url: string) => void,
) {
  const executable =
    kind === "shell"
      ? process.env.SHELL || "/bin/bash"
      : process.env.AGENTOPIA_CODEX_BIN || "codex";
  const term = spawn(executable, [], {
    cwd,
    env: { ...process.env, PWD: cwd, TERM: "xterm-256color" },
    name: "xterm-256color",
    cols: 100,
    rows: 18,
  });
  // Keep a short in-memory terminal replay only for switching between open projects.
  let replay = "";
  const laravel = existsSync(join(cwd, "artisan"));
  let pending: NodeJS.Timeout | undefined;
  const detect =
    kind === "shell"
      ? serverDetector(laravel, (url) => {
          clearTimeout(pending);
          // Give the companion Vite process a moment to publish Laravel's hot file.
          pending = setTimeout(() => onServer(url), laravel ? 1200 : 150);
        })
      : undefined;
  term.onData((chunk) => {
    detect?.(chunk);
    replay = (replay + chunk).slice(-128 * 1024);
    write(chunk);
  });
  term.onExit(({ exitCode }) => {
    clearTimeout(pending);
    replay = "";
    closed(exitCode);
  });
  return {
    term,
    repaint() {
      write(replay);
    },
    close() {
      term.kill();
    },
  };
}

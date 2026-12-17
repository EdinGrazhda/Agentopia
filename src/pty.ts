import { spawn } from "node-pty";
export function launchCli(
  cwd: string,
  write: (s: string) => void,
  closed: (code: number) => void,
) {
  const term = spawn(process.env.AGENTOPIA_CODEX_BIN || "codex", [], {
    cwd,
    env: { ...process.env, TERM: "xterm-256color" },
    name: "xterm-256color",
    cols: 100,
    rows: 18,
  });
  // Keep a short in-memory terminal replay only for switching between open projects.
  let replay = "";
  term.onData((chunk) => {
    replay = (replay + chunk).slice(-128 * 1024);
    write(chunk);
  });
  term.onExit(({ exitCode }) => {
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

import React, { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import type { Action } from "./rpc";

export default function Cli({
  cwd,
  act,
  visible,
  running,
}: {
  cwd: string;
  act: (a: Action) => Promise<unknown>;
  visible: boolean;
  running: boolean;
}) {
  const node = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!node.current || !running) return;
    const term = new Terminal({
      fontSize: 13,
      scrollback: 2000,
      theme: { background: "#14191f", foreground: "#d0dce5" },
      allowProposedApi: false,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(node.current);
    const stop = window.office.listen((project, chunk) => {
      if (cwd === project) term.write(chunk);
    });
    const listener = term.onData((input) => void act({ op: "key", input }));
    const resize = new ResizeObserver(() => {
      if (!node.current?.clientWidth || !node.current?.clientHeight) return;
      fit.fit();
      term.focus();
      void act({
        op: "resize",
        cols: Math.max(term.cols, 2),
        rows: Math.max(term.rows, 2),
      });
    });
    resize.observe(node.current);
    void act({ op: "repaint" });
    return () => {
      resize.disconnect();
      listener.dispose();
      stop();
      term.dispose();
    };
  }, [cwd, running]);
  return (
    <div
      style={{
        display: visible ? "flex" : "none",
        flex: 1,
        minHeight: 0,
        flexDirection: "column",
      }}
    >
      {running ? (
        <>
          <section>
            <small>
              Independent CLI · Approvals and input stay in this terminal
            </small>
            <i />
            <button onClick={() => act({ op: "stopCli" })}>
              End CLI session
            </button>
          </section>
          <div style={{ flex: 1, minHeight: 0 }} ref={node} />
        </>
      ) : (
        <section>
          <button className="primary" onClick={() => act({ op: "startCli" })}>
            Launch Codex CLI
          </button>
          <small>
            Exclusive checkout access. Scheduled tasks wait until the CLI exits.
          </small>
        </section>
      )}
    </div>
  );
}

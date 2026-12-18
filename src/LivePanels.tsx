import React, { useEffect, useState } from "react";
import { RefreshCw, Maximize2, Columns2, X } from "lucide-react";

export function LiveChanges({ cwd }: { cwd: string }) {
  const views = {
    diff: "Changes",
    commits: "Commits",
    branches: "Branches",
    pushes: "Pushes",
  };
  const [view, select] = useState<keyof typeof views>("diff");
  return (
    <>
      <section className="git-views" aria-label="Git views">
        {Object.entries(views).map(([key, label]) => (
          <button
            key={key}
            aria-pressed={key === view}
            className={key === view ? "on" : ""}
            onClick={(e) => {
              e.currentTarget.closest(".log")?.scrollTo(0, 0);
              select(key as keyof typeof views);
            }}
          >
            {label}
          </button>
        ))}
      </section>
      <GitReport key={view} cwd={cwd} view={view} />
    </>
  );
}

function GitReport({
  cwd,
  view,
}: {
  cwd: string;
  view: "diff" | "commits" | "branches" | "pushes";
}) {
  const [report, setReport] = useState<
    string | { branch: string; rows: string[][] }
  >("Checking Git…");
  useEffect(() => {
    let stopped = false;
    let timer: number;
    async function poll() {
      try {
        const result = await window.office.call({ op: view, cwd });
        if (!stopped) setReport(result as typeof report);
      } catch {
        if (!stopped) setReport("Could not read Git data for this project.");
      }
      if (!stopped)
        timer = window.setTimeout(poll, view === "diff" ? 2000 : 10000);
    }
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [cwd, view]);
  if (typeof report !== "string") {
    const hints = {
      commits: "Latest 60 commits across all refs",
      branches: "Local and remote branches · last known upstream status",
      pushes: "Latest 40 push updates recorded in this local reflog",
      diff: "",
    };
    return (
      <>
        <small className="git-context">
          {report.branch} · {hints[view]}
        </small>
        {!report.rows.length && (
          <p>
            {view === "pushes"
              ? "No pushes recorded in this checkout."
              : view === "branches"
                ? "No branches yet."
                : "No commits yet."}
          </p>
        )}
        {report.rows.map(([a, b, c, d, e, ref], i) => {
          const remote = ref?.startsWith("refs/remotes/");
          return (
            <div className="git-entry" key={i}>
              {view === "branches" ? (
                <>
                  <em>{a === "*" ? "Current" : remote ? "Remote" : "Local"}</em>
                  <b>{b}</b>
                  <code>{c}</code>
                  {!remote && (
                    <small>
                      {d ? d + " " + (e || "· up to date") : "No upstream"}
                    </small>
                  )}
                </>
              ) : (
                <>
                  <code>{a}</code>
                  <b>{b}</b>
                  <small>
                    {view === "commits"
                      ? [c, d, e].filter(Boolean).join(" · ")
                      : [c, d].join(" · ")}
                  </small>
                </>
              )}
            </div>
          );
        })}
      </>
    );
  }
  return (
    <>
      <small>Live changes · checking every 2 seconds</small>
      <pre className="patch">
        {report.split("\n").map((line, i) => (
          <span
            key={i}
            className={
              line.startsWith("+")
                ? "added"
                : line.startsWith("-")
                  ? "removed"
                  : line.startsWith("@@")
                    ? "hunk"
                    : undefined
            }
          >
            {line}
            {"\n"}
          </span>
        ))}
      </pre>
      {/^## [^\n]+\n*$/.test(report) && <small>No uncommitted changes.</small>}
    </>
  );
}

export function Preview({
  server,
  visible,
  expanded,
  toggle,
  close,
}: {
  server?: import("./core").Snapshot["server"];
  visible: boolean;
  expanded: boolean;
  toggle: () => void;
  close: () => void;
}) {
  const [address, setAddress] = useState("");
  const [src, setSrc] = useState("");
  const [error, setError] = useState("");
  const [revision, reload] = useState(0);
  useEffect(() => {
    if (!server) return;
    setAddress(server.url);
    setSrc(server.url);
    setError("");
    reload((n) => n + 1);
  }, [server?.id]);
  if (!visible) return null;
  return (
    <>
      <form
        className="preview-bar"
        onSubmit={(event) => {
          event.preventDefault();
          try {
            const url = new URL(
              address.includes("://") ? address : "http://" + address,
            );
            if (
              !["http:", "https:"].includes(url.protocol) ||
              !["localhost", "127.0.0.1"].includes(url.hostname) ||
              url.username ||
              url.password
            )
              throw Error();
            setSrc(url.href);
            setError("");
            reload((n) => n + 1);
          } catch {
            setError(
              "Enter a local HTTP or HTTPS address using localhost or 127.0.0.1.",
            );
          }
        }}
      >
        <input
          aria-label="Preview address"
          placeholder="http://localhost:5173"
          value={address}
          onChange={(e) => setAddress(e.target.value.trim())}
          required
        />
        <button className="primary">Open preview</button>
        <button
          type="button"
          title="Reload preview"
          disabled={!src}
          onClick={() => reload((n) => n + 1)}
        >
          <RefreshCw />
        </button>
        <button
          type="button"
          title={expanded ? "Restore split view" : "Expand preview"}
          onClick={toggle}
        >
          {expanded ? <Columns2 /> : <Maximize2 />}
        </button>
        <button type="button" title="Close preview" onClick={close}>
          <X />
        </button>
      </form>
      {error && (
        <small role="alert" className="warn">
          {error}
        </small>
      )}
      {src ? (
        <iframe
          className="preview-frame"
          key={revision}
          title="Project preview"
          src={src}
          sandbox="allow-scripts allow-same-origin allow-forms"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="preview-empty">
          <h2>Project preview</h2>
          <p>
            Start a server in Terminal to open it here automatically, or enter a
            local URL above.
          </p>
        </div>
      )}
    </>
  );
}

import { useEffect, useState, memo } from "react";
import type { Snapshot } from "./core";
import type { Action } from "./rpc";
import type { ReviewList } from "./gitReview";
import { reviewLines } from "./reviewLines";

const Compare = memo(function Compare({
  path,
  diff,
  type = "update",
}: {
  path: string;
  diff: string;
  type?: string;
}) {
  const rows = reviewLines(diff, type);
  return (
    <div className="compare">
      <strong>{path}</strong>
      <table aria-label={path}>
        <thead>
          <tr>
            <th>Old</th>
            <th>New</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) =>
            r.kind === "header" ? (
              <tr key={i}>
                <td className="hunk" colSpan={2}>
                  {r.old?.text}
                </td>
              </tr>
            ) : (
              <tr key={i} className={r.kind}>
                {[r.old, r.next].map((side, k) => (
                  <td key={k}>
                    {side && (
                      <>
                        <span>
                          {side.number}{" "}
                          {r.kind === "same"
                            ? " "
                            : r.kind === "modified"
                              ? "~"
                              : k
                                ? "+"
                                : "−"}
                        </span>
                        <code>{side.text}</code>
                      </>
                    )}
                  </td>
                ))}
              </tr>
            ),
          )}
        </tbody>
      </table>
      {!rows.length && <small>Empty file</small>}
    </div>
  );
});

export default function CodeReview({
  snap,
  act,
}: {
  snap: Snapshot;
  act: (a: Action) => Promise<unknown>;
}) {
  const state = snap.state!;
  const pending = state.pending.filter((p) => p.files);
  const [git, setGit] = useState<ReviewList>();
  const [busy, setBusy] = useState(false);
  const [version, refresh] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    let stale = false;
    setGit(undefined);
    setError("");
    window.office
      .call({ op: "reviewGit", cwd: state.cwd })
      .then((data) => {
        if (!stale) setGit(data as ReviewList);
      })
      .catch(() => {
        if (!stale)
          setError(
            "Git review unavailable. Open a repository with a diff under 4 MB.",
          );
      });
    return () => {
      stale = true;
    };
  }, [version, state.cwd, pending.length]);
  async function decide(
    ids: string[],
    accept: boolean,
    source: "pending" | "git",
  ) {
    if (
      source === "git" &&
      !accept &&
      ids.length > 1 &&
      !window.confirm(
        "Discard all " +
          ids.length +
          " displayed Git changes from disk? This includes your own unstaged edits and cannot be undone in Agentopia.",
      )
    )
      return;
    setBusy(true);
    try {
      if (source === "git") await act({ op: "reviewDecision", ids, accept });
      else
        for (const id of ids)
          if ((await act({ op: "answer", id, accept })) === false) break;
    } finally {
      setBusy(false);
      refresh((n) => n + 1);
    }
  }
  function buttons(
    ids: string[],
    source: "pending" | "git",
    all = false,
    allow = true,
  ) {
    return (
      <div
        className="decisions"
        role="group"
        aria-label={source === "git" ? "Git changes" : "File requests"}
      >
        <button
          disabled={busy || !ids.length || !allow}
          onClick={() => decide(ids, true, source)}
        >
          Accept{all ? " All" : ""}
        </button>
        <button
          className="warn"
          disabled={busy || !ids.length}
          onClick={() => decide(ids, false, source)}
        >
          Reject{all ? " All" : ""}
        </button>
      </div>
    );
  }
  return (
    <div className="review">
      <section className="review-options">
        <label>
          <input
            type="checkbox"
            role="switch"
            checked={!!snap.autoAccept}
            onChange={(e) =>
              act({ op: "autoAccept", enabled: e.target.checked })
            }
          />{" "}
          Auto-Accept
        </label>
        <small>
          Automatically approve future eligible file requests in this project
          until restart. Commands and permissions still follow your session
          settings.
        </small>
      </section>
      <section className="review-key">
        <span>+ Added</span>
        <span>~ Modified</span>
        <span>− Removed</span>
      </section>
      <section>
        <h3>Pending file requests · {pending.length}</h3>
        <i />
        {buttons(
          pending.map((p) => p.key),
          "pending",
          true,
          pending.every((p) => p.canAccept),
        )}
      </section>
      {!pending.length ? (
        <p>No file requests awaiting approval.</p>
      ) : (
        <p>Each request is applied or declined as a unit.</p>
      )}
      {pending.map((p) => (
        <div key={p.key} className="review-item">
          <section>
            <b>
              {state.people.find((person) => person.id === p.id)?.name} ·{" "}
              {p.files?.length} {p.files?.length === 1 ? "file" : "files"}
            </b>
            <i />
            {buttons([p.key], "pending", false, p.canAccept)}
          </section>
          {!p.canAccept && (
            <p className="warn">
              This request is read-only or cannot be safely displayed in full.
              Only rejection is available.
            </p>
          )}
          {p.files?.map((f, i) => (
            <Compare
              key={i}
              path={
                f.kind.type +
                " · " +
                f.path +
                (f.kind.type === "update" && f.kind.move_path
                  ? " → " + f.kind.move_path
                  : "")
              }
              diff={f.diff}
              type={f.kind.type}
            />
          ))}
          <details>
            <summary>Original request</summary>
            <pre>{p.action}</pre>
          </details>
        </div>
      ))}
      <section>
        <h3>Unstaged Git changes{git && " · " + git.blocks.length}</h3>
        <button disabled={busy} onClick={() => refresh((n) => n + 1)}>
          Refresh diff
        </button>
        <i />
        {buttons(git?.blocks.map((b) => b.id) ?? [], "git", true)}
      </section>
      <p>
        Accept stages tracked edits. Reject undoes them on disk, including your
        own edits. Auto-Accept leaves this list alone.
      </p>
      {error && <p role="status">{error}</p>}
      {!error && !git && <p>Loading changes…</p>}
      {!!git?.skipped && (
        <p className="warn">
          {git.skipped} unsupported or sensitive file(s) excluded from review
          and bulk actions.
        </p>
      )}
      {git && !git.blocks.length && <p>No reviewable unstaged text changes.</p>}
      {git?.blocks.map((b, i) => (
        <div className="review-item" key={b.id}>
          <section>
            <b>Change {i + 1}</b>
            <i />
            {buttons([b.id], "git")}
          </section>
          <Compare path={b.path} diff={b.diff} />
        </div>
      ))}
    </div>
  );
}

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import type { Entry, Member } from "./core";

const labels: Record<string, string> = {
  started: "Started",
  user: "Assigned",
  child: "Assigned",
  plan: "Plan",
  command: "Command",
  output: "Output",
  file: "Files changed",
  tool: "Tool",
  test: "Tests",
  diff: "Diff",
  collaboration: "Collaboration",
  approval: "Approval requested",
  resolved: "Request resolved",
  message: "Message",
  delta: "Writing",
  history: "Thread history",
  notice: "Notice",
  disconnected: "Disconnected",
  error: "Error",
  interrupted: "Interrupted",
  completed: "Completed",
};

export function pipeline(person: Member, events: Entry[]) {
  const own = events.filter(
    (e) => e.id === person.id && e.time >= (person.started ?? 0),
  );
  const start = own.findLastIndex((e) => e.type === "started");
  const turn = own[start]?.turn;
  const steps: {
    seq: number;
    time: number;
    title: string;
    text: string;
    output: string;
    failed: boolean;
  }[] = [];
  const items = new Map<string, (typeof steps)[number]>();
  for (const e of own.slice(Math.max(0, start))) {
    if (turn && e.turn && e.turn !== turn) continue;
    let title = labels[e.type];
    if (
      e.type === "status" &&
      ["planning", "blocked", "waiting for approval"].includes(e.status ?? "")
    )
      title = e.status!;
    if (!title) continue;
    const previous = e.item && items.get(e.item);
    if (previous && e.type === "output") {
      const output = e.text || "";
      previous.output = (
        e.aggregated ? output : previous.output + output
      ).slice(-24000);
      continue;
    }
    if (e.type === "command") {
      if (e.status === "testing") title = "Tests";
      if (e.status === "reading files") title = "Reading files";
    }
    if (e.type === "tool" && e.status === "coding") title = "Editing files";
    if (previous && e.type === "tool" && previous.title !== "Output")
      title = previous.title;
    if (e.exitCode !== undefined) title += " · exit " + e.exitCode;
    const step = previous || {
      seq: e.seq,
      time: e.time,
      title,
      text: "",
      output: "",
      failed: false,
    };
    if (!previous) {
      steps.push(step);
      if (e.item) items.set(e.item, step);
    }
    step.title = title;
    step.text =
      e.text || (e.type === "child" ? person.task : e.status) || title;
    step.failed = e.type === "error" || !!e.exitCode;
  }
  return steps.reverse();
}

export default function Pipeline({
  person,
  events,
}: {
  person: Member;
  events: Entry[];
}) {
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  const [all, showAll] = useState(false);
  const steps = pipeline(person, events);
  return (
    <div className="pipeline" role="region" aria-label="Work pipeline">
      <button
        type="button"
        className="pipeline-toggle"
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={() => setExpanded((open) => !open)}
      >
        Work pipeline <ChevronDown aria-hidden="true" />
      </button>
      <div id={contentId} hidden={!expanded}>
        <div className="pipeline-state" role="status">
          {person.status}
        </div>
        {!steps.length && (
          <small>
            {person.task
              ? "No steps recorded for this task yet."
              : "No recorded steps."}
          </small>
        )}
        <ol>
          {(all ? steps : steps.slice(0, 5)).map((step) => (
            <li key={step.seq} className={step.failed ? "warn" : ""}>
              <details>
                <summary>
                  <time>
                    {new Date(step.time).toLocaleTimeString([], {
                      hour12: false,
                    })}
                  </time>
                  {step.title}
                  {step.text.toLowerCase() !== step.title.toLowerCase() && (
                    <span>{step.text}</span>
                  )}
                </summary>
                <pre>
                  {step.text}
                  {step.output && "\n\n" + step.output}
                </pre>
              </details>
            </li>
          ))}
        </ol>
        {steps.length > 5 && (
          <button onClick={() => showAll(!all)} aria-expanded={all}>
            {all ? "Show latest five" : "Show all " + steps.length + " steps"}
          </button>
        )}
      </div>
    </div>
  );
}

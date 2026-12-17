export type Side = { number: number; text: string };
export type Row = {
  old?: Side;
  next?: Side;
  kind: "same" | "modified" | "added" | "removed" | "header";
};

export function reviewLines(diff: string, type = "update"): Row[] {
  const rows: Row[] = [];
  const lines = diff.split("\n");
  if (lines.at(-1) === "") lines.pop();
  let old = 1,
    next = 1;
  const unified = lines.some((line) => /^@@ -\d/.test(line));
  const minus: Side[] = [],
    plus: Side[] = [];
  function flush() {
    for (let i = 0; i < Math.max(minus.length, plus.length); i++)
      rows.push({
        old: minus[i],
        next: plus[i],
        kind: !minus[i] ? "added" : !plus[i] ? "removed" : "modified",
      });
    minus.length = plus.length = 0;
  }
  for (const line of lines) {
    const h = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (h) {
      flush();
      old = Number(h[1]);
      next = Number(h[2]);
      rows.push({ kind: "header", old: { number: 0, text: line } });
    } else if (!unified && type === "add")
      plus.push({ number: next++, text: line });
    else if (!unified && type === "delete")
      minus.push({ number: old++, text: line });
    else if (unified && !rows.length) continue;
    else if (line.startsWith("-"))
      minus.push({ number: old++, text: line.slice(1) });
    else if (line.startsWith("+"))
      plus.push({ number: next++, text: line.slice(1) });
    else if (line.startsWith("\\ No newline")) {
      const last = plus.at(-1) ?? minus.at(-1);
      if (last) last.text += " ⏎ (no final newline)";
    } else {
      flush();
      const text = line.replace(/^ /, "");
      rows.push({
        kind: "same",
        old: { number: old++, text },
        next: { number: next++, text },
      });
    }
  }
  flush();
  return rows;
}

import { stripVTControlCharacters } from "node:util";

// Only recognize server startup announcements, never URLs echoed in prompts or requests.
export function serverUrl(line: string, laravel: boolean) {
  const clean = stripVTControlCharacters(line)
    .trim()
    .replace(/^(?:\[[\w.-]+\]\s*)+/, "")
    .replace(/^(?:INFO\s+|[➜→-]\s*)/i, "");
  const match = clean.match(
    /^(Local\s*:|Server (?:running|listening) (?:on|at)|Listening (?:on|at)|Serving HTTP on [\w.]+ port \d+|PHP [\d.]+ Development Server)\s*[(\[]?(https?:\/\/)(localhost|127\.0\.0\.1|0\.0\.0\.0):([0-9]{1,5})\/?[)\]]?\s*(?:\.{1,3}|started)?$/i,
  );
  if (!match || (laravel && /^local/i.test(match[1]))) return;
  const port = Number(match[4]);
  if (!port || port > 65535) return;
  const host = match[3] === "0.0.0.0" ? "127.0.0.1" : match[3];
  return match[2] + host + ":" + port;
}

export function serverDetector(
  laravel: boolean,
  announce: (url: string) => void,
) {
  let tail = "";
  let skip = false;
  return (chunk: string) => {
    const lines = chunk.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (!skip) tail += lines[i];
      if (tail.length > 8192) {
        tail = "";
        skip = true;
      }
      if (i === lines.length - 1) break;
      const url = skip ? undefined : serverUrl(tail, laravel);
      if (url) announce(url);
      tail = "";
      skip = false;
    }
  };
}

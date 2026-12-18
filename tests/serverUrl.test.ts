import { it, expect } from "vitest";
import { serverDetector, serverUrl } from "../src/serverUrl";

it("selects Laravel's actual fallback port even when Vite announces first and last", () => {
  const urls: string[] = [];
  const feed = serverDetector(true, (url) => urls.push(url));
  feed("[vite]   ➜  Local:   http://localhost:5173/\r\n[server]   \x1b[4");
  feed("1mINFO\x1b[0m  Server running on [http://127.0.0.1:80");
  feed("01].\r\n[vite] ➜ Local: http://localhost:5174/\n");
  expect(urls).toEqual(["http://127.0.0.1:8001"]);
});
it("detects standalone Vite, Next, Python and wildcard bindings", () => {
  expect(serverUrl(" ➜  Local:   http://localhost:5173/", false)).toBe(
    "http://localhost:5173",
  );
  expect(serverUrl("- Local: https://localhost:3000", false)).toBe(
    "https://localhost:3000",
  );
  expect(
    serverUrl(
      "Serving HTTP on 127.0.0.1 port 8000 (http://127.0.0.1:8000/) ...",
      false,
    ),
  ).toBe("http://127.0.0.1:8000");
  expect(serverUrl("Listening on http://0.0.0.0:4000", false)).toBe(
    "http://127.0.0.1:4000",
  );
});
it("ignores arbitrary messages, remote URLs and sensitive paths", () => {
  for (const line of [
    "curl http://localhost:8000",
    "Local: http://localhost:8000@example.org",
    "Local: http://localhost:3000/logout",
    "Local: https://example.com:8080",
    "Local: http://localhost:70000",
    "Local: http://127.0.0.1:0",
    "GET http://localhost:8080/",
  ]) {
    expect(serverUrl(line, false)).toBeUndefined();
  }
});

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
const lock = JSON.parse(readFileSync("package-lock.json"));
for (const [dir, meta] of Object.entries(lock.packages)) {
  if (!dir || meta.dev || !existsSync(dir)) continue;
  const license = readdirSync(dir).find((f) =>
    /^(license|licence|copying)(\..+)?$/i.test(f),
  );
  console.log(
    "\n### " +
      dir.split("node_modules/").at(-1) +
      " " +
      meta.version +
      " · " +
      meta.license +
      "\n",
  );
  if (license) console.log(readFileSync(join(dir, license), "utf8"));
  else console.log("See " + meta.resolved);
}

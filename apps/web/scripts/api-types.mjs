import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import openapiTS, { astToString } from "openapi-typescript";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const result = spawnSync(
  "uv",
  ["run", "--locked", "python", "-m", "infrastructure.scripts.export_openapi"],
  { cwd: root, encoding: "utf8" },
);
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(result.stderr);
const generated = astToString(await openapiTS(JSON.parse(result.stdout)));
const target = new URL("../src/lib/api-schema.d.ts", import.meta.url);
if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8") !== generated) {
    console.error("API types are stale. Run npm run api:types.");
    process.exitCode = 1;
  }
} else {
  writeFileSync(target, generated);
  console.log("Updated frontend API types.");
}

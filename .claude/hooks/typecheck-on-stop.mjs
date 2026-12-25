// Stop: type errors send the session back to work once. If they are still there
// on the next stop, it only warns, because a failing test written before its
// code does not compile and would otherwise loop forever.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const { stop_hook_active: alreadyBlocked } = JSON.parse(
  readFileSync(0, "utf8"),
);

const result = spawnSync(
  process.execPath,
  ["node_modules/typescript/bin/tsc", "--noEmit", "--pretty", "false"],
  { cwd: root, encoding: "utf8" },
);
if (result.status === 0) process.exit(0);

if (alreadyBlocked) {
  console.log(
    JSON.stringify({ systemMessage: "Stopped with type errors (tsc)." }),
  );
  process.exit(0);
}

const lines = `${result.stdout}${result.stderr}`.trim().split("\n");
console.error(
  [
    "tsc --noEmit failed. Fix these errors, or stop again if they come from a",
    "test that is meant to fail:",
    ...lines.slice(0, 20),
  ].join("\n"),
);
process.exit(2);

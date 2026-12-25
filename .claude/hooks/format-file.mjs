// PostToolUse (Edit|Write): formats the file that was just changed.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const file = JSON.parse(readFileSync(0, "utf8")).tool_input?.file_path;
if (!file) process.exit(0);

const relative = path.relative(root, path.resolve(root, file));
if (relative.startsWith("..") || path.isAbsolute(relative)) process.exit(0);

const result = spawnSync(
  process.execPath,
  [
    "node_modules/prettier/bin/prettier.cjs",
    "--write",
    "--ignore-unknown",
    relative,
  ],
  { cwd: root, encoding: "utf8" },
);
if (result.status !== 0) {
  console.error(`Prettier failed on ${relative}:\n${result.stderr}`);
  process.exit(2);
}

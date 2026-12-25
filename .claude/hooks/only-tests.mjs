// PreToolUse (Edit|Write) for the test-writer subagent: tests/ only.
import { readFileSync } from "node:fs";
import path from "node:path";

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const file = JSON.parse(readFileSync(0, "utf8")).tool_input?.file_path ?? "";

const relative = path.relative(
  path.join(root, "tests"),
  path.resolve(root, file),
);
if (!file || relative.startsWith("..") || path.isAbsolute(relative)) {
  console.error(`test-writer may only edit files under tests/, not "${file}".`);
  process.exit(2);
}

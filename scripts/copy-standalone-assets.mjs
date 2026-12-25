// `output: "standalone"` leaves static files out of the server folder.
import { cpSync, existsSync } from "node:fs";

// Git does not keep an empty folder, so a clean clone may have no public/.
if (existsSync("public")) {
  cpSync("public", ".next/standalone/public", { recursive: true });
}
cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });

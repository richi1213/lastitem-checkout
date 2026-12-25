import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

// Validated on use, not on import: `next build` loads server modules without a
// database configured.
export function getEnv() {
  return envSchema.parse(process.env);
}

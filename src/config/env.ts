import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
});

export type Env = z.infer<typeof envSchema>;

function parseEnv(): Env {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const fields = Object.entries(z.flattenError(result.error).fieldErrors)
      .map(([field, messages]) => `  ${field}: ${messages.join(", ")}`)
      .join("\n");
    console.error(`Invalid environment variables:\n${fields}`);
    process.exit(1);
  }
  return result.data;
}

export const env = parseEnv();

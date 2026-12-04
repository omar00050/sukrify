import { z } from "zod";

const ENV_KEYS = [
  "DATABASE_URL",
  "AUTH_SECRET",
  "AUTH_URL",
  "NEXT_PUBLIC_APP_URL",
  "PORT",
  "ANALYTICS_SALT",
  "ADMIN_EMAILS",
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
  "OPENROUTER_API_KEY",
  "OPENROUTER_BENCHMARK_API_KEY",
  "OPENCODE_GO_API_KEY",
  "GEMINI_API_KEY",
  "GEMINI_API_KEY_1",
  "GEMINI_API_KEY_2",
  "OCR_OPENCODE_DAILY_LIMIT",
  "OCR_OPENCODE_PER_IMAGE_LIMIT",
  "OCR_SAMPLES_DB_PATH",
  "GOOGLE_SITE_VERIFICATION",
] as const;

function optionalInt(defaultValue: number, min: number, max: number) {
  return z.preprocess(
    (value) => (value === "" || value == null ? undefined : value),
    z.coerce.number().int().min(min).max(max).default(defaultValue),
  );
}

function literalQuoted(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  return (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  );
}

function urlWithProtocols(protocols: string[]) {
  return z.string().trim().superRefine((value, context) => {
    try {
      const url = new URL(value);
      if (!protocols.includes(url.protocol)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: `must use ${protocols.join(" or ")}`,
        });
      }
    } catch {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "must be a valid URL",
      });
    }
  });
}

const emailListSchema = z
  .string()
  .default("")
  .superRefine((value, context) => {
    const entries = value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    for (const entry of entries) {
      if (!z.string().email().safeParse(entry).success) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: `contains an invalid email address: ${entry}`,
        });
      }
    }
  });

export const envSchema = z.object({
  DATABASE_URL: urlWithProtocols([
    "file:",
    "postgres:",
    "postgresql:",
    "mysql:",
    "mysql2:",
  ]),
  AUTH_SECRET: z.string().min(32, "must be at least 32 characters"),
  AUTH_URL: urlWithProtocols(["http:", "https:"]),
  NEXT_PUBLIC_APP_URL: urlWithProtocols(["http:", "https:"]),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  ANALYTICS_SALT: z
    .string()
    .min(16, "must be at least 16 characters; generate one with openssl rand -hex 32"),
  ADMIN_EMAILS: emailListSchema,
  VAPID_PUBLIC_KEY: z.string().trim().default(""),
  VAPID_PRIVATE_KEY: z.string().trim().default(""),
  VAPID_SUBJECT: z.string().trim().default(""),
  OPENROUTER_API_KEY: z.string().trim().default(""),
  OPENROUTER_BENCHMARK_API_KEY: z.string().trim().default(""),
  OPENCODE_GO_API_KEY: z.string().trim().default(""),
  GEMINI_API_KEY: z.string().trim().default(""),
  GEMINI_API_KEY_1: z.string().trim().default(""),
  GEMINI_API_KEY_2: z.string().trim().default(""),
  OCR_OPENCODE_DAILY_LIMIT: optionalInt(20, 1, 1000),
  OCR_OPENCODE_PER_IMAGE_LIMIT: optionalInt(3, 1, 100),
  OCR_SAMPLES_DB_PATH: z.string().trim().default(""),
  GOOGLE_SITE_VERIFICATION: z.string().trim().default(""),
}).superRefine((env, context) => {
  const keysConfigured = Boolean(env.VAPID_PUBLIC_KEY || env.VAPID_PRIVATE_KEY);
  if (keysConfigured && !(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        "VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must both be set to enable push notifications",
    });
  }
  if (env.VAPID_SUBJECT && !/^(mailto:|https:)/.test(env.VAPID_SUBJECT)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["VAPID_SUBJECT"],
      message: "must be a mailto: or https: URI",
    });
  }
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  for (const key of ENV_KEYS) {
    if (literalQuoted(source[key])) {
      throw new Error(
        `${key} contains literal quotes; remove them in your hosting panel or .env file.`,
      );
    }
  }

  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return result.data;
}

let cached: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cached) cached = parseEnv(process.env);
  return cached;
}

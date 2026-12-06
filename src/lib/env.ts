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
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_USER",
  "SMTP_PASS",
  "MAIL_FROM",
  "MAIL_REPLY_TO",
  "MAIL_BRAND_NAME",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
  "TURNSTILE_SECRET_KEY",
] as const;

function optionalInt(defaultValue: number, min: number, max: number) {
  return z.preprocess(
    (value) => (value === "" || value == null ? undefined : value),
    z.coerce.number().int().min(min).max(max).default(defaultValue),
  );
}

function optionalBool(defaultValue: boolean) {
  return z.preprocess((value) => {
    if (value == null || value === "") return undefined;
    if (typeof value === "boolean") return value;
    const normalized = String(value).trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(normalized)) return true;
    if (["false", "0", "no", "off"].includes(normalized)) return false;
    return value;
  }, z.boolean().default(defaultValue));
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
  SMTP_HOST: z.string().trim().default(""),
  SMTP_PORT: optionalInt(587, 1, 65535),
  SMTP_SECURE: optionalBool(false),
  SMTP_USER: z.string().trim().default(""),
  SMTP_PASS: z.string().default(""),
  MAIL_FROM: z.string().trim().default(""),
  MAIL_REPLY_TO: z.string().trim().default("support@sukrify.com"),
  MAIL_BRAND_NAME: z.string().trim().default("Sukrify"),
  GOOGLE_CLIENT_ID: z.string().trim().default(""),
  GOOGLE_CLIENT_SECRET: z.string().default(""),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().trim().default(""),
  TURNSTILE_SECRET_KEY: z.string().default(""),
}).superRefine((env, context) => {
  if ((env.SMTP_USER.length > 0) !== (env.SMTP_PASS.length > 0)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "SMTP_USER and SMTP_PASS must both be set, or both be empty",
    });
  }
  if (env.SMTP_HOST && !env.MAIL_FROM) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["MAIL_FROM"],
      message: "MAIL_FROM is required when SMTP_HOST is set",
    });
  }
  if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must both be set to enable Google sign-in",
    });
  }
  if (Boolean(env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) !== Boolean(env.TURNSTILE_SECRET_KEY)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        "NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must both be set to enable Cloudflare Turnstile",
    });
  }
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

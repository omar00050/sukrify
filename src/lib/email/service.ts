import nodemailer, { type Transporter } from "nodemailer";
import { SITE_CONFIG } from "@/config/site";
import { getEnv } from "@/lib/env";
import { getSiteUrl } from "@/lib/seo";
import {
  normalizeEmailLocale,
  renderAccountDeletionOtp,
  renderAdminDeleteOtp,
  renderEmailChangeOtp,
  renderEmailChangedNotice,
  renderGenericNotification,
  renderGoogleTakeoverNotice,
  renderManualVerificationNotice,
  renderPasswordChanged,
  renderPasswordReset,
  renderSuspendedNotice,
  renderTestEmail,
  renderUnsuspendedNotice,
  renderVerifyEmailOtp,
  renderWelcome,
  type EmailChrome,
  type EmailLocale,
  type RenderedEmail,
} from "@/lib/email/templates";

export interface EmailResult {
  ok: boolean;
  messageId?: string;
  error?: string;
}

export function isEmailConfigured(): boolean {
  try {
    const env = getEnv();
    return Boolean(env.SMTP_HOST && env.MAIL_FROM);
  } catch {
    return false;
  }
}

export function emailSupportAddress(): string {
  try {
    const env = getEnv();
    return env.MAIL_REPLY_TO || SITE_CONFIG.supportEmail;
  } catch {
    return SITE_CONFIG.supportEmail;
  }
}

function chrome(): EmailChrome {
  let brandName: string = SITE_CONFIG.brandName;
  let supportEmail: string = SITE_CONFIG.supportEmail;
  try {
    const env = getEnv();
    brandName = env.MAIL_BRAND_NAME || brandName;
    supportEmail = env.MAIL_REPLY_TO || supportEmail;
  } catch {
    // Fall back to the site defaults when env validation is unavailable.
  }
  return {
    brandName,
    supportEmail,
    facebookUrl: SITE_CONFIG.facebookUrl,
    appUrl: getSiteUrl(),
  };
}

function redactSecrets(text: string): string {
  let value = text;
  try {
    const env = getEnv();
    for (const secret of [env.SMTP_PASS, env.SMTP_USER]) {
      if (secret && secret.length >= 3) value = value.split(secret).join("[redacted]");
    }
  } catch {
    // Nothing to redact when the environment cannot be read.
  }
  const single = value.replace(/\s+/g, " ").trim();
  return single.length > 400 ? `${single.slice(0, 400)}…` : single;
}

interface SendInput {
  to: string;
  rendered: RenderedEmail;
}

/**
 * Server-only SMTP email service. Every email has its own method; templates
 * live in `email/templates.ts`. When SMTP is not configured the service is
 * never constructed and all email-dependent features stay hidden.
 */
export class EmailService {
  private transporter: Transporter | null = null;
  private from = "";
  private replyTo = "";

  private configured(): boolean {
    return isEmailConfigured();
  }

  private transport(): Transporter {
    if (this.transporter) return this.transporter;
    const env = getEnv();
    this.from = env.MAIL_FROM;
    this.replyTo = env.MAIL_REPLY_TO || SITE_CONFIG.supportEmail;
    const auth = env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined;
    this.transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth,
      connectionTimeout: 8_000,
      greetingTimeout: 8_000,
      socketTimeout: 10_000,
    });
    return this.transporter;
  }

  async verifyConnection(): Promise<{ ok: boolean; error?: string }> {
    if (!this.configured()) return { ok: false, error: "SMTP is not configured" };
    try {
      await this.transport().verify();
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: redactSecrets(error instanceof Error ? error.message : String(error)),
      };
    }
  }

  private async send({ to, rendered }: SendInput): Promise<EmailResult> {
    if (!this.configured()) return { ok: false, error: "SMTP is not configured" };
    try {
      const info = await this.transport().sendMail({
        from: this.from,
        to,
        replyTo: this.replyTo,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        headers: { "Auto-Submitted": "auto-generated" },
      });
      return { ok: true, messageId: info.messageId };
    } catch (error) {
      return {
        ok: false,
        error: redactSecrets(error instanceof Error ? error.message : String(error)),
      };
    }
  }

  sendVerificationOtp(
    to: string,
    opts: { name?: string | null; code: string; locale?: EmailLocale | string | null },
  ): Promise<EmailResult> {
    const locale = normalizeEmailLocale(opts.locale);
    return this.send({
      to,
      rendered: renderVerifyEmailOtp(
        locale,
        { name: opts.name, code: opts.code, expiresMinutes: 10 },
        chrome(),
      ),
    });
  }

  sendWelcome(
    to: string,
    opts: { name?: string | null; locale?: EmailLocale | string | null },
  ): Promise<EmailResult> {
    const locale = normalizeEmailLocale(opts.locale);
    return this.send({ to, rendered: renderWelcome(locale, { name: opts.name }, chrome()) });
  }

  sendPasswordReset(
    to: string,
    opts: { name?: string | null; resetUrl: string; locale?: EmailLocale | string | null },
  ): Promise<EmailResult> {
    const locale = normalizeEmailLocale(opts.locale);
    return this.send({
      to,
      rendered: renderPasswordReset(
        locale,
        { name: opts.name, resetUrl: opts.resetUrl, expiresMinutes: 60 },
        chrome(),
      ),
    });
  }

  sendPasswordChanged(
    to: string,
    opts: { name?: string | null; locale?: EmailLocale | string | null; changedAt?: Date },
  ): Promise<EmailResult> {
    const locale = normalizeEmailLocale(opts.locale);
    const changedAt = (opts.changedAt ?? new Date()).toLocaleString(
      locale === "ar" ? "ar-EG" : "en-US",
      { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" },
    );
    return this.send({
      to,
      rendered: renderPasswordChanged(locale, { name: opts.name, changedAt }, chrome()),
    });
  }

  sendEmailChangeOtp(
    to: string,
    opts: { name?: string | null; code: string; locale?: EmailLocale | string | null },
  ): Promise<EmailResult> {
    const locale = normalizeEmailLocale(opts.locale);
    return this.send({
      to,
      rendered: renderEmailChangeOtp(
        locale,
        { name: opts.name, code: opts.code, expiresMinutes: 10 },
        chrome(),
      ),
    });
  }

  sendEmailChangedNotice(
    oldEmail: string,
    opts: { name?: string | null; newEmail: string; locale?: EmailLocale | string | null },
  ): Promise<EmailResult> {
    const locale = normalizeEmailLocale(opts.locale);
    return this.send({
      to: oldEmail,
      rendered: renderEmailChangedNotice(locale, { name: opts.name, newEmail: opts.newEmail }, chrome()),
    });
  }

  sendAccountDeletionOtp(
    to: string,
    opts: { name?: string | null; code: string; locale?: EmailLocale | string | null },
  ): Promise<EmailResult> {
    const locale = normalizeEmailLocale(opts.locale);
    return this.send({
      to,
      rendered: renderAccountDeletionOtp(
        locale,
        { name: opts.name, code: opts.code, expiresMinutes: 10 },
        chrome(),
      ),
    });
  }

  sendAdminDeleteOtp(
    to: string,
    opts: { code: string; targetEmail: string; locale?: EmailLocale | string | null },
  ): Promise<EmailResult> {
    const locale = normalizeEmailLocale(opts.locale);
    return this.send({
      to,
      rendered: renderAdminDeleteOtp(
        locale,
        { code: opts.code, targetEmail: opts.targetEmail, expiresMinutes: 10 },
        chrome(),
      ),
    });
  }

  sendAccountSuspended(
    to: string,
    opts: { name?: string | null; locale?: EmailLocale | string | null },
  ): Promise<EmailResult> {
    const locale = normalizeEmailLocale(opts.locale);
    return this.send({ to, rendered: renderSuspendedNotice(locale, { name: opts.name }, chrome()) });
  }

  sendAccountUnsuspended(
    to: string,
    opts: { name?: string | null; locale?: EmailLocale | string | null },
  ): Promise<EmailResult> {
    const locale = normalizeEmailLocale(opts.locale);
    return this.send({ to, rendered: renderUnsuspendedNotice(locale, { name: opts.name }, chrome()) });
  }

  sendManualVerification(
    to: string,
    opts: { name?: string | null; locale?: EmailLocale | string | null },
  ): Promise<EmailResult> {
    const locale = normalizeEmailLocale(opts.locale);
    return this.send({
      to,
      rendered: renderManualVerificationNotice(locale, { name: opts.name }, chrome()),
    });
  }

  sendGoogleTakeoverNotice(
    to: string,
    opts: { name?: string | null; locale?: EmailLocale | string | null },
  ): Promise<EmailResult> {
    const locale = normalizeEmailLocale(opts.locale);
    return this.send({
      to,
      rendered: renderGoogleTakeoverNotice(locale, { name: opts.name }, chrome()),
    });
  }

  sendTestEmail(to: string): Promise<EmailResult> {
    return this.send({ to, rendered: renderTestEmail(chrome()) });
  }

  sendGenericNotification(
    to: string,
    opts: {
      title: string;
      message: string;
      name?: string | null;
      locale?: EmailLocale | string | null;
    },
  ): Promise<EmailResult> {
    const locale = normalizeEmailLocale(opts.locale);
    return this.send({
      to,
      rendered: renderGenericNotification(
        locale,
        { title: opts.title, message: opts.message, name: opts.name },
        chrome(),
      ),
    });
  }
}

let singleton: EmailService | null = null;

export function getEmailService(): EmailService {
  if (!singleton) singleton = new EmailService();
  return singleton;
}

/** Best-effort helper: never throws, never logs secrets. */
export async function sendEmailSafe(
  sender: (service: EmailService) => Promise<EmailResult>,
): Promise<EmailResult> {
  if (!isEmailConfigured()) return { ok: false, error: "SMTP is not configured" };
  try {
    return await sender(getEmailService());
  } catch (error) {
    return {
      ok: false,
      error: redactSecrets(error instanceof Error ? error.message : String(error)),
    };
  }
}

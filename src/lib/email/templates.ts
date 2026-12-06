import { getSiteUrl } from "@/lib/seo";

export type EmailLocale = "ar" | "en";

export function normalizeEmailLocale(value: string | null | undefined): EmailLocale {
  return value === "en" ? "en" : "ar";
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const COLORS = {
  navy: "#03276D",
  blue: "#0C4C9E",
  teal: "#01A6AD",
  background: "#F7FAFF",
  card: "#FFFFFF",
  text: "#24324A",
  muted: "#5B6B85",
  border: "#DCE5F2",
};

function logoUrl(locale: EmailLocale): string {
  return `${getSiteUrl()}/brand/logo-${locale}-light@2x.png`;
}

interface LayoutInput {
  locale: EmailLocale;
  title: string;
  heading: string;
  preheader: string;
  blocksHtml: string[];
  action?: { label: string; href: string };
  supportEmail: string;
  facebookUrl: string;
  brandName: string;
}

const COPY = {
  ar: {
    help: "تحتاج مساعدة؟",
    follow: "تابعنا على فيسبوك",
    automated: "هذه رسالة آلية من {brand}. لا تشارك رمز التحقق مع أي شخص.",
    rights: "جميع الحقوق محفوظة.",
  },
  en: {
    help: "Need help?",
    follow: "Follow us on Facebook",
    automated: "This is an automated message from {brand}. Never share your verification code with anyone.",
    rights: "All rights reserved.",
  },
} as const;

function paragraph(text: string, muted = false): string {
  return `<p class="email-text" style="margin:0 0 14px 0;font-size:15px;line-height:1.9;color:${muted ? COLORS.muted : COLORS.text};font-family:${"'IBM Plex Sans Arabic','Segoe UI',Arial,sans-serif"};">${text}</p>`;
}

function codeBlock(code: string, label: string): string {
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${COLORS.border};border-radius:14px;background:#EFF6FF;">
          <tr>
            <td align="center" style="padding:18px 34px;">
              <div style="font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:${COLORS.muted};margin-bottom:8px;">${label}</div>
              <div dir="ltr" style="font-family:'Courier New',monospace;font-size:34px;font-weight:700;letter-spacing:10px;color:${COLORS.navy};">${code}</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>`;
}

function renderLayout(input: LayoutInput): string {
  const dir = input.locale === "ar" ? "rtl" : "ltr";
  const align = input.locale === "ar" ? "right" : "left";
  const copy = COPY[input.locale];
  const actionHtml = input.action
    ? `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;">
    <tr>
      <td bgcolor="${COLORS.teal}" style="border-radius:10px;">
        <a href="${escapeHtml(input.action.href)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 28px;font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:10px;font-family:'IBM Plex Sans Arabic','Segoe UI',Arial,sans-serif;">${escapeHtml(input.action.label)}</a>
      </td>
    </tr>
  </table>
  <p class="email-muted" dir="ltr" style="margin:0 0 14px 0;font-size:12px;line-height:1.7;color:${COLORS.muted};word-break:break-all;text-align:${align};">${escapeHtml(input.action.href)}</p>`
    : "";

  return `<!DOCTYPE html>
<html lang="${input.locale}" dir="${dir}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(input.title)}</title>
<style>
  @media (prefers-color-scheme: dark) {
    .email-shell { background:#050B1C !important; }
    .email-card { background:#0B1730 !important; border-color:#1E2C4E !important; }
    .email-heading { color:#EAF2FF !important; }
    .email-text { color:#C9D6EC !important; }
    .email-muted { color:#8FA3C4 !important; }
    .email-divider { border-color:#1E2C4E !important; }
    .email-code-wrap { background:#0E1D3D !important; border-color:#24365E !important; }
  }
</style>
</head>
<body class="email-shell" style="margin:0;padding:0;background:${COLORS.background};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(input.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-shell" style="background:${COLORS.background};padding:28px 12px;">
  <tr>
    <td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
        <tr>
          <td align="center" style="padding:6px 0 18px 0;">
            <a href="${escapeHtml(getSiteUrl())}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
              <img src="${escapeHtml(logoUrl(input.locale))}" width="168" alt="${escapeHtml(input.brandName)}" style="display:block;border:0;height:auto;max-width:168px;">
            </a>
          </td>
        </tr>
        <tr>
          <td style="height:4px;background:${COLORS.teal};border-radius:4px 4px 0 0;font-size:0;line-height:0;">&nbsp;</td>
        </tr>
        <tr>
          <td class="email-card" style="background:${COLORS.card};border:1px solid ${COLORS.border};border-top:0;border-radius:0 0 16px 16px;padding:30px 28px 18px 28px;text-align:${align};">
            <h1 class="email-heading" style="margin:0 0 16px 0;font-size:21px;line-height:1.5;font-weight:700;color:${COLORS.navy};font-family:'IBM Plex Sans Arabic','Segoe UI',Arial,sans-serif;">${escapeHtml(input.heading)}</h1>
            ${input.blocksHtml.join("\n")}
            ${actionHtml}
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-divider" style="margin-top:22px;border-top:1px solid ${COLORS.border};">
              <tr>
                <td style="padding:16px 0 4px 0;text-align:${align};">
                  <p class="email-muted" style="margin:0 0 8px 0;font-size:12px;line-height:1.8;color:${COLORS.muted};font-family:'IBM Plex Sans Arabic','Segoe UI',Arial,sans-serif;">
                    ${copy.help} <a href="mailto:${escapeHtml(input.supportEmail)}" style="color:${COLORS.blue};text-decoration:none;font-weight:600;">${escapeHtml(input.supportEmail)}</a>
                  </p>
                  <p class="email-muted" style="margin:0;font-size:12px;line-height:1.8;color:${COLORS.muted};font-family:'IBM Plex Sans Arabic','Segoe UI',Arial,sans-serif;">
                    <a href="${escapeHtml(input.facebookUrl)}" target="_blank" rel="noopener noreferrer" style="color:${COLORS.blue};text-decoration:none;font-weight:600;">${copy.follow}</a>
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:16px 8px 4px 8px;">
            <p class="email-muted" style="margin:0;font-size:11px;line-height:1.8;color:${COLORS.muted};font-family:'IBM Plex Sans Arabic','Segoe UI',Arial,sans-serif;">
              ${escapeHtml(input.brandName)} · ${escapeHtml(new URL(getSiteUrl()).host)}
            </p>
            <p class="email-muted" style="margin:4px 0 0 0;font-size:11px;line-height:1.8;color:${COLORS.muted};font-family:'IBM Plex Sans Arabic','Segoe UI',Arial,sans-serif;">
              ${copy.automated.replace("{brand}", escapeHtml(input.brandName))}
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

function textFooter(input: { locale: EmailLocale; supportEmail: string; facebookUrl: string; brandName: string }): string[] {
  const copy = COPY[input.locale];
  return [
    "",
    `${copy.help} ${input.supportEmail}`,
    `${copy.follow}: ${input.facebookUrl}`,
    `${input.brandName} · ${new URL(getSiteUrl()).host}`,
  ];
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface EmailChrome {
  supportEmail: string;
  facebookUrl: string;
  brandName: string;
  appUrl: string;
}

function defaultAction(locale: EmailLocale, chrome: EmailChrome): { label: string; href: string } {
  return {
    label: locale === "ar" ? "فتح سُكريفاي" : "Open Sukrify",
    href: `${chrome.appUrl}/${locale}/dashboard`,
  };
}

export function renderVerifyEmailOtp(
  locale: EmailLocale,
  opts: { name?: string | null; code: string; expiresMinutes: number },
  chrome: EmailChrome,
): RenderedEmail {
  const name = opts.name?.trim();
  const subject =
    locale === "ar"
      ? `رمز تأكيد بريدك: ${opts.code} — ${chrome.brandName}`
      : `Your verification code: ${opts.code} — ${chrome.brandName}`;
  const heading = locale === "ar" ? "تأكيد بريدك الإلكتروني" : "Confirm your email address";
  const intro =
    locale === "ar"
      ? `${name ? `${escapeHtml(name)}، ` : ""}استخدم الرمز التالي لتأكيد بريدك الإلكتروني في ${escapeHtml(chrome.brandName)}.`
      : `${name ? `${escapeHtml(name)}, ` : ""}use this code to confirm your email address for ${escapeHtml(chrome.brandName)}.`;
  const expiry =
    locale === "ar"
      ? `ينتهي الرمز خلال ${opts.expiresMinutes} دقائق. إذا لم تطلب هذا الرمز، تجاهل هذه الرسالة.`
      : `The code expires in ${opts.expiresMinutes} minutes. If you didn't request it, ignore this email.`;
  const html = renderLayout({
    locale,
    title: subject,
    heading,
    preheader: intro,
    blocksHtml: [paragraph(intro), codeBlock(opts.code, locale === "ar" ? "رمز التحقق" : "Verification code"), paragraph(expiry, true)],
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = [
    heading,
    "",
    intro.replace(/<[^>]+>/g, ""),
    "",
    `${locale === "ar" ? "الرمز" : "Code"}: ${opts.code}`,
    "",
    expiry,
    ...textFooter({ locale, ...chrome }),
  ].join("\n");
  return { subject, html, text };
}

export function renderWelcome(
  locale: EmailLocale,
  opts: { name?: string | null },
  chrome: EmailChrome,
): RenderedEmail {
  const name = opts.name?.trim();
  const subject =
    locale === "ar" ? `أهلاً بك في ${chrome.brandName}` : `Welcome to ${chrome.brandName}`;
  const heading = locale === "ar" ? "تم تأكيد بريدك — أهلاً بك" : "Email confirmed — welcome";
  const intro =
    locale === "ar"
      ? `${name ? `${escapeHtml(name)}، ` : ""}تم تأكيد بريدك الإلكتروني بنجاح. يمكنك الآن مزامنة ملفاتك بين أجهزتك ومشاركة التقارير مع طبيبك.`
      : `${name ? `${escapeHtml(name)}, ` : ""}your email address is confirmed. You can now sync your profiles across devices and share reports with your doctor.`;
  const tip =
    locale === "ar"
      ? "نصيحة: أضف قراءاتك اليومية بسرعة من الكاميرا، وراجع كل قيمة قبل الحفظ."
      : "Tip: add daily readings quickly with the camera, and review every value before saving.";
  const html = renderLayout({
    locale,
    title: subject,
    heading,
    preheader: intro,
    blocksHtml: [paragraph(intro), paragraph(tip, true)],
    action: defaultAction(locale, chrome),
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = [heading, "", intro.replace(/<[^>]+>/g, ""), "", tip, ...textFooter({ locale, ...chrome })].join("\n");
  return { subject, html, text };
}

export function renderPasswordReset(
  locale: EmailLocale,
  opts: { name?: string | null; resetUrl: string; expiresMinutes: number },
  chrome: EmailChrome,
): RenderedEmail {
  const subject =
    locale === "ar"
      ? `إعادة تعيين كلمة المرور — ${chrome.brandName}`
      : `Reset your password — ${chrome.brandName}`;
  const heading = locale === "ar" ? "إعادة تعيين كلمة المرور" : "Reset your password";
  const intro =
    locale === "ar"
      ? "وصلنا طلب لإعادة تعيين كلمة مرور حسابك. إذا كان الطلب منك، اضغط الزر أدناه لاختيار كلمة مرور جديدة."
      : "We received a request to reset your account password. If this was you, use the button below to choose a new password.";
  const expiry =
    locale === "ar"
      ? `الرابط صالح لمدة ${opts.expiresMinutes} دقيقة ولمرة واحدة. إذا لم تطلب ذلك، تجاهل هذه الرسالة ولن يتغير شيء.`
      : `The link is valid for ${opts.expiresMinutes} minutes and can be used once. If you didn't request it, ignore this email — nothing will change.`;
  const html = renderLayout({
    locale,
    title: subject,
    heading,
    preheader: intro,
    blocksHtml: [paragraph(intro), paragraph(expiry, true)],
    action: { label: locale === "ar" ? "اختيار كلمة مرور جديدة" : "Choose a new password", href: opts.resetUrl },
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = [
    heading,
    "",
    intro,
    "",
    opts.resetUrl,
    "",
    expiry,
    ...textFooter({ locale, ...chrome }),
  ].join("\n");
  return { subject, html, text };
}

export function renderPasswordChanged(
  locale: EmailLocale,
  opts: { name?: string | null; changedAt: string },
  chrome: EmailChrome,
): RenderedEmail {
  const subject =
    locale === "ar" ? `تم تغيير كلمة المرور — ${chrome.brandName}` : `Your password was changed — ${chrome.brandName}`;
  const heading = locale === "ar" ? "تم تغيير كلمة المرور" : "Your password was changed";
  const intro =
    locale === "ar"
      ? `تم تغيير كلمة مرور حسابك (${escapeHtml(opts.changedAt)}) وتم تسجيل الخروج من كل الأجهزة الأخرى.`
      : `Your account password was changed (${escapeHtml(opts.changedAt)}) and all other devices were signed out.`;
  const warn =
    locale === "ar"
      ? `إذا لم تقم بهذا التغيير، تواصل معنا فوراً على ${escapeHtml(chrome.supportEmail)}.`
      : `If you didn't make this change, contact us immediately at ${escapeHtml(chrome.supportEmail)}.`;
  const html = renderLayout({
    locale,
    title: subject,
    heading,
    preheader: intro,
    blocksHtml: [paragraph(intro), paragraph(warn, true)],
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = [heading, "", intro.replace(/<[^>]+>/g, ""), "", warn.replace(/<[^>]+>/g, ""), ...textFooter({ locale, ...chrome })].join("\n");
  return { subject, html, text };
}

export function renderEmailChangeOtp(
  locale: EmailLocale,
  opts: { name?: string | null; code: string; expiresMinutes: number },
  chrome: EmailChrome,
): RenderedEmail {
  const subject =
    locale === "ar"
      ? `رمز تأكيد البريد الجديد: ${opts.code} — ${chrome.brandName}`
      : `Code to confirm your new email: ${opts.code} — ${chrome.brandName}`;
  const heading = locale === "ar" ? "تأكيد البريد الإلكتروني الجديد" : "Confirm your new email address";
  const intro =
    locale === "ar"
      ? "استخدم الرمز التالي لتأكيد هذا البريد كعنوان جديد لحسابك. لن يتغير البريد إلا بعد إدخال الرمز."
      : "Use this code to confirm this address as the new email for your account. Nothing changes until you enter the code.";
  const expiry =
    locale === "ar"
      ? `ينتهي الرمز خلال ${opts.expiresMinutes} دقائق. إذا لم تطلب هذا التغيير، تجاهل هذه الرسالة.`
      : `The code expires in ${opts.expiresMinutes} minutes. If you didn't request this change, ignore this email.`;
  const html = renderLayout({
    locale,
    title: subject,
    heading,
    preheader: intro,
    blocksHtml: [paragraph(intro), codeBlock(opts.code, locale === "ar" ? "رمز التأكيد" : "Confirmation code"), paragraph(expiry, true)],
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = [heading, "", intro, "", `${locale === "ar" ? "الرمز" : "Code"}: ${opts.code}`, "", expiry, ...textFooter({ locale, ...chrome })].join("\n");
  return { subject, html, text };
}

export function renderEmailChangedNotice(
  locale: EmailLocale,
  opts: { name?: string | null; newEmail: string },
  chrome: EmailChrome,
): RenderedEmail {
  const subject =
    locale === "ar" ? `تم تغيير بريد حسابك — ${chrome.brandName}` : `Your account email was changed — ${chrome.brandName}`;
  const heading = locale === "ar" ? "تم تغيير البريد الإلكتروني" : "Your account email was changed";
  const intro =
    locale === "ar"
      ? `تم تغيير البريد الإلكتروني لحسابك إلى ${escapeHtml(opts.newEmail)}، وتم تسجيل الخروج من الأجهزة الأخرى.`
      : `The email address on your account was changed to ${escapeHtml(opts.newEmail)}, and other devices were signed out.`;
  const warn =
    locale === "ar"
      ? `إذا لم تقم بهذا التغيير، تواصل معنا فوراً على ${escapeHtml(chrome.supportEmail)}.`
      : `If you didn't make this change, contact us immediately at ${escapeHtml(chrome.supportEmail)}.`;
  const html = renderLayout({
    locale,
    title: subject,
    heading,
    preheader: intro,
    blocksHtml: [paragraph(intro), paragraph(warn, true)],
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = [heading, "", intro.replace(/<[^>]+>/g, ""), "", warn.replace(/<[^>]+>/g, ""), ...textFooter({ locale, ...chrome })].join("\n");
  return { subject, html, text };
}

export function renderAccountDeletionOtp(
  locale: EmailLocale,
  opts: { name?: string | null; code: string; expiresMinutes: number },
  chrome: EmailChrome,
): RenderedEmail {
  const subject =
    locale === "ar"
      ? `رمز تأكيد حذف الحساب: ${opts.code} — ${chrome.brandName}`
      : `Account deletion code: ${opts.code} — ${chrome.brandName}`;
  const heading = locale === "ar" ? "تأكيد حذف الحساب" : "Confirm account deletion";
  const intro =
    locale === "ar"
      ? "طلبت حذف حسابك. لإتمام الحذف، أدخل الرمز التالي. سيُحذف الحساب مع كل الملفات والقراءات والجرعات نهائياً."
      : "You asked to delete your account. Enter the code below to finish. The account, profiles, readings, and doses will be permanently removed.";
  const expiry =
    locale === "ar"
      ? `ينتهي الرمز خلال ${opts.expiresMinutes} دقائق. إذا لم تطلب الحذف، تجاهل هذه الرسالة ولا تشارك الرمز.`
      : `The code expires in ${opts.expiresMinutes} minutes. If you didn't request deletion, ignore this email and do not share the code.`;
  const html = renderLayout({
    locale,
    title: subject,
    heading,
    preheader: intro,
    blocksHtml: [paragraph(intro), codeBlock(opts.code, locale === "ar" ? "رمز الحذف" : "Deletion code"), paragraph(expiry, true)],
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = [heading, "", intro, "", `${locale === "ar" ? "الرمز" : "Code"}: ${opts.code}`, "", expiry, ...textFooter({ locale, ...chrome })].join("\n");
  return { subject, html, text };
}

export function renderAdminDeleteOtp(
  locale: EmailLocale,
  opts: { code: string; targetEmail: string; expiresMinutes: number },
  chrome: EmailChrome,
): RenderedEmail {
  const subject =
    locale === "ar"
      ? `رمز تأكيد حذف حساب: ${opts.code} — ${chrome.brandName}`
      : `Account deletion code: ${opts.code} — ${chrome.brandName}`;
  const heading =
    locale === "ar" ? "تأكيد حذف حساب مستخدم" : "Confirm deleting a user account";
  const intro =
    locale === "ar"
      ? `طلبت حذف حساب ${escapeHtml(opts.targetEmail)} من لوحة الإدارة. أدخل الرمز التالي لتأكيد الحذف النهائي.`
      : `You requested deleting ${escapeHtml(opts.targetEmail)} from the admin dashboard. Enter the code below to confirm the permanent deletion.`;
  const expiry =
    locale === "ar"
      ? `ينتهي الرمز خلال ${opts.expiresMinutes} دقائق. لا تشاركه مع أي شخص.`
      : `The code expires in ${opts.expiresMinutes} minutes. Do not share it with anyone.`;
  const html = renderLayout({
    locale,
    title: subject,
    heading,
    preheader: intro,
    blocksHtml: [
      paragraph(intro),
      codeBlock(opts.code, locale === "ar" ? "رمز الحذف" : "Deletion code"),
      paragraph(expiry, true),
    ],
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = [heading, "", intro, "", `${locale === "ar" ? "الرمز" : "Code"}: ${opts.code}`, "", expiry, ...textFooter({ locale, ...chrome })].join("\n");
  return { subject, html, text };
}

export function renderSuspendedNotice(
  locale: EmailLocale,
  opts: { name?: string | null },
  chrome: EmailChrome,
): RenderedEmail {
  const subject =
    locale === "ar" ? `تم تعليق حسابك — ${chrome.brandName}` : `Your account was suspended — ${chrome.brandName}`;
  const heading = locale === "ar" ? "تم تعليق حسابك" : "Your account was suspended";
  const intro =
    locale === "ar"
      ? `تم تعليق حسابك مؤقتاً، وتم تسجيل الخروج من كل الأجهزة، وإخفاء الملفات العامة.`
      : `Your account has been suspended. All sessions were signed out and public profiles are hidden.`;
  const contact =
    locale === "ar"
      ? `للاستفسار أو الاعتراض، تواصل مع الدعم على ${escapeHtml(chrome.supportEmail)}.`
      : `To ask about this or appeal, contact support at ${escapeHtml(chrome.supportEmail)}.`;
  const html = renderLayout({
    locale,
    title: subject,
    heading,
    preheader: intro,
    blocksHtml: [paragraph(intro), paragraph(contact, true)],
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = [heading, "", intro, "", contact.replace(/<[^>]+>/g, ""), ...textFooter({ locale, ...chrome })].join("\n");
  return { subject, html, text };
}

export function renderUnsuspendedNotice(
  locale: EmailLocale,
  opts: { name?: string | null },
  chrome: EmailChrome,
): RenderedEmail {
  const subject =
    locale === "ar" ? `تمت إعادة تفعيل حسابك — ${chrome.brandName}` : `Your account is active again — ${chrome.brandName}`;
  const heading = locale === "ar" ? "تمت إعادة تفعيل حسابك" : "Your account is active again";
  const intro =
    locale === "ar"
      ? "أُزيل التعليق عن حسابك، ويمكنك تسجيل الدخول من جديد. الملفات العامة التي كانت ظاهرة قبل التعليق عادت كما كانت."
      : "The suspension on your account was lifted and you can sign in again. Public profiles that were visible before the suspension are restored.";
  const html = renderLayout({
    locale,
    title: subject,
    heading,
    preheader: intro,
    blocksHtml: [paragraph(intro)],
    action: defaultAction(locale, chrome),
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = [heading, "", intro, ...textFooter({ locale, ...chrome })].join("\n");
  return { subject, html, text };
}

export function renderManualVerificationNotice(
  locale: EmailLocale,
  opts: { name?: string | null },
  chrome: EmailChrome,
): RenderedEmail {
  const subject =
    locale === "ar" ? `تم تأكيد بريدك من الدعم — ${chrome.brandName}` : `Your email was verified by support — ${chrome.brandName}`;
  const heading = locale === "ar" ? "تم تأكيد بريدك الإلكتروني" : "Your email address is verified";
  const intro =
    locale === "ar"
      ? "قام فريق الدعم بتأكيد بريدك الإلكتروني يدوياً. لا تحتاج إلى أي خطوة إضافية."
      : "Our support team verified your email address manually. No further action is needed.";
  const html = renderLayout({
    locale,
    title: subject,
    heading,
    preheader: intro,
    blocksHtml: [paragraph(intro)],
    action: defaultAction(locale, chrome),
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = [heading, "", intro, ...textFooter({ locale, ...chrome })].join("\n");
  return { subject, html, text };
}

export function renderGoogleTakeoverNotice(
  locale: EmailLocale,
  opts: { name?: string | null },
  chrome: EmailChrome,
): RenderedEmail {
  const subject =
    locale === "ar"
      ? `تأكيد ملكية البريد عبر Google — ${chrome.brandName}`
      : `Email ownership verified with Google — ${chrome.brandName}`;
  const heading = locale === "ar" ? "تم تأكيد ملكية البريد عبر Google" : "Email ownership verified with Google";
  const intro =
    locale === "ar"
      ? "سُجّل الدخول إلى حسابك باستخدام Google بنفس بريدك، وهو ما يثبت ملكية البريد. أُوقفت كلمة المرور القديمة وسُجّل الخروج من كل الجلسات، وأصبح بإمكانك استخدام Google للدخول."
      : "Your account was signed in with Google using the same email, which proves ownership of this address. The old password was disabled and all sessions were signed out; you can now use Google to sign in.";
  const warn =
    locale === "ar"
      ? `إذا لم تقم بهذا، تواصل فوراً مع الدعم على ${escapeHtml(chrome.supportEmail)}.`
      : `If this wasn't you, contact support immediately at ${escapeHtml(chrome.supportEmail)}.`;
  const html = renderLayout({
    locale,
    title: subject,
    heading,
    preheader: intro,
    blocksHtml: [paragraph(intro), paragraph(warn, true)],
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = [heading, "", intro, "", warn.replace(/<[^>]+>/g, ""), ...textFooter({ locale, ...chrome })].join("\n");
  return { subject, html, text };
}

export function renderGenericNotification(
  locale: EmailLocale,
  opts: { title: string; message: string; name?: string | null },
  chrome: EmailChrome,
): RenderedEmail {
  const subject = `${opts.title} — ${chrome.brandName}`;
  const html = renderLayout({
    locale,
    title: subject,
    heading: opts.title,
    preheader: opts.message,
    blocksHtml: [paragraph(escapeHtml(opts.message))],
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = [opts.title, "", opts.message, ...textFooter({ locale, ...chrome })].join("\n");
  return { subject, html, text };
}

export function renderTestEmail(chrome: EmailChrome): RenderedEmail {
  const subject = `SMTP test / اختبار البريد — ${chrome.brandName}`;
  const arIntro = "هذه رسالة اختبار من سُكريفاي. إذا وصلتك، فإعدادات البريد تعمل بنجاح.";
  const enIntro = "This is a test email from Sukrify. If you received it, your email settings are working.";
  const html = renderLayout({
    locale: "en",
    title: subject,
    heading: "SMTP test / اختبار البريد",
    preheader: enIntro,
    blocksHtml: [
      paragraph(enIntro),
      `<div dir="rtl" style="margin-top:18px;">${paragraph(escapeHtml(arIntro))}</div>`,
    ],
    supportEmail: chrome.supportEmail,
    facebookUrl: chrome.facebookUrl,
    brandName: chrome.brandName,
  });
  const text = ["SMTP test / اختبار البريد", "", enIntro, "", arIntro, ...textFooter({ locale: "en", ...chrome })].join("\n");
  return { subject, html, text };
}

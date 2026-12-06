import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { isEmailConfigured } from "@/lib/email/service";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { buildPageMetadata } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as AppLocale;
  return buildPageMetadata({ page: "login", locale, index: false });
}

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isEmailConfigured()) notFound();
  const query = await searchParams;
  const tokenValue = Array.isArray(query.token) ? query.token[0] : query.token;
  if (!tokenValue) notFound();
  return <ResetPasswordForm token={tokenValue} />;
}

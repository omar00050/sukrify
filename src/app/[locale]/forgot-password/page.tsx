import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { isEmailConfigured } from "@/lib/email/service";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { buildPageMetadata } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as AppLocale;
  return buildPageMetadata({ page: "login", locale, index: false });
}

export default async function ForgotPasswordPage() {
  if (!isEmailConfigured()) notFound();
  return <ForgotPasswordForm />;
}

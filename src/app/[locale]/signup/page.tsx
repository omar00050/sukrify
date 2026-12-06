import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { auth } from "@/lib/auth";
import { AuthForm } from "@/components/auth/auth-form";
import { buildPageMetadata } from "@/lib/seo";
import { isEmailConfigured, emailSupportAddress } from "@/lib/email/service";
import { isGoogleConfigured } from "@/lib/google-oauth";
import type { AppLocale } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as AppLocale;
  return buildPageMetadata({ page: "signup", locale, index: false });
}

export default async function SignupPage() {
  const session = await auth();
  const locale = (await getLocale()) as AppLocale;
  if (session?.user?.id) redirect(`/${locale}/dashboard`);
  return (
    <AuthForm
      mode="signup"
      googleEnabled={isGoogleConfigured()}
      emailEnabled={isEmailConfigured()}
      supportEmail={emailSupportAddress()}
    />
  );
}

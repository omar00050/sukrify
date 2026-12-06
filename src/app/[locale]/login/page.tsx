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
  return buildPageMetadata({ page: "login", locale, index: false });
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  const locale = (await getLocale()) as AppLocale;
  if (session?.user?.id) redirect(`/${locale}/dashboard`);
  const query = await searchParams;
  const errorValue = Array.isArray(query.error) ? query.error[0] : query.error;
  return (
    <AuthForm
      mode="signin"
      googleEnabled={isGoogleConfigured()}
      emailEnabled={isEmailConfigured()}
      supportEmail={emailSupportAddress()}
      initialError={errorValue === "suspended" ? "suspended" : null}
    />
  );
}

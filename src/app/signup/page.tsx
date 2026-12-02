import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { auth } from "@/lib/auth";
import { AuthForm } from "@/components/auth/auth-form";
import { buildPageMetadata } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as AppLocale;
  return buildPageMetadata({ page: "signup", locale });
}

export default async function SignupPage() {
  const session = await auth();
  if (session?.user?.id) redirect("/dashboard");
  return <AuthForm mode="signup" />;
}

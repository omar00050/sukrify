import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { auth } from "@/lib/auth";
import { AuthForm } from "@/components/auth/auth-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Auth");
  return { title: t("signUpTitle"), robots: { index: false, follow: false } };
}

export default async function SignupPage() {
  const session = await auth();
  if (session?.user?.id) redirect("/dashboard");
  return <AuthForm mode="signup" />;
}

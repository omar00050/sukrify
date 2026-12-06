import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AccountSettingsPanel } from "@/components/account/account-settings-panel";
import { isEmailConfigured } from "@/lib/email/service";
import { isGoogleConfigured } from "@/lib/google-oauth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Account settings | Sukrify" },
  robots: { index: false, follow: false, nocache: true, noarchive: true },
};

export default async function AccountSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    const locale = await getLocale();
    redirect(`/${locale}/login`);
  }
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { email: true, name: true, hasPassword: true, googleId: true },
  });
  const query = await searchParams;
  const googleValue = Array.isArray(query.google) ? query.google[0] : query.google;

  return (
    <AccountSettingsPanel
      email={user?.email ?? session.user.email ?? ""}
      name={user?.name ?? session.user.name ?? null}
      emailEnabled={isEmailConfigured()}
      googleEnabled={isGoogleConfigured()}
      hasGoogle={Boolean(user?.googleId)}
      hasPassword={user?.hasPassword ?? true}
      googleNotice={
        googleValue === "email_mismatch" || googleValue === "already_linked"
          ? googleValue
          : null
      }
    />
  );
}

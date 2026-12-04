import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { auth } from "@/lib/auth";
import { AccountSettingsPanel } from "@/components/account/account-settings-panel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Account settings | Sukrify" },
  robots: { index: false, follow: false, nocache: true, noarchive: true },
};

export default async function AccountSettingsPage() {
  const session = await auth();
  if (!session?.user?.id) {
    const locale = await getLocale();
    redirect(`/${locale}/login`);
  }
  return (
    <AccountSettingsPanel
      email={session.user.email ?? ""}
      name={session.user.name ?? null}
    />
  );
}

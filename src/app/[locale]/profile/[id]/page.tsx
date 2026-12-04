import type { Metadata } from "next";
import { ProfilePage } from "@/components/profile/profile-page";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: { absolute: "Sukrify — Health profile" },
    description: "A private health profile shared through Sukrify.",
    robots: { index: false, follow: false, nocache: true, noarchive: true },
  };
}

export default async function SharedProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const view = Array.isArray(query.view) ? query.view[0] : query.view;
  const pending = Array.isArray(query.pending) ? query.pending[0] : query.pending;
  const contributed = Array.isArray(query.contributed)
    ? query.contributed[0]
    : query.contributed;
  return (
    <ProfilePage
      patientId={id}
      sharedPreview={view === "shared"}
      initialPending={pending === "1"}
      contributionWelcome={contributed === "1"}
    />
  );
}

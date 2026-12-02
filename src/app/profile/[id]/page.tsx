import type { Metadata } from "next";
import { ProfilePage } from "@/components/profile/profile-page";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Sokra",
    description: "A glowing glucose profile shared with Sokra.",
    robots: { index: false, follow: false, nocache: true },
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
  return <ProfilePage patientId={id} sharedPreview={view === "shared"} />;
}

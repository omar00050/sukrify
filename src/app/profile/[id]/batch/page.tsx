import type { Metadata } from "next";
import { BatchPage } from "@/components/batch/batch-page";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Batch entry",
    robots: { index: false, follow: false, nocache: true },
  };
}

export default async function ProfileBatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const rawMode = Array.isArray(query.mode) ? query.mode[0] : query.mode;
  const initialMode =
    rawMode === "upload" || rawMode === "manual" || rawMode === "camera"
      ? rawMode
      : "camera";
  return <BatchPage patientId={id} initialMode={initialMode} />;
}

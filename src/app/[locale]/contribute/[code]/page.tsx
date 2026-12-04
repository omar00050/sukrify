import type { Metadata } from "next";
import { ContributeFlow } from "@/components/contribute/contribute-flow";

export const metadata: Metadata = {
  title: { absolute: "Contribute readings | Sukrify" },
  robots: { index: false, follow: false, nocache: true, noarchive: true },
};

export default async function ContributeCodePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <ContributeFlow initialCode={code} />;
}

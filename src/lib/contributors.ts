import { prisma } from "@/lib/db";
import { generateContributionCode } from "@/lib/contribution-code";

export async function ensureContributionCode(patientId: string): Promise<string> {
  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    select: { contributionCode: true },
  });
  if (!patient) throw new Error("patient_not_found");
  if (patient.contributionCode) return patient.contributionCode;

  const code = await generateUniqueContributionCode();
  await prisma.patient.update({ where: { id: patientId }, data: { contributionCode: code } });
  return code;
}

export async function generateUniqueContributionCode(): Promise<string> {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const code = generateContributionCode();
    const existing = await prisma.patient.findUnique({
      where: { contributionCode: code },
      select: { id: true },
    });
    if (!existing) return code;
  }
  throw new Error("contribution_code_generation_failed");
}

export function contributorDisplayName(user: {
  name?: string | null;
  email?: string | null;
}): string {
  const name = user.name?.trim();
  if (name) return name;
  const email = user.email?.trim();
  return email ? email.split("@")[0]! : "Sukrify user";
}

export function publicContributorName(user: { name?: string | null }): string | null {
  return user.name?.trim() || null;
}

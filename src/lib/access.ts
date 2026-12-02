export interface ContributorRecord {
  userId: string;
  removedAt: Date | string | null;
}

export interface ReadingAuthShape {
  addedById: string | null;
  externalStatus: string | null;
}

export function isActiveContributor(
  contributor: ContributorRecord | null | undefined,
): contributor is ContributorRecord {
  return Boolean(contributor) && !contributor!.removedAt;
}

export function resolvePatientRole(
  userId: string,
  patient: { ownerId: string },
  contributor: ContributorRecord | null | undefined,
): "owner" | "contributor" | null {
  if (patient.ownerId === userId) return "owner";
  if (isActiveContributor(contributor) && contributor.userId === userId) return "contributor";
  return null;
}

export function canAddReading(
  role: "owner" | "contributor" | null,
  contributionsEnabled: boolean,
): boolean {
  if (role === "owner") return true;
  return role === "contributor" && contributionsEnabled;
}

export function canEditReading(
  role: "owner" | "contributor" | null,
  userId: string,
  reading: ReadingAuthShape,
): boolean {
  if (role === "owner") return true;
  return (
    role === "contributor" &&
    reading.externalStatus === "pending" &&
    reading.addedById === userId
  );
}

export function canApproveReadings(role: "owner" | "contributor" | null): boolean {
  return role === "owner";
}

export function isPubliclyVisibleReading(reading: ReadingAuthShape): boolean {
  return reading.externalStatus !== "rejected";
}

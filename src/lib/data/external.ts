import type {
  ActivityActor,
  ActivityLogDTO,
  ContributorSummary,
  InsulinKind,
  InsulinTypeDTO,
  ReadingDTO,
} from "@/types/domain";
import { DataError } from "@/lib/data/errors";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        "content-type": "application/json",
        ...init?.headers,
      },
      cache: "no-store",
    });
  } catch {
    throw new DataError("network_error");
  }
  if (!response.ok) {
    let code = "internal_error";
    try {
      const data = (await response.json()) as { error?: string };
      code = data.error ?? code;
    } catch {
      // Use the generic code.
    }
    throw new DataError(code, response.status);
  }
  return (await response.json()) as T;
}

export interface ProposedInsulinType {
  id: string;
  name: string;
  kind: InsulinKind;
}

export async function redeemContributionCode(
  code: string,
  name?: string,
): Promise<{ patientId: string }> {
  return apiFetch<{ patientId: string }>("/api/contribute", {
    method: "POST",
    body: JSON.stringify({ code, name }),
  });
}

export async function fetchContributors(patientId: string): Promise<ContributorSummary[]> {
  const data = await apiFetch<{ contributors: ContributorSummary[] }>(
    `/api/patients/${encodeURIComponent(patientId)}/contributors`,
  );
  return data.contributors;
}

export async function removeContributor(
  patientId: string,
  contributorId: string,
): Promise<void> {
  await apiFetch(
    `/api/patients/${encodeURIComponent(patientId)}/contributors/${encodeURIComponent(contributorId)}`,
    { method: "DELETE" },
  );
}

export async function regenerateContributionCode(patientId: string): Promise<string> {
  const data = await apiFetch<{ contributionCode: string }>(
    `/api/patients/${encodeURIComponent(patientId)}/contribution-code`,
    { method: "POST" },
  );
  return data.contributionCode;
}

export async function approveReading(
  patientId: string,
  readingId: string,
): Promise<{ reading: ReadingDTO; proposedInsulinTypes: ProposedInsulinType[] }> {
  return apiFetch(
    `/api/patients/${encodeURIComponent(patientId)}/readings/${encodeURIComponent(readingId)}/approve`,
    { method: "POST" },
  );
}

export async function rejectReading(
  patientId: string,
  readingId: string,
  mode: "keep" | "delete",
): Promise<{ ok: boolean; deleted: boolean }> {
  return apiFetch(
    `/api/patients/${encodeURIComponent(patientId)}/readings/${encodeURIComponent(readingId)}/reject`,
    { method: "POST", body: JSON.stringify({ mode }) },
  );
}

export async function approveAllPending(patientId: string): Promise<number> {
  const data = await apiFetch<{ approved: number }>(
    `/api/patients/${encodeURIComponent(patientId)}/readings/approve-all`,
    { method: "POST" },
  );
  return data.approved;
}

export async function proposeInsulinType(
  patientId: string,
  input: { name: string; kind: InsulinKind },
): Promise<InsulinTypeDTO> {
  const data = await apiFetch<{ insulinType: InsulinTypeDTO }>(
    `/api/patients/${encodeURIComponent(patientId)}/insulin-types/propose`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return data.insulinType;
}

export async function acceptProposedInsulinType(
  patientId: string,
  typeId: string,
): Promise<InsulinTypeDTO> {
  const data = await apiFetch<{ insulinType: InsulinTypeDTO }>(
    `/api/patients/${encodeURIComponent(patientId)}/insulin-types/${encodeURIComponent(typeId)}/accept`,
    { method: "POST" },
  );
  return data.insulinType;
}

export async function fetchActivity(
  patientId: string,
): Promise<{ logs: ActivityLogDTO[]; actors: ActivityActor[] }> {
  return apiFetch(`/api/patients/${encodeURIComponent(patientId)}/activity`);
}

export interface NotificationPreferences {
  notifyContributorActivity: boolean;
  notifyReadingDecisions: boolean;
}

export async function fetchNotificationPreferences(): Promise<NotificationPreferences> {
  const data = await apiFetch<{ preferences: NotificationPreferences }>(
    "/api/notifications/preferences",
  );
  return data.preferences;
}

export async function updateNotificationPreferences(
  patch: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  const data = await apiFetch<{ preferences: NotificationPreferences }>(
    "/api/notifications/preferences",
    { method: "PATCH", body: JSON.stringify(patch) },
  );
  return data.preferences;
}

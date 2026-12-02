import type { PublicPatient } from "@/types/domain";
import { DataError } from "@/lib/data/errors";

export async function fetchPublicPatient(id: string): Promise<PublicPatient> {
  let response: Response;
  try {
    response = await fetch(`/api/public/patients/${encodeURIComponent(id)}`, {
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
      // Fall back to the HTTP status-specific generic code.
    }
    throw new DataError(code, response.status);
  }
  const data = (await response.json()) as { patient: PublicPatient };
  return data.patient;
}

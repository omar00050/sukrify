import { nanoid } from "nanoid";
import type {
  InsulinDoseDTO,
  InsulinTypeDTO,
  InsulinTypeInput,
  InsulinTypeUpdateInput,
  LocalPatientRecord,
  OwnerPatient,
  PatientInput,
  PatientSummary,
  ReadingDTO,
  ReadingInput,
} from "@/types/domain";
import { normalizeReadingValue, sortReadingsDescending } from "@/lib/glucose";
import { getClientId } from "@/lib/data/client-id";
import { DEFAULT_TIMEZONE } from "@/lib/timezone";
import {
  getLocalSnapshot,
  setLocalSnapshot,
} from "@/lib/data/local-store";
import { recordAnonymousLocalProfileCreated } from "@/lib/anonymous-profile-events";
import { DataError } from "@/lib/data/errors";

export interface DataRepository {
  mode: "local" | "remote";
  listPatients(): Promise<PatientSummary[]>;
  listContributedPatients(): Promise<PatientSummary[]>;
  getPatient(id: string): Promise<OwnerPatient>;
  getPatientProfile(
    id: string,
  ): Promise<{ patient: OwnerPatient; role: "owner" | "contributor" }>;
  createPatient(input: PatientInput): Promise<PatientSummary>;
  updatePatient(id: string, input: Partial<PatientInput>): Promise<PatientSummary>;
  deletePatient(id: string): Promise<void>;
  addInsulinType(patientId: string, input: InsulinTypeInput): Promise<InsulinTypeDTO>;
  updateInsulinType(
    patientId: string,
    typeId: string,
    input: InsulinTypeUpdateInput,
  ): Promise<InsulinTypeDTO>;
  deleteInsulinType(patientId: string, typeId: string): Promise<void>;
  createReadings(patientId: string, inputs: ReadingInput[]): Promise<ReadingDTO[]>;
  updateReading(patientId: string, readingId: string, input: ReadingInput): Promise<ReadingDTO>;
  deleteReading(patientId: string, readingId: string): Promise<void>;
}

function summaryFromLocal(patient: LocalPatientRecord): PatientSummary {
  const { readings: _readings, ...summary } = patient;
  return summary;
}

class LocalRepository implements DataRepository {
  mode = "local" as const;

  async listPatients(): Promise<PatientSummary[]> {
    return getLocalSnapshot().patients.map(summaryFromLocal);
  }

  async listContributedPatients(): Promise<PatientSummary[]> {
    return [];
  }

  async getPatient(id: string): Promise<OwnerPatient> {
    const patient = getLocalSnapshot().patients.find((item) => item.id === id);
    if (!patient) throw new DataError("not_found", 404);
    return {
      ...summaryFromLocal(patient),
      readings: sortReadingsDescending(patient.readings),
    };
  }

  async getPatientProfile(
    id: string,
  ): Promise<{ patient: OwnerPatient; role: "owner" | "contributor" }> {
    return { patient: await this.getPatient(id), role: "owner" };
  }

  async createPatient(input: PatientInput): Promise<PatientSummary> {
    const now = new Date().toISOString();
    const patient: LocalPatientRecord = {
      id: `lp_${nanoid(18)}`,
      fullName: input.fullName.trim(),
      displayName: input.displayName.trim(),
      birthYear: input.birthYear ?? null,
      diabetesType: input.diabetesType ?? null,
      preferredUnit: input.preferredUnit ?? "mg/dL",
      timezone: input.timezone ?? DEFAULT_TIMEZONE,
      dateFormat: input.dateFormat ?? "MD",
      isPublic: false,
      contributionsEnabled: false,
      contributionCode: null,
      insulinTypes: [],
      readings: [],
      createdAt: now,
      updatedAt: now,
    };
    const snapshot = getLocalSnapshot();
    snapshot.patients.push(patient);
    setLocalSnapshot(snapshot);
    recordAnonymousLocalProfileCreated();
    return summaryFromLocal(patient);
  }

  async updatePatient(id: string, input: Partial<PatientInput>): Promise<PatientSummary> {
    const snapshot = getLocalSnapshot();
    const patient = snapshot.patients.find((item) => item.id === id);
    if (!patient) throw new DataError("not_found", 404);
    if (input.fullName !== undefined) patient.fullName = input.fullName.trim();
    if (input.displayName !== undefined) patient.displayName = input.displayName.trim();
    if (input.birthYear !== undefined) patient.birthYear = input.birthYear;
    if (input.diabetesType !== undefined) patient.diabetesType = input.diabetesType;
    if (input.preferredUnit !== undefined) patient.preferredUnit = input.preferredUnit;
    if (input.timezone !== undefined) patient.timezone = input.timezone;
    if (input.dateFormat !== undefined) patient.dateFormat = input.dateFormat;
    patient.isPublic = false;
    patient.updatedAt = new Date().toISOString();
    setLocalSnapshot(snapshot);
    return summaryFromLocal(patient);
  }

  async deletePatient(id: string): Promise<void> {
    const snapshot = getLocalSnapshot();
    const index = snapshot.patients.findIndex((item) => item.id === id);
    if (index < 0) throw new DataError("not_found", 404);
    snapshot.patients.splice(index, 1);
    setLocalSnapshot(snapshot);
  }

  async addInsulinType(patientId: string, input: InsulinTypeInput): Promise<InsulinTypeDTO> {
    const snapshot = getLocalSnapshot();
    const patient = snapshot.patients.find((item) => item.id === patientId);
    if (!patient) throw new DataError("not_found", 404);
    if (
      patient.insulinTypes.some(
        (type) => type.name.toLowerCase() === input.name.trim().toLowerCase(),
      )
    ) {
      throw new DataError("conflict", 409);
    }
    if (patient.insulinTypes.filter((item) => !item.archived).length >= 25) {
      throw new DataError("too_many_insulin_types", 400);
    }
    const type: InsulinTypeDTO = {
      id: `li_${nanoid(18)}`,
      patientId,
      name: input.name.trim(),
      kind: input.kind,
      archived: false,
      proposed: false,
      createdAt: new Date().toISOString(),
    };
    patient.insulinTypes.push(type);
    patient.updatedAt = new Date().toISOString();
    setLocalSnapshot(snapshot);
    return type;
  }

  async updateInsulinType(
    patientId: string,
    typeId: string,
    input: InsulinTypeUpdateInput,
  ): Promise<InsulinTypeDTO> {
    const snapshot = getLocalSnapshot();
    const patient = snapshot.patients.find((item) => item.id === patientId);
    if (!patient) throw new DataError("not_found", 404);
    const type = patient.insulinTypes.find((item) => item.id === typeId);
    if (!type) throw new DataError("not_found", 404);
    const nextName = input.name?.trim() ?? type.name;
    if (
      patient.insulinTypes.some(
        (item) =>
          item.id !== typeId && item.name.toLowerCase() === nextName.toLowerCase(),
      )
    ) {
      throw new DataError("conflict", 409);
    }
    type.name = nextName;
    if (input.kind) type.kind = input.kind;
    if (input.archived !== undefined) type.archived = input.archived;
    for (const reading of patient.readings) {
      for (const dose of reading.insulinDoses) {
        if (dose.insulinTypeId === typeId) {
          dose.insulinType = { id: type.id, name: type.name, kind: type.kind };
        }
      }
    }
    patient.updatedAt = new Date().toISOString();
    setLocalSnapshot(snapshot);
    return type;
  }

  async deleteInsulinType(patientId: string, typeId: string): Promise<void> {
    const snapshot = getLocalSnapshot();
    const patient = snapshot.patients.find((item) => item.id === patientId);
    if (!patient) throw new DataError("not_found", 404);
    const type = patient.insulinTypes.find((item) => item.id === typeId);
    if (!type) throw new DataError("not_found", 404);
    type.archived = true;
    patient.updatedAt = new Date().toISOString();
    setLocalSnapshot(snapshot);
  }

  async createReadings(patientId: string, inputs: ReadingInput[]): Promise<ReadingDTO[]> {
    const snapshot = getLocalSnapshot();
    const patient = snapshot.patients.find((item) => item.id === patientId);
    if (!patient) throw new DataError("not_found", 404);
    const now = new Date().toISOString();
    const created: ReadingDTO[] = [];
    for (const input of inputs) {
      const doses = this.buildDoses(patient, input, new Set());
      const reading: ReadingDTO = {
        id: `lr_${nanoid(18)}`,
        patientId,
        value: normalizeReadingValue(input.value, input.special),
        special: input.special ?? null,
        measuredAt: new Date(input.measuredAt).toISOString(),
        context: input.context ?? null,
        note: input.note?.trim() || null,
        source: input.source ?? "manual",
        externalStatus: null,
        addedById: null,
        addedByName: null,
        insulinDoses: doses,
        createdAt: now,
        updatedAt: now,
      };
      patient.readings.push(reading);
      created.push(reading);
    }
    patient.readings = sortReadingsDescending(patient.readings);
    patient.updatedAt = now;
    setLocalSnapshot(snapshot);
    return created;
  }

  async updateReading(
    patientId: string,
    readingId: string,
    input: ReadingInput,
  ): Promise<ReadingDTO> {
    const snapshot = getLocalSnapshot();
    const patient = snapshot.patients.find((item) => item.id === patientId);
    if (!patient) throw new DataError("not_found", 404);
    const index = patient.readings.findIndex((item) => item.id === readingId);
    if (index < 0) throw new DataError("not_found", 404);
    const existing = patient.readings[index];
    const allowedArchived = new Set(existing.insulinDoses.map((dose) => dose.insulinTypeId));
    const updated: ReadingDTO = {
      ...existing,
      value: normalizeReadingValue(input.value, input.special),
      special: input.special ?? null,
      measuredAt: new Date(input.measuredAt).toISOString(),
      context: input.context ?? null,
      note: input.note?.trim() || null,
      source: input.source ?? existing.source,
      insulinDoses: this.buildDoses(patient, input, allowedArchived),
      updatedAt: new Date().toISOString(),
    };
    patient.readings[index] = updated;
    patient.readings = sortReadingsDescending(patient.readings);
    patient.updatedAt = updated.updatedAt;
    setLocalSnapshot(snapshot);
    return updated;
  }

  async deleteReading(patientId: string, readingId: string): Promise<void> {
    const snapshot = getLocalSnapshot();
    const patient = snapshot.patients.find((item) => item.id === patientId);
    if (!patient) throw new DataError("not_found", 404);
    const before = patient.readings.length;
    patient.readings = patient.readings.filter((item) => item.id !== readingId);
    if (patient.readings.length === before) throw new DataError("not_found", 404);
    patient.updatedAt = new Date().toISOString();
    setLocalSnapshot(snapshot);
  }

  private buildDoses(
    patient: LocalPatientRecord,
    input: ReadingInput,
    allowedArchived: Set<string>,
  ): InsulinDoseDTO[] {
    return (input.insulinDoses ?? []).map((dose) => {
      const type = patient.insulinTypes.find((item) => item.id === dose.insulinTypeId);
      if (!type) throw new DataError("invalid_insulin_type", 400);
      if (type.archived && !allowedArchived.has(type.id)) {
        throw new DataError("invalid_insulin_type", 400);
      }
      return {
        id: `ld_${nanoid(18)}`,
        insulinTypeId: type.id,
        units: dose.units,
        insulinType: { id: type.id, name: type.name, kind: type.kind },
      };
    });
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        "content-type": "application/json",
        "x-sukrify-client-id": getClientId(),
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
      // The status code still tells the caller what happened.
    }
    throw new DataError(code, response.status);
  }
  return (await response.json()) as T;
}

export class RemoteRepository implements DataRepository {
  mode = "remote" as const;

  async listPatients(): Promise<PatientSummary[]> {
    const data = await apiFetch<{ patients: PatientSummary[] }>("/api/patients");
    return data.patients;
  }

  async listContributedPatients(): Promise<PatientSummary[]> {
    const data = await apiFetch<{ contributed?: PatientSummary[] }>("/api/patients");
    return data.contributed ?? [];
  }

  async getPatient(id: string): Promise<OwnerPatient> {
    const data = await apiFetch<{ patient: OwnerPatient }>(`/api/patients/${encodeURIComponent(id)}`);
    return data.patient;
  }

  async getPatientProfile(
    id: string,
  ): Promise<{ patient: OwnerPatient; role: "owner" | "contributor" }> {
    return apiFetch<{ patient: OwnerPatient; role: "owner" | "contributor" }>(
      `/api/patients/${encodeURIComponent(id)}`,
    );
  }

  async createPatient(input: PatientInput): Promise<PatientSummary> {
    const data = await apiFetch<{ patient: PatientSummary }>("/api/patients", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return data.patient;
  }

  async updatePatient(id: string, input: Partial<PatientInput>): Promise<PatientSummary> {
    const data = await apiFetch<{ patient: PatientSummary }>(
      `/api/patients/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(input),
      },
    );
    return data.patient;
  }

  async deletePatient(id: string): Promise<void> {
    await apiFetch(`/api/patients/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  async addInsulinType(patientId: string, input: InsulinTypeInput): Promise<InsulinTypeDTO> {
    const data = await apiFetch<{ insulinType: InsulinTypeDTO }>(
      `/api/patients/${encodeURIComponent(patientId)}/insulin-types`,
      { method: "POST", body: JSON.stringify(input) },
    );
    return data.insulinType;
  }

  async updateInsulinType(
    patientId: string,
    typeId: string,
    input: InsulinTypeUpdateInput,
  ): Promise<InsulinTypeDTO> {
    const data = await apiFetch<{ insulinType: InsulinTypeDTO }>(
      `/api/patients/${encodeURIComponent(patientId)}/insulin-types/${encodeURIComponent(typeId)}`,
      { method: "PATCH", body: JSON.stringify(input) },
    );
    return data.insulinType;
  }

  async deleteInsulinType(patientId: string, typeId: string): Promise<void> {
    await apiFetch(
      `/api/patients/${encodeURIComponent(patientId)}/insulin-types/${encodeURIComponent(typeId)}`,
      { method: "DELETE" },
    );
  }

  async createReadings(patientId: string, inputs: ReadingInput[]): Promise<ReadingDTO[]> {
    const created: ReadingDTO[] = [];
    for (let offset = 0; offset < inputs.length; offset += 100) {
      const chunk = inputs.slice(offset, offset + 100);
      const data = await apiFetch<{
        readings: ReadingDTO[];
        duplicates?: Array<{ index: number; kind: "exact" | "possible" }>;
      }>(`/api/patients/${encodeURIComponent(patientId)}/readings`, {
        method: "POST",
        body: JSON.stringify({ readings: chunk }),
      });
      const flagged = new Set((data.duplicates ?? []).map((entry) => entry.index));
      data.readings.forEach((reading, index) => {
        created.push(flagged.has(index) ? { ...reading, duplicateWarning: true } : reading);
      });
    }
    return created;
  }

  async updateReading(
    patientId: string,
    readingId: string,
    input: ReadingInput,
  ): Promise<ReadingDTO> {
    const data = await apiFetch<{ reading: ReadingDTO }>(
      `/api/patients/${encodeURIComponent(patientId)}/readings/${encodeURIComponent(readingId)}`,
      { method: "PATCH", body: JSON.stringify(input) },
    );
    return data.reading;
  }

  async deleteReading(patientId: string, readingId: string): Promise<void> {
    await apiFetch(
      `/api/patients/${encodeURIComponent(patientId)}/readings/${encodeURIComponent(readingId)}`,
      { method: "DELETE" },
    );
  }
}

export function createLocalRepository(): DataRepository {
  return new LocalRepository();
}

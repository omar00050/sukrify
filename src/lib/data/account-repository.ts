import type {
  InsulinDoseDTO,
  InsulinTypeDTO,
  InsulinTypeInput,
  InsulinTypeUpdateInput,
  OwnerPatient,
  PatientInput,
  PatientSummary,
  ReadingDTO,
  ReadingInput,
} from "@/types/domain";
import { normalizeReadingValue, sortReadingsDescending } from "@/lib/glucose";
import { DataError } from "@/lib/data/errors";
import type { DataRepository } from "@/lib/data/repository";
import { RemoteRepository } from "@/lib/data/repository";
import {
  cachePatient,
  cachePatients,
  readCachedPatient,
  readCachedPatients,
  replaceInsulinType,
  updateCachedLists,
  updateCachedPatient,
} from "@/lib/offline/cache";
import {
  newClientId,
  enqueueOperation,
  getOfflineAccountId,
  tempInsulinTypeId,
  tempReadingId,
} from "@/lib/offline/outbox";

function isOfflineNow(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function isNetworkError(error: unknown): boolean {
  return error instanceof DataError && error.code === "network_error";
}

function offlineTimestamp(): string {
  return new Date().toISOString();
}

async function requireCachedPatient(patientId: string): Promise<OwnerPatient> {
  const cached = await readCachedPatient(patientId);
  if (!cached) throw new DataError("network_error");
  return cached.patient;
}

async function touchLists(
  patientId: string,
  update?: (summary: PatientSummary) => PatientSummary,
): Promise<void> {
  await updateCachedLists((lists) => ({
    patients: lists.patients.map((entry) =>
      entry.id === patientId
        ? update
          ? update(entry)
          : { ...entry, updatedAt: offlineTimestamp() }
        : entry,
    ),
    contributed: lists.contributed.map((entry) =>
      entry.id === patientId
        ? update
          ? update(entry)
          : { ...entry, updatedAt: offlineTimestamp() }
        : entry,
    ),
  }));
}

function buildDoses(
  patient: OwnerPatient,
  input: ReadingInput,
  allowedArchived: Set<string>,
  localKey: string,
): InsulinDoseDTO[] {
  return (input.insulinDoses ?? []).map((dose, index) => {
    const type = patient.insulinTypes.find((item) => item.id === dose.insulinTypeId);
    if (!type) throw new DataError("invalid_insulin_type", 400);
    if (type.archived && !allowedArchived.has(type.id)) {
      throw new DataError("invalid_insulin_type", 400);
    }
    return {
      id: `ldose_${localKey}_${index}`,
      insulinTypeId: type.id,
      units: dose.units,
      insulinType: { id: type.id, name: type.name, kind: type.kind },
    };
  });
}

function buildReading(
  patient: OwnerPatient,
  clientId: string,
  input: ReadingInput,
  base?: ReadingDTO,
): ReadingDTO {
  const now = offlineTimestamp();
  const allowedArchived = new Set(base?.insulinDoses.map((dose) => dose.insulinTypeId) ?? []);
  return {
    id: base?.id ?? tempReadingId(clientId),
    patientId: patient.id,
    clientId: base?.clientId ?? clientId,
    value: normalizeReadingValue(input.value, input.special),
    special: input.special ?? null,
    measuredAt: new Date(input.measuredAt).toISOString(),
    context: input.context ?? null,
    note: input.note?.trim() || null,
    source: input.source ?? base?.source ?? "manual",
    externalStatus: base?.externalStatus ?? null,
    addedById: base?.addedById ?? null,
    addedByName: base?.addedByName ?? null,
    insulinDoses: buildDoses(patient, input, allowedArchived, clientId),
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
    pendingSync: true,
  };
}

/**
 * Account-mode repository with an offline outbox and last-known-data cache.
 * Existing UI code keeps using the same DataRepository surface.
 */
class AccountRepository implements DataRepository {
  mode = "remote" as const;

  constructor(private remote: RemoteRepository) {}

  async listPatients(): Promise<PatientSummary[]> {
    if (!isOfflineNow()) {
      try {
        const patients = await this.remote.listPatients();
        const cached = await readCachedPatients();
        await cachePatients(patients, cached?.contributed ?? []);
        return patients;
      } catch (error) {
        if (!isNetworkError(error)) throw error;
      }
    }
    const cached = await readCachedPatients();
    if (!cached) throw new DataError("network_error");
    return cached.patients.map((patient) => ({
      ...patient,
      offline: true,
      cachedAt: new Date(cached.cachedAt).toISOString(),
    }));
  }

  async listContributedPatients(): Promise<PatientSummary[]> {
    if (!isOfflineNow()) {
      try {
        const contributed = await this.remote.listContributedPatients();
        const cached = await readCachedPatients();
        await cachePatients(cached?.patients ?? [], contributed);
        return contributed;
      } catch (error) {
        if (!isNetworkError(error)) throw error;
      }
    }
    const cached = await readCachedPatients();
    return (cached?.contributed ?? []).map((patient) => ({
      ...patient,
      offline: true,
      cachedAt: cached ? new Date(cached.cachedAt).toISOString() : undefined,
    }));
  }

  async getPatient(id: string): Promise<OwnerPatient> {
    if (!isOfflineNow()) {
      try {
        const patient = await this.remote.getPatient(id);
        await cachePatient(patient);
        return patient;
      } catch (error) {
        if (!isNetworkError(error)) throw error;
      }
    }
    const cached = await readCachedPatient(id);
    if (!cached) throw new DataError("network_error");
    return {
      ...cached.patient,
      offline: true,
      cachedAt: new Date(cached.cachedAt).toISOString(),
    };
  }

  async getPatientProfile(
    id: string,
  ): Promise<{ patient: OwnerPatient; role: "owner" | "contributor" }> {
    if (!isOfflineNow()) {
      try {
        const profile = await this.remote.getPatientProfile(id);
        if (profile.role === "owner") await cachePatient(profile.patient);
        return profile;
      } catch (error) {
        if (!isNetworkError(error)) throw error;
      }
    }
    const cached = await readCachedPatient(id);
    if (!cached) throw new DataError("network_error");
    return {
      patient: {
        ...cached.patient,
        offline: true,
        cachedAt: new Date(cached.cachedAt).toISOString(),
      },
      role: "owner",
    };
  }

  async createPatient(input: PatientInput): Promise<PatientSummary> {
    const patient = await this.remote.createPatient(input);
    await updateCachedLists((lists) => ({
      ...lists,
      patients: [...lists.patients, patient],
    }));
    return patient;
  }

  async updatePatient(id: string, input: Partial<PatientInput>): Promise<PatientSummary> {
    const summary = await this.remote.updatePatient(id, input);
    await updateCachedPatient(id, (patient) => ({ ...patient, ...summary }));
    await touchLists(id, (entry) => ({ ...entry, ...summary }));
    return summary;
  }

  async deletePatient(id: string): Promise<void> {
    await this.remote.deletePatient(id);
    await updateCachedLists((lists) => ({
      ...lists,
      patients: lists.patients.filter((entry) => entry.id !== id),
      contributed: lists.contributed.filter((entry) => entry.id !== id),
    }));
  }

  async addInsulinType(patientId: string, input: InsulinTypeInput): Promise<InsulinTypeDTO> {
    if (!isOfflineNow()) {
      try {
        const type = await this.remote.addInsulinType(patientId, input);
        await updateCachedPatient(patientId, (patient) => replaceInsulinType(patient, type));
        await touchLists(patientId, (entry) => ({
          ...entry,
          insulinTypes: replaceInsulinType(
            { ...entry, readings: [] } as OwnerPatient,
            type,
          ).insulinTypes,
        }));
        return type;
      } catch (error) {
        if (!isNetworkError(error)) throw error;
      }
    }
    const patient = await requireCachedPatient(patientId);
    const name = input.name.trim();
    if (patient.insulinTypes.some((type) => type.name.toLowerCase() === name.toLowerCase())) {
      throw new DataError("conflict", 409);
    }
    if (patient.insulinTypes.filter((type) => !type.archived && !type.proposed).length >= 25) {
      throw new DataError("too_many_insulin_types", 400);
    }
    const clientId = newClientId();
    const type: InsulinTypeDTO = {
      id: tempInsulinTypeId(clientId),
      patientId,
      name,
      kind: input.kind,
      archived: false,
      proposed: false,
      createdAt: offlineTimestamp(),
      clientId,
      pendingSync: true,
    };
    const next = replaceInsulinType(patient, type);
    await cachePatient(next);
    await touchLists(patientId, (entry) => ({
      ...entry,
      insulinTypes: replaceInsulinType(
        { ...entry, readings: [] } as OwnerPatient,
        type,
      ).insulinTypes,
    }));
    await enqueueOperation(getOfflineAccountId() ?? "anonymous", {
      kind: "insulinType:create",
      patientId,
      clientId,
      localId: type.id,
      input: { name, kind: input.kind },
    });
    return type;
  }

  async updateInsulinType(
    patientId: string,
    typeId: string,
    input: InsulinTypeUpdateInput,
  ): Promise<InsulinTypeDTO> {
    if (!isOfflineNow()) {
      try {
        const type = await this.remote.updateInsulinType(patientId, typeId, input);
        await updateCachedPatient(patientId, (patient) => replaceInsulinType(patient, type));
        return type;
      } catch (error) {
        if (!isNetworkError(error)) throw error;
      }
    }
    const patient = await requireCachedPatient(patientId);
    const type = patient.insulinTypes.find((item) => item.id === typeId);
    if (!type) throw new DataError("not_found", 404);
    const nextName = input.name?.trim() ?? type.name;
    if (
      patient.insulinTypes.some(
        (item) => item.id !== typeId && item.name.toLowerCase() === nextName.toLowerCase(),
      )
    ) {
      throw new DataError("conflict", 409);
    }
    const updated: InsulinTypeDTO = {
      ...type,
      name: nextName,
      kind: input.kind ?? type.kind,
      archived: input.archived ?? type.archived,
      pendingSync: true,
    };
    const next = replaceInsulinType(patient, updated);
    next.readings = next.readings.map((reading) => ({
      ...reading,
      insulinDoses: reading.insulinDoses.map((dose) =>
        dose.insulinTypeId === typeId
          ? { ...dose, insulinType: { id: updated.id, name: updated.name, kind: updated.kind } }
          : dose,
      ),
    }));
    await cachePatient(next);
    await enqueueOperation(getOfflineAccountId() ?? "anonymous", {
      kind: "insulinType:update",
      patientId,
      typeId,
      input,
    });
    return updated;
  }

  async deleteInsulinType(patientId: string, typeId: string): Promise<void> {
    if (!isOfflineNow()) {
      try {
        await this.remote.deleteInsulinType(patientId, typeId);
        await updateCachedPatient(patientId, (patient) => {
          const type = patient.insulinTypes.find((item) => item.id === typeId);
          return type ? replaceInsulinType(patient, { ...type, archived: true }) : patient;
        });
        return;
      } catch (error) {
        if (!isNetworkError(error)) throw error;
      }
    }
    const patient = await requireCachedPatient(patientId);
    const type = patient.insulinTypes.find((item) => item.id === typeId);
    if (!type) throw new DataError("not_found", 404);
    await cachePatient(replaceInsulinType(patient, { ...type, archived: true, pendingSync: true }));
    await enqueueOperation(getOfflineAccountId() ?? "anonymous", {
      kind: "insulinType:delete",
      patientId,
      typeId,
    });
  }

  async createReadings(patientId: string, inputs: ReadingInput[]): Promise<ReadingDTO[]> {
    if (!isOfflineNow()) {
      try {
        const created = await this.remote.createReadings(patientId, inputs);
        await updateCachedPatient(patientId, (patient) =>
          created.reduce((next, reading) => {
            const exists = next.readings.some((item) => item.id === reading.id);
            const readings = exists
              ? next.readings.map((item) => (item.id === reading.id ? reading : item))
              : [...next.readings, reading];
            return { ...next, readings: sortReadingsDescending(readings) };
          }, patient),
        );
        await touchLists(patientId);
        return created;
      } catch (error) {
        if (!isNetworkError(error)) throw error;
      }
    }
    const patient = await requireCachedPatient(patientId);
    const created: ReadingDTO[] = [];
    for (const input of inputs) {
      const clientId = input.clientId ?? newClientId();
      const reading = buildReading(patient, clientId, input);
      created.push(reading);
      await enqueueOperation(getOfflineAccountId() ?? "anonymous", {
        kind: "reading:create",
        patientId,
        clientId,
        input,
      });
    }
    const next: OwnerPatient = {
      ...patient,
      readings: sortReadingsDescending([...patient.readings, ...created]),
      updatedAt: offlineTimestamp(),
    };
    await cachePatient(next);
    await touchLists(patientId);
    return created;
  }

  async updateReading(
    patientId: string,
    readingId: string,
    input: ReadingInput,
  ): Promise<ReadingDTO> {
    if (!isOfflineNow()) {
      try {
        const reading = await this.remote.updateReading(patientId, readingId, input);
        await updateCachedPatient(patientId, (patient) => {
          const readings = patient.readings.map((item) =>
            item.id === reading.id ? reading : item,
          );
          return { ...patient, readings: sortReadingsDescending(readings) };
        });
        return reading;
      } catch (error) {
        if (!isNetworkError(error)) throw error;
      }
    }
    const patient = await requireCachedPatient(patientId);
    const existing = patient.readings.find((item) => item.id === readingId);
    if (!existing) throw new DataError("not_found", 404);
    const clientId = existing.clientId ?? newClientId();
    const updated = buildReading(patient, clientId, input, existing);
    const readings = patient.readings.map((item) => (item.id === readingId ? updated : item));
    await cachePatient({
      ...patient,
      readings: sortReadingsDescending(readings),
      updatedAt: offlineTimestamp(),
    });
    await enqueueOperation(getOfflineAccountId() ?? "anonymous", {
      kind: "reading:update",
      patientId,
      readingId,
      input,
    });
    return updated;
  }

  async deleteReading(patientId: string, readingId: string): Promise<void> {
    if (!isOfflineNow()) {
      try {
        await this.remote.deleteReading(patientId, readingId);
        await updateCachedPatient(patientId, (patient) => ({
          ...patient,
          readings: patient.readings.filter((item) => item.id !== readingId),
        }));
        return;
      } catch (error) {
        if (!isNetworkError(error)) throw error;
      }
    }
    const patient = await requireCachedPatient(patientId);
    if (!patient.readings.some((item) => item.id === readingId)) {
      throw new DataError("not_found", 404);
    }
    await cachePatient({
      ...patient,
      readings: patient.readings.filter((item) => item.id !== readingId),
      updatedAt: offlineTimestamp(),
    });
    await enqueueOperation(getOfflineAccountId() ?? "anonymous", {
      kind: "reading:delete",
      patientId,
      readingId,
    });
  }
}

export function createAccountRepository(remote: RemoteRepository): DataRepository {
  return new AccountRepository(remote);
}

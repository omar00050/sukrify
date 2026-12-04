import type { OwnerPatient, PatientSummary, ReadingDTO, InsulinTypeDTO } from "@/types/domain";
import { idbGet, idbPut, OFFLINE_STORES } from "@/lib/offline/db";
import { getOfflineAccountId } from "@/lib/offline/outbox";

interface CacheEntry<T> {
  key: string;
  accountId: string;
  cachedAt: number;
  data: T;
}

interface PatientsCache {
  patients: PatientSummary[];
  contributed: PatientSummary[];
}

function accountKey(): string {
  return getOfflineAccountId() ?? "default";
}

function patientKey(patientId: string): string {
  return `patient:${patientId}`;
}

function patientsKey(): string {
  return "patients";
}

async function writeCache<T>(accountId: string, key: string, data: T): Promise<number> {
  const cachedAt = Date.now();
  await idbPut(OFFLINE_STORES.cache, {
    key: `${accountId}:${key}`,
    accountId,
    cachedAt,
    data,
  } satisfies CacheEntry<T>);
  return cachedAt;
}

async function readCache<T>(accountId: string, key: string): Promise<CacheEntry<T> | null> {
  return idbGet<CacheEntry<T>>(OFFLINE_STORES.cache, `${accountId}:${key}`);
}

export async function cachePatients(
  patients: PatientSummary[],
  contributed: PatientSummary[],
): Promise<number> {
  return writeCache<PatientsCache>(accountKey(), patientsKey(), { patients, contributed });
}

export async function readCachedPatients(): Promise<{
  patients: PatientSummary[];
  contributed: PatientSummary[];
  cachedAt: number;
} | null> {
  const entry = await readCache<PatientsCache>(accountKey(), patientsKey());
  if (!entry) return null;
  return { ...entry.data, cachedAt: entry.cachedAt };
}

export async function cachePatient(patient: OwnerPatient): Promise<number> {
  return writeCache<OwnerPatient>(accountKey(), patientKey(patient.id), {
    ...patient,
    offline: false,
    cachedAt: undefined,
  });
}

export async function readCachedPatient(patientId: string): Promise<{
  patient: OwnerPatient;
  cachedAt: number;
} | null> {
  const entry = await readCache<OwnerPatient>(accountKey(), patientKey(patientId));
  if (!entry) return null;
  return { patient: entry.data, cachedAt: entry.cachedAt };
}

export async function updateCachedPatient(
  patientId: string,
  update: (patient: OwnerPatient) => OwnerPatient,
): Promise<void> {
  const cached = await readCachedPatient(patientId);
  if (!cached) return;
  await cachePatient(update(cached.patient));
}

export async function updateCachedLists(
  update: (list: PatientsCache) => PatientsCache,
): Promise<void> {
  const entry = await readCache<PatientsCache>(accountKey(), patientsKey());
  if (!entry) return;
  await writeCache<PatientsCache>(accountKey(), patientsKey(), update(entry.data));
}

export function replaceReading(patient: OwnerPatient, reading: ReadingDTO): OwnerPatient {
  const exists = patient.readings.some((item) => item.id === reading.id);
  const readings = exists
    ? patient.readings.map((item) => (item.id === reading.id ? reading : item))
    : [...patient.readings, reading];
  readings.sort((a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime());
  return { ...patient, readings };
}

export function replaceInsulinType(patient: OwnerPatient, type: InsulinTypeDTO): OwnerPatient {
  const exists = patient.insulinTypes.some((item) => item.id === type.id);
  const insulinTypes = exists
    ? patient.insulinTypes.map((item) => (item.id === type.id ? type : item))
    : [...patient.insulinTypes, type];
  return { ...patient, insulinTypes };
}

import type { LocalStoreSnapshot } from "@/types/domain";
import { DEFAULT_TIMEZONE } from "@/lib/timezone";

export const LOCAL_STORAGE_KEY = "sukrify.local.v1";
export const LOCAL_CHANGE_EVENT = "sukrify-local-change";

function emptySnapshot(): LocalStoreSnapshot {
  return { version: 1, patients: [] };
}

export function getLocalSnapshot(): LocalStoreSnapshot {
  if (typeof window === "undefined") return emptySnapshot();
  const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
  if (!raw) return emptySnapshot();
  try {
    const parsed = JSON.parse(raw) as LocalStoreSnapshot;
    if (parsed?.version !== 1 || !Array.isArray(parsed.patients)) {
      throw new Error("Invalid local snapshot");
    }
    return {
      ...parsed,
      patients: parsed.patients.map((patient) => ({
        ...patient,
        timezone: patient.timezone ?? DEFAULT_TIMEZONE,
        dateFormat: patient.dateFormat ?? "MD",
        contributionsEnabled: false,
        contributionCode: null,
        insulinTypes: patient.insulinTypes.map((type) => ({
          ...type,
          archived: Boolean(type.archived),
          proposed: Boolean(type.proposed),
        })),
      })),
    };
  } catch (error) {
    console.error("[sukrify] Unable to parse local data", error);
    throw new Error("local_data_corrupt");
  }
}

export function setLocalSnapshot(snapshot: LocalStoreSnapshot) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(snapshot));
  window.dispatchEvent(new Event(LOCAL_CHANGE_EVENT));
}

export function clearLocalData() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(LOCAL_STORAGE_KEY);
  window.dispatchEvent(new Event(LOCAL_CHANGE_EVENT));
}

export function getLocalDataCounts() {
  try {
    const snapshot = getLocalSnapshot();
    return {
      patients: snapshot.patients.length,
      readings: snapshot.patients.reduce((sum, patient) => sum + patient.readings.length, 0),
      snapshot,
    };
  } catch {
    return { patients: 0, readings: 0, snapshot: emptySnapshot() };
  }
}

import { Prisma } from "@prisma/client";
import type {
  InsulinDoseDTO,
  InsulinKind,
  InsulinTypeDTO,
  OwnerPatient,
  PatientSummary,
  PublicPatient,
  ReadingContext,
  ReadingDTO,
  ReadingSource,
  SpecialValue,
} from "@/types/domain";

export const insulinTypeSelect = {
  id: true,
  patientId: true,
  name: true,
  kind: true,
  archived: true,
  createdAt: true,
} satisfies Prisma.InsulinTypeSelect;

export const readingInclude = {
  insulinDoses: {
    orderBy: { createdAt: "asc" },
    include: {
      insulinType: {
        select: { id: true, name: true, kind: true },
      },
    },
  },
} satisfies Prisma.ReadingInclude;

export const patientSummaryInclude = {
  insulinTypes: {
    select: insulinTypeSelect,
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.PatientInclude;

export const patientDetailInclude = {
  ...patientSummaryInclude,
  readings: {
    include: readingInclude,
    orderBy: { measuredAt: "desc" },
  },
} satisfies Prisma.PatientInclude;

type InsulinTypeRecord = Prisma.InsulinTypeGetPayload<{ select: typeof insulinTypeSelect }>;
type ReadingRecord = Prisma.ReadingGetPayload<{ include: typeof readingInclude }>;
export type PatientSummaryRecord = Prisma.PatientGetPayload<{ include: typeof patientSummaryInclude }>;
export type PatientWithRelations = Prisma.PatientGetPayload<{ include: typeof patientDetailInclude }>;

export function toInsulinTypeDTO(type: InsulinTypeRecord): InsulinTypeDTO {
  return {
    id: type.id,
    patientId: type.patientId,
    name: type.name,
    kind: type.kind as InsulinKind,
    archived: type.archived,
    createdAt: type.createdAt.toISOString(),
  };
}

export function toReadingDTO(reading: ReadingRecord): ReadingDTO {
  const insulinDoses: InsulinDoseDTO[] = reading.insulinDoses.map((dose) => ({
    id: dose.id,
    insulinTypeId: dose.insulinTypeId,
    units: dose.units,
    insulinType: {
      id: dose.insulinType.id,
      name: dose.insulinType.name,
      kind: dose.insulinType.kind as InsulinKind,
    },
  }));

  return {
    id: reading.id,
    patientId: reading.patientId,
    value: reading.value,
    special: reading.special as SpecialValue | null,
    measuredAt: reading.measuredAt.toISOString(),
    context: reading.context as ReadingContext | null,
    note: reading.note,
    source: reading.source as ReadingSource,
    insulinDoses,
    createdAt: reading.createdAt.toISOString(),
    updatedAt: reading.updatedAt.toISOString(),
  };
}

export function sortReadings(readings: ReadingRecord[]): ReadingRecord[] {
  return [...readings].sort((a, b) => b.measuredAt.getTime() - a.measuredAt.getTime());
}

export function toPatientSummary(patient: PatientSummaryRecord): PatientSummary {
  return {
    id: patient.id,
    fullName: patient.fullName,
    displayName: patient.displayName,
    birthYear: patient.birthYear,
    diabetesType: patient.diabetesType as PatientSummary["diabetesType"],
    preferredUnit: patient.preferredUnit as PatientSummary["preferredUnit"],
    timezone: patient.timezone,
    isPublic: patient.isPublic,
    insulinTypes: patient.insulinTypes.map(toInsulinTypeDTO),
    createdAt: patient.createdAt.toISOString(),
    updatedAt: patient.updatedAt.toISOString(),
  };
}

export function toOwnerPatient(patient: PatientWithRelations): OwnerPatient {
  return {
    ...toPatientSummary(patient),
    readings: sortReadings(patient.readings).map(toReadingDTO),
  };
}

export function toPublicPatient(patient: PatientWithRelations): PublicPatient {
  return {
    id: patient.id,
    displayName: patient.displayName,
    preferredUnit: patient.preferredUnit as PublicPatient["preferredUnit"],
    timezone: patient.timezone,
    isPublic: true,
    insulinTypes: patient.insulinTypes.map(toInsulinTypeDTO),
    readings: sortReadings(patient.readings).map(toReadingDTO),
    updatedAt: patient.updatedAt.toISOString(),
  };
}

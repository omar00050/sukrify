export const GLUCOSE_UNITS = ["mg/dL", "mmol/L"] as const;
export type GlucoseUnit = (typeof GLUCOSE_UNITS)[number];

export const READING_CONTEXTS = ["fasting", "before_meal", "after_meal", "before_bed"] as const;
export type ReadingContext = (typeof READING_CONTEXTS)[number];

export const READING_SOURCES = ["manual", "camera", "upload"] as const;
export type ReadingSource = (typeof READING_SOURCES)[number];

export const SPECIAL_VALUES = ["HI", "LO"] as const;
export type SpecialValue = (typeof SPECIAL_VALUES)[number];

export const INSULIN_KINDS = ["rapid", "short", "intermediate", "long", "mixed"] as const;
export type InsulinKind = (typeof INSULIN_KINDS)[number];

export const DIABETES_TYPES = ["type1", "type2", "gestational", "other"] as const;
export type DiabetesType = (typeof DIABETES_TYPES)[number];

export type GlucoseStatus = "veryLow" | "low" | "inRange" | "high" | "veryHigh";

export interface InsulinTypeDTO {
  id: string;
  patientId: string;
  name: string;
  kind: InsulinKind;
  archived: boolean;
  createdAt: string;
}

export interface InsulinDoseDTO {
  id: string;
  insulinTypeId: string;
  units: number;
  insulinType: Pick<InsulinTypeDTO, "id" | "name" | "kind">;
}

export interface ReadingDTO {
  id: string;
  patientId: string;
  value: number;
  special: SpecialValue | null;
  measuredAt: string;
  context: ReadingContext | null;
  note: string | null;
  source: ReadingSource;
  insulinDoses: InsulinDoseDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface PatientSummary {
  id: string;
  fullName: string;
  displayName: string;
  birthYear: number | null;
  diabetesType: DiabetesType | null;
  preferredUnit: GlucoseUnit;
  timezone: string;
  isPublic: boolean;
  insulinTypes: InsulinTypeDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface OwnerPatient extends PatientSummary {
  readings: ReadingDTO[];
}

export interface PublicPatient {
  id: string;
  displayName: string;
  preferredUnit: GlucoseUnit;
  timezone: string;
  isPublic: true;
  insulinTypes: InsulinTypeDTO[];
  readings: ReadingDTO[];
  updatedAt: string;
}

export interface ReadingInput {
  value: number;
  special?: SpecialValue | null;
  measuredAt: string;
  context?: ReadingContext | null;
  note?: string | null;
  source?: ReadingSource;
  insulinDoses?: Array<{ insulinTypeId: string; units: number }>;
}

export interface PatientInput {
  fullName: string;
  displayName: string;
  birthYear?: number | null;
  diabetesType?: DiabetesType | null;
  preferredUnit?: GlucoseUnit;
  timezone?: string;
  isPublic?: boolean;
}

export interface InsulinTypeInput {
  name: string;
  kind: InsulinKind;
}

export interface InsulinTypeUpdateInput {
  name?: string;
  kind?: InsulinKind;
  archived?: boolean;
}

export interface LocalPatientRecord extends PatientSummary {
  readings: ReadingDTO[];
}

export interface LocalStoreSnapshot {
  version: 1;
  patients: LocalPatientRecord[];
}

export interface DateRange {
  from: Date;
  to: Date;
}

export interface GlucoseStats {
  count: number;
  average: number;
  min: number;
  max: number;
  stdDev: number;
  inRangePercent: number;
  gmi: number;
  categories: Record<GlucoseStatus, number>;
}

export interface BatchCreationResult {
  readings: ReadingDTO[];
}

export type DuplicateKind = "none" | "possible" | "exact";

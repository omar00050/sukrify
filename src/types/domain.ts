export const GLUCOSE_UNITS = ["mg/dL", "mmol/L"] as const;
export type GlucoseUnit = (typeof GLUCOSE_UNITS)[number];

export const READING_CONTEXTS = ["fasting", "before_meal", "after_meal", "before_bed"] as const;
export type ReadingContext = (typeof READING_CONTEXTS)[number];

export const READING_SOURCES = ["manual", "camera", "upload"] as const;
export type ReadingSource = (typeof READING_SOURCES)[number];

export const EXTERNAL_READING_STATUSES = ["pending", "approved", "rejected"] as const;
export type ExternalReadingStatus = (typeof EXTERNAL_READING_STATUSES)[number];

export const SPECIAL_VALUES = ["HI", "LO"] as const;
export type SpecialValue = (typeof SPECIAL_VALUES)[number];

export const INSULIN_KINDS = ["rapid", "short", "intermediate", "long", "mixed"] as const;
export type InsulinKind = (typeof INSULIN_KINDS)[number];

export const DIABETES_TYPES = ["type1", "type2", "gestational", "other"] as const;
export type DiabetesType = (typeof DIABETES_TYPES)[number];

export const DATE_FORMATS = ["MD", "DM"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

export type GlucoseStatus = "veryLow" | "low" | "inRange" | "high" | "veryHigh";

export interface InsulinTypeDTO {
  id: string;
  patientId: string;
  name: string;
  kind: InsulinKind;
  archived: boolean;
  proposed: boolean;
  createdAt: string;
  clientId?: string | null;
  /** Queued on this device, waiting to upload (account mode). */
  pendingSync?: boolean;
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
  externalStatus: ExternalReadingStatus | null;
  addedById: string | null;
  addedByName: string | null;
  insulinDoses: InsulinDoseDTO[];
  createdAt: string;
  updatedAt: string;
  clientId?: string | null;
  /** Queued on this device, waiting to upload (account mode). */
  pendingSync?: boolean;
  /** The server found a similar existing reading when this uploaded. */
  duplicateWarning?: boolean;
}

export interface PatientSummary {
  id: string;
  fullName: string;
  displayName: string;
  birthYear: number | null;
  diabetesType: DiabetesType | null;
  preferredUnit: GlucoseUnit;
  timezone: string;
  dateFormat: DateFormat;
  isPublic: boolean;
  contributionsEnabled: boolean;
  contributionCode: string | null;
  insulinTypes: InsulinTypeDTO[];
  createdAt: string;
  updatedAt: string;
  /** Served from the offline cache. */
  offline?: boolean;
  cachedAt?: string;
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
  /** Client-generated id for idempotent creates (offline outbox, retries). */
  clientId?: string;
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
  dateFormat?: DateFormat;
  isPublic?: boolean;
  contributionsEnabled?: boolean;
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
  /** Estimated HbA1c (GMI); 0 when there is not enough data. */
  gmi: number;
  gmiAvailable: boolean;
  gmiReadings: number;
  gmiExcludedHigh: number;
  gmiExcludedLow: number;
  gmiSpanDays: number;
  categories: Record<GlucoseStatus, number>;
}

export interface BatchCreationResult {
  readings: ReadingDTO[];
}

export type DuplicateKind = "none" | "possible" | "exact";

export type PatientRole = "owner" | "contributor";

export interface ContributorSummary {
  id: string;
  userId: string;
  name: string;
  joinedAt: string;
  readingsAdded: number;
}

export const ACTIVITY_TYPES = [
  "reading_added",
  "reading_edited",
  "reading_deleted",
  "reading_approved",
  "reading_rejected",
  "contributor_joined",
  "contributor_removed",
  "code_regenerated",
  "contributions_enabled",
  "contributions_disabled",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export interface ActivityReadingSnapshot {
  value: number;
  special: SpecialValue | null;
  measuredAt: string;
  context: ReadingContext | null;
  note: string | null;
}

export interface ActivityLogData {
  readingId?: string;
  readingIds?: string[];
  value?: number;
  special?: SpecialValue | null;
  measuredAt?: string;
  count?: number;
  deleted?: boolean;
  contributorName?: string;
  before?: ActivityReadingSnapshot;
  after?: ActivityReadingSnapshot;
}

export interface ActivityLogDTO {
  id: string;
  type: ActivityType;
  actorId: string | null;
  actorName: string | null;
  createdAt: string;
  data: ActivityLogData | null;
}

export interface ActivityActor {
  id: string | null;
  name: string;
  isOwner: boolean;
}

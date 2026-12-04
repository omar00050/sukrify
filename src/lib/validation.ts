import { z } from "zod";
import { isValidTimeZone, DEFAULT_TIMEZONE } from "@/lib/timezone";
import {
  DIABETES_TYPES,
  GLUCOSE_UNITS,
  INSULIN_KINDS,
  READING_CONTEXTS,
  READING_SOURCES,
  DATE_FORMATS,
  SPECIAL_VALUES,
} from "@/types/domain";

export const idSchema = z.string().trim().min(10, "Invalid id").max(64, "Invalid id");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Invalid email")
  .max(254, "Email is too long");

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password is too long");

export const signupSchema = z.object({
  name: z.string().trim().max(80).optional().default(""),
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(72),
});

const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((value) => (value ? value : null));

const birthYearSchema = z
  .union([z.number().int(), z.string()])
  .nullable()
  .transform((value) => (value === "" || value == null ? null : Number(value)))
  .refine((value) => value === null || (value >= 1900 && value <= new Date().getFullYear()), {
    message: "Invalid birth year",
  });

export const patientInputSchema = z.object({
  fullName: z.string().trim().min(2, "Name is required").max(80),
  displayName: z.string().trim().min(2, "Display name is required").max(40),
  birthYear: birthYearSchema.optional(),
  diabetesType: z.enum(DIABETES_TYPES).optional().nullable(),
  preferredUnit: z.enum(GLUCOSE_UNITS).optional().default("mg/dL"),
  timezone: z
    .string()
    .optional()
    .default(DEFAULT_TIMEZONE)
    .refine((value) => isValidTimeZone(value), "Invalid timezone"),
  dateFormat: z.enum(DATE_FORMATS).optional().default("MD"),
  isPublic: z.boolean().optional().default(false),
});

export const patientUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(80).optional(),
  displayName: z.string().trim().min(2).max(40).optional(),
  birthYear: birthYearSchema.optional(),
  diabetesType: z.enum(DIABETES_TYPES).optional().nullable(),
  preferredUnit: z.enum(GLUCOSE_UNITS).optional(),
  timezone: z.string().refine((value) => isValidTimeZone(value), "Invalid timezone").optional(),
  dateFormat: z.enum(DATE_FORMATS).optional(),
  isPublic: z.boolean().optional(),
  contributionsEnabled: z.boolean().optional(),
});

const clientIdSchema = z.string().trim().min(8).max(64);

export const insulinTypeInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
  kind: z.enum(INSULIN_KINDS),
});

export const insulinTypeCreateSchema = insulinTypeInputSchema.extend({
  clientId: clientIdSchema.optional(),
});

export const insulinTypeUpdateSchema = insulinTypeInputSchema.partial().extend({
  archived: z.boolean().optional(),
});

const insulinDoseSchema = z.object({
  insulinTypeId: idSchema,
  units: z.coerce.number().positive("Units must be positive").max(200),
});

export const readingInputSchema = z
  .object({
    clientId: clientIdSchema.optional(),
    value: z.coerce.number().int().min(20).max(600),
    special: z.enum(SPECIAL_VALUES).optional().nullable(),
    measuredAt: z.coerce.date(),
    context: z.enum(READING_CONTEXTS).optional().nullable(),
    note: optionalTrimmed(500),
    source: z.enum(READING_SOURCES).optional().default("manual"),
    insulinDoses: z.array(insulinDoseSchema).max(10).optional().default([]),
  })
  .superRefine((reading, context) => {
    if (reading.special === "HI" && reading.value !== 600) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["value"],
        message: "HI is represented as 600 mg/dL",
      });
    }
    if (reading.special === "LO" && reading.value !== 20) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["value"],
        message: "LO is represented as 20 mg/dL",
      });
    }
    if (new Date(reading.measuredAt).getTime() > Date.now() + 10 * 60_000) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["measuredAt"],
        message: "A reading cannot be in the future",
      });
    }
  });

export const readingCreateSchema = z.object({
  readings: z.array(readingInputSchema).min(1).max(100),
});

export const localeSchema = z.object({
  locale: z.enum(["ar", "en"]),
});

export const trackVisitSchema = z.object({
  path: z.string().trim().min(1).max(512),
  search: z.string().max(1024).optional().default(""),
  referrer: z.string().max(1024).optional().default(""),
  locale: z.enum(["ar", "en"]),
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1).max(72),
});

const migrationInsulinTypeSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(60),
  kind: z.enum(INSULIN_KINDS),
  archived: z.boolean().optional().default(false),
});

const migrationReadingSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  value: z.number().int().min(20).max(600),
  special: z.enum(SPECIAL_VALUES).optional().nullable(),
  measuredAt: z.coerce.date(),
  context: z.enum(READING_CONTEXTS).optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
  source: z.enum(READING_SOURCES).optional().default("manual"),
  insulinDoses: z
    .array(
      z.object({
        insulinTypeId: z.string().min(1).max(64),
        units: z.number().positive().max(200),
      }),
    )
    .max(10)
    .optional()
    .default([]),
});

const migrationPatientSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  displayName: z.string().trim().min(2).max(40),
  birthYear: z.number().int().min(1900).max(new Date().getFullYear()).nullable().optional(),
  diabetesType: z.enum(DIABETES_TYPES).nullable().optional(),
  preferredUnit: z.enum(GLUCOSE_UNITS).default("mg/dL"),
  timezone: z.string().default(DEFAULT_TIMEZONE),
  dateFormat: z.enum(DATE_FORMATS).optional().default("MD"),
  insulinTypes: z.array(migrationInsulinTypeSchema).max(25),
  readings: z.array(migrationReadingSchema).max(5000),
});

export const migrationSchema = z.object({
  version: z.literal(1),
  patients: z.array(migrationPatientSchema).min(1).max(20),
});

export const readingQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  context: z.enum(READING_CONTEXTS).optional(),
});

export const contributeSchema = z.object({
  code: z.string().trim().min(1).max(16),
  name: z.string().trim().min(2).max(80).optional(),
});

export const rejectReadingSchema = z.object({
  mode: z.enum(["keep", "delete"]),
});

export const proposeInsulinTypeSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
  kind: z.enum(INSULIN_KINDS),
});

export const pushSubscriptionSchema = z.object({
  subscription: z.object({
    endpoint: z.string().url().max(2048),
    expirationTime: z.number().nullable().optional(),
    keys: z.object({
      p256dh: z.string().min(1).max(512),
      auth: z.string().min(1).max(512),
    }),
  }),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: z.string().url().max(2048),
});

export const notificationPreferencesSchema = z.object({
  notifyContributorActivity: z.boolean().optional(),
  notifyReadingDecisions: z.boolean().optional(),
});

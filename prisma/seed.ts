import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { subDays, setHours, setMinutes } from "date-fns";

const prisma = new PrismaClient();

let seed = 20261202;
function random() {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}

function between(min: number, max: number) {
  return Math.round(min + random() * (max - min));
}

type SeedContext = "fasting" | "before_meal" | "after_meal" | "before_bed";

const schedules: Array<{ hour: number; minute: number; context: SeedContext; chance: number }> = [
  { hour: 7, minute: 10, context: "fasting", chance: 0.92 },
  { hour: 12, minute: 5, context: "before_meal", chance: 0.6 },
  { hour: 14, minute: 25, context: "after_meal", chance: 0.75 },
  { hour: 18, minute: 30, context: "before_meal", chance: 0.4 },
  { hour: 22, minute: 15, context: "before_bed", chance: 0.8 },
];

function valueForContext(context: SeedContext) {
  if (random() < 0.035) return between(52, 68);
  if (context === "fasting") return between(82, 138);
  if (context === "before_meal") return between(75, 158);
  if (context === "after_meal") {
    return random() < 0.16 ? between(215, 292) : between(116, 196);
  }
  return between(94, 188);
}

const notes = [
  "شعرت بتحسن بعد الأكل.",
  "مشي خفيف بعد الوجبة.",
  "نسيت الجرعة الصباحية.",
  "قياس بعد الاستيقاظ مباشرة.",
  "Felt a little shaky before dinner.",
  "Stressful day at work.",
];

async function seedReadings(
  patientId: string,
  rapidTypeId: string | null,
  longTypeId: string | null,
) {
  const now = new Date();
  const records: Array<{
    patientId: string;
    value: number;
    special: string | null;
    measuredAt: Date;
    context: string;
    note: string | null;
    source: string;
    insulinDoses: { insulinTypeId: string; units: number }[];
  }> = [];

  for (let day = 44; day >= 0; day -= 1) {
    const date = subDays(now, day);
    for (const schedule of schedules) {
      if (random() > schedule.chance) continue;
      const measuredAt = setMinutes(setHours(date, schedule.hour), schedule.minute);
      if (measuredAt.getTime() > now.getTime()) continue;
      let value = valueForContext(schedule.context);
      let special: string | null = null;
      if (day === 12 && schedule.context === "after_meal") {
        value = 600;
        special = "HI";
      } else if (day === 27 && schedule.context === "fasting") {
        value = 20;
        special = "LO";
      }
      const insulinDoses: { insulinTypeId: string; units: number }[] = [];
      if (rapidTypeId && schedule.context === "after_meal" && random() < 0.7) {
        insulinDoses.push({ insulinTypeId: rapidTypeId, units: between(3, 10) });
      }
      if (rapidTypeId && schedule.context === "before_meal" && random() < 0.35) {
        insulinDoses.push({ insulinTypeId: rapidTypeId, units: between(2, 6) });
      }
      if (longTypeId && schedule.context === "before_bed" && random() < 0.75) {
        insulinDoses.push({ insulinTypeId: longTypeId, units: between(10, 22) });
      }
      const note =
        random() < 0.1
          ? special === "HI"
            ? "المقياس أظهر HI. تواصلت مع الفريق الطبي وتناولت سوائل."
            : special === "LO"
              ? "انخفض السكر بشدة، أخذت 15 جرام سكر وتابعت القياس."
              : notes[Math.floor(random() * notes.length)]
          : null;
      records.push({
        patientId,
        value,
        special,
        measuredAt,
        context: schedule.context,
        note,
        source: random() < 0.16 ? "camera" : "manual",
        insulinDoses,
      });
    }
  }

  for (const record of records) {
    await prisma.reading.create({
      data: {
        patientId: record.patientId,
        value: record.value,
        special: record.special,
        measuredAt: record.measuredAt,
        context: record.context,
        note: record.note,
        source: record.source,
        insulinDoses: {
          create: record.insulinDoses,
        },
      },
    });
  }
  return records.length;
}

async function main() {
  const passwordHash = bcrypt.hashSync("SukrifyDemo!2026", 12);
  const user = await prisma.user.upsert({
    where: { email: "demo@sukrify.com" },
    update: {
      name: "Demo User",
      passwordHash,
      locale: "ar",
    },
    create: {
      email: "demo@sukrify.com",
      name: "Demo User",
      passwordHash,
      locale: "ar",
    },
  });

  let layla = await prisma.patient.findFirst({
    where: { ownerId: user.id, fullName: "Layla Ahmed" },
    include: { insulinTypes: true },
  });
  if (!layla) {
    layla = await prisma.patient.create({
      data: {
        ownerId: user.id,
        fullName: "Layla Ahmed",
        displayName: "Layla A.",
        birthYear: 1994,
        diabetesType: "type1",
        preferredUnit: "mg/dL",
        isPublic: true,
        insulinTypes: {
          create: [
            { name: "NovoRapid", kind: "rapid" },
            { name: "Lantus", kind: "long" },
            { name: "Humalog", kind: "rapid" },
          ],
        },
      },
      include: { insulinTypes: true },
    });
    const rapid =
      layla.insulinTypes.find((type) => type.name === "NovoRapid") ??
      layla.insulinTypes.find((type) => type.kind === "rapid");
    const long = layla.insulinTypes.find((type) => type.kind === "long");
    const count = await seedReadings(layla.id, rapid?.id ?? null, long?.id ?? null);
    console.log(`Seeded Layla Ahmed with ${count} readings.`);
  }

  let youssef = await prisma.patient.findFirst({
    where: { ownerId: user.id, fullName: "Youssef Omar" },
    include: { insulinTypes: true },
  });
  if (!youssef) {
    youssef = await prisma.patient.create({
      data: {
        ownerId: user.id,
        fullName: "Youssef Omar",
        displayName: "Y. Omar",
        birthYear: 2014,
        diabetesType: "type1",
        preferredUnit: "mmol/L",
        isPublic: false,
        insulinTypes: {
          create: [
            { name: "Humalog", kind: "rapid" },
            { name: "Levemir", kind: "long" },
          ],
        },
      },
      include: { insulinTypes: true },
    });
    const rapid = youssef.insulinTypes.find((type) => type.kind === "rapid");
    const long = youssef.insulinTypes.find((type) => type.kind === "long");
    const count = await seedReadings(youssef.id, rapid?.id ?? null, long?.id ?? null);
    console.log(`Seeded Youssef Omar with ${count} readings.`);
  }

  console.log("Demo login: demo@sukrify.com / SukrifyDemo!2026");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

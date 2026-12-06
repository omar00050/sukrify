import { prisma } from "@/lib/db";
import { handleApiError } from "@/lib/api";
import { requireAdminSession } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 15;

const SORT_KEYS = [
  "createdAt",
  "email",
  "name",
  "lastSignInAt",
  "profiles",
  "readings",
  "contributors",
  "contributesTo",
] as const;
type SortKey = (typeof SORT_KEYS)[number];

function parseSort(value: string | null): SortKey {
  return SORT_KEYS.includes(value as SortKey) ? (value as SortKey) : "createdAt";
}

interface Row {
  id: string;
  email: string;
  name: string | null;
  hasPassword: boolean;
  hasGoogle: boolean;
  emailVerified: boolean;
  suspended: boolean;
  suspensionReason: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  profilesCount: number;
  readingsTotal: number;
  contributorsTotal: number;
  contributesTo: number;
  profiles: Array<{
    id: string;
    createdAt: string;
    readings: number;
    contributors: number;
    pending: number;
    isPublic: boolean;
  }>;
}

export async function GET(request: Request) {
  try {
    await requireAdminSession();
    const url = new URL(request.url);
    const query = (url.searchParams.get("query") ?? "").trim().slice(0, 120);
    const sort = parseSort(url.searchParams.get("sort"));
    const dir = url.searchParams.get("dir") === "asc" ? "asc" : "desc";
    const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);

    const search = query
      ? {
          OR: [
            { email: { contains: query } },
            { name: { contains: query } },
          ],
        }
      : {};

    const [users, totals] = await Promise.all([
      prisma.user.findMany({
        where: search,
        select: {
          id: true,
          email: true,
          name: true,
          hasPassword: true,
          googleId: true,
          emailVerified: true,
          suspendedAt: true,
          suspensionReason: true,
          createdAt: true,
          lastSignInAt: true,
          patients: {
            select: { id: true, createdAt: true, isPublic: true },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { emailVerified: { not: null }, suspendedAt: null } }),
        prisma.user.count({ where: { emailVerified: null, suspendedAt: null } }),
        prisma.user.count({ where: { suspendedAt: { not: null } } }),
        prisma.patient.count(),
        prisma.reading.count(),
        prisma.patientContributor.count({ where: { removedAt: null } }),
        prisma.anonymousProfileEvent.count(),
      ]),
    ]);
    const [
      accountsTotal,
      accountsVerified,
      accountsUnverified,
      accountsSuspended,
      profilesTotal,
      readingsTotal,
      contributorsTotal,
      anonymousProfiles,
    ] = totals;

    const allPatientIds = users.flatMap((user) => user.patients.map((p) => p.id));
    const userIds = users.map((user) => user.id);

    const [readingGroups, pendingGroups, contributorGroups, contributionGroups] =
      await Promise.all([
        allPatientIds.length
          ? prisma.reading.groupBy({
              by: ["patientId"],
              where: { patientId: { in: allPatientIds } },
              _count: { _all: true },
            })
          : Promise.resolve([]),
        allPatientIds.length
          ? prisma.reading.groupBy({
              by: ["patientId"],
              where: { patientId: { in: allPatientIds }, externalStatus: "pending" },
              _count: { _all: true },
            })
          : Promise.resolve([]),
        allPatientIds.length
          ? prisma.patientContributor.groupBy({
              by: ["patientId"],
              where: { patientId: { in: allPatientIds }, removedAt: null },
              _count: { _all: true },
            })
          : Promise.resolve([]),
        userIds.length
          ? prisma.patientContributor.groupBy({
              by: ["userId"],
              where: { userId: { in: userIds }, removedAt: null },
              _count: { _all: true },
            })
          : Promise.resolve([]),
      ]);

    const readingsByPatient = new Map(
      readingGroups.map((group) => [group.patientId, group._count._all]),
    );
    const pendingByPatient = new Map(
      pendingGroups.map((group) => [group.patientId, group._count._all]),
    );
    const contributorsByPatient = new Map(
      contributorGroups.map((group) => [group.patientId, group._count._all]),
    );
    const contributionByUser = new Map(
      contributionGroups.map((group) => [group.userId, group._count._all]),
    );

    const rows: Row[] = users.map((user) => {
      const profiles = user.patients.map((patient) => ({
        id: patient.id,
        createdAt: patient.createdAt.toISOString(),
        readings: readingsByPatient.get(patient.id) ?? 0,
        contributors: contributorsByPatient.get(patient.id) ?? 0,
        pending: pendingByPatient.get(patient.id) ?? 0,
        isPublic: patient.isPublic,
      }));
      return {
        id: user.id,
        email: user.email,
        name: user.name,
        hasPassword: user.hasPassword,
        hasGoogle: Boolean(user.googleId),
        emailVerified: Boolean(user.emailVerified),
        suspended: Boolean(user.suspendedAt),
        suspensionReason: user.suspensionReason,
        createdAt: user.createdAt.toISOString(),
        lastSignInAt: user.lastSignInAt?.toISOString() ?? null,
        profilesCount: profiles.length,
        readingsTotal: profiles.reduce((sum, profile) => sum + profile.readings, 0),
        contributorsTotal: profiles.reduce((sum, profile) => sum + profile.contributors, 0),
        contributesTo: contributionByUser.get(user.id) ?? 0,
        profiles,
      };
    });

    const valueFor = (row: Row): string | number | null => {
      switch (sort) {
        case "email":
          return row.email;
        case "name":
          return row.name?.toLowerCase() ?? null;
        case "lastSignInAt":
          return row.lastSignInAt;
        case "profiles":
          return row.profilesCount;
        case "readings":
          return row.readingsTotal;
        case "contributors":
          return row.contributorsTotal;
        case "contributesTo":
          return row.contributesTo;
        default:
          return row.createdAt;
      }
    };

    rows.sort((a, b) => {
      const va = valueFor(a);
      const vb = valueFor(b);
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      const cmp =
        typeof va === "number" && typeof vb === "number"
          ? va - vb
          : String(va).localeCompare(String(vb));
      return dir === "asc" ? cmp : -cmp;
    });

    const totalRows = rows.length;
    const pageCount = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
    const safePage = Math.min(page, pageCount);
    const pageRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

    return Response.json(
      {
        accounts: pageRows,
        page: safePage,
        pageCount,
        totalRows,
        totals: {
          accounts: accountsTotal,
          verified: accountsVerified,
          unverified: accountsUnverified,
          suspended: accountsSuspended,
          profiles: profilesTotal,
          readings: readingsTotal,
          contributors: contributorsTotal,
          anonymousProfiles,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

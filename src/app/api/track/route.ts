import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import {
  UTM_COOKIE,
  VISIT_SESSION_COOKIE,
  extractUtm,
  hasUtm,
  isBotUserAgent,
  isPrefetchRequest,
  isTrackablePath,
  normalizeReferrer,
  normalizeTrackedPath,
  parseUserAgent,
  parseUtmCookie,
  serializeUtm,
  type UtmValues,
} from "@/lib/analytics-shared";
import {
  createSessionId,
  getAnalyticsSalt,
  hashIp,
  lookupCountry,
} from "@/lib/analytics";
import { readJson } from "@/lib/api";import { trackVisitSchema } from "@/lib/validation";

const UTM_MAX_AGE = 60 * 60 * 24 * 30;
const SESSION_MAX_AGE = 60 * 30;
let warnedMissingSalt = false;

function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return undefined;
}

function isSecureRequest(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwarded) return forwarded === "https";
  return new URL(request.url).protocol === "https:";
}

function cookieHeader(name: string, value: string, maxAge: number, secure: boolean): string {
  return [
    `${name}=${value}`,
    "Path=/",
    `Max-Age=${maxAge}`,
    "HttpOnly",
    "SameSite=Lax",
    secure ? "Secure" : null,
  ]
    .filter(Boolean)
    .join("; ");
}

function toVisitColumns(utm: UtmValues) {
  return {
    utmSource: utm.utm_source ?? null,
    utmMedium: utm.utm_medium ?? null,
    utmCampaign: utm.utm_campaign ?? null,
    utmTerm: utm.utm_term ?? null,
    utmContent: utm.utm_content ?? null,
  };
}

export async function POST(request: Request) {
  try {
    const userAgent = request.headers.get("user-agent");
    if (isBotUserAgent(userAgent) || isPrefetchRequest(request.headers)) {
      return new Response(null, { status: 204 });
    }

    const ip = getClientIp(request.headers);
    const limit = rateLimit(`track:${ip}`, 180, 60_000);
    if (!limit.success) return new Response(null, { status: 204 });

    const data = await readJson(request, trackVisitSchema, 8_000);
    const path = normalizeTrackedPath(data.path);
    if (!isTrackablePath(path)) return new Response(null, { status: 204 });

    const secure = isSecureRequest(request);
    const cookieHeaderValue = request.headers.get("cookie");
    const existingSession = readCookie(cookieHeaderValue, VISIT_SESSION_COOKIE);
    const sessionId = existingSession || createSessionId();
    const isNewSession = !existingSession;
    const urlUtm = extractUtm(data.search);
    const storedUtm = parseUtmCookie(readCookie(cookieHeaderValue, UTM_COOKIE));
    const shouldStoreUtm =
      hasUtm(urlUtm) && (isNewSession || !hasUtm(storedUtm));
    const utm = shouldStoreUtm ? urlUtm : storedUtm;

    const headers = new Headers();
    headers.append(
      "Set-Cookie",
      cookieHeader(VISIT_SESSION_COOKIE, sessionId, SESSION_MAX_AGE, secure),
    );
    if (shouldStoreUtm) {
      headers.append(
        "Set-Cookie",
        cookieHeader(UTM_COOKIE, serializeUtm(urlUtm), UTM_MAX_AGE, secure),
      );
    }

    const salt = getAnalyticsSalt();
    if (!salt) {
      if (!warnedMissingSalt) {
        warnedMissingSalt = true;
        console.warn("[analytics] ANALYTICS_SALT is not set; visits are not stored.");
      }
      return new Response(null, { status: 204, headers });
    }

    const siteHost =
      request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      request.headers.get("host") ||
      new URL(request.url).host;
    const referrer = normalizeReferrer(data.referrer, siteHost);
    const parsedAgent = parseUserAgent(userAgent);
    const session = await auth().catch(() => null);

    await prisma.visit.create({
      data: {
        path,
        locale: data.locale,
        referrer,
        ...toVisitColumns(utm),
        ipHash: hashIp(ip, salt),
        country: lookupCountry(ip),
        deviceType: parsedAgent.deviceType,
        browser: parsedAgent.browser,
        os: parsedAgent.os,
        sessionId,
        isLoggedIn: Boolean(session?.user?.id),
      },
    });

    return new Response(null, { status: 204, headers });
  } catch {
    if (process.env.NODE_ENV !== "test") {
      console.warn("[analytics] Unable to record visit");
    }
    return new Response(null, { status: 204 });
  }
}

import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { isAdminEmail } from "@/lib/admin";
import { getClientIp, peekRateLimit, rateLimit, resetRateLimit } from "@/lib/rate-limit";
import { emailSchema } from "@/lib/validation";
import { getEnv } from "@/lib/env";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { decideGoogleLink } from "@/lib/security/google-linking";
import { isSessionStateValid } from "@/lib/security/session";
import { createUserSession } from "@/lib/security/session-registry";
import { GOOGLE_LINK_COOKIE } from "@/lib/security/google-link-cookie";
import { sendEmailSafe } from "@/lib/email/service";

class SuspendedAccountError extends CredentialsSignin {
  code = "suspended";
}

class CaptchaFailedError extends CredentialsSignin {
  code = "captcha";
}

const credentialsSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(72),
  turnstileToken: z.string().trim().max(4096).optional(),
});

const LOGIN_FAIL_WINDOW_MS = 15 * 60_000;
const LOGIN_FAIL_THRESHOLD = 3;

function googleEnabled(): boolean {
  const env = getEnv();
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function dummyHashCompare(password: string): Promise<boolean> {
  return bcrypt.compare(password, "$2b$12$AN7t0z0BbRpqO2TegBeqjuf2749y0fOZ/cwdjzFJOKC9YvU2gVkGa");
}

interface DbUserForAuth {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  locale: string;
  passwordHash: string;
  hasPassword: boolean;
  emailVerified: Date | null;
  suspendedAt: Date | null;
  sessionVersion: number;
}

const DB_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  image: true,
  locale: true,
  passwordHash: true,
  hasPassword: true,
  emailVerified: true,
  suspendedAt: true,
  sessionVersion: true,
} as const;

/** Random password hash for accounts that must not allow password sign-in. */
async function unusablePasswordHash(): Promise<string> {
  return bcrypt.hash(randomUUID(), 12);
}

async function readGoogleLinkIntent(): Promise<string | null> {
  try {
    const store = await cookies();
    return store.get(GOOGLE_LINK_COOKIE)?.value ?? null;
  } catch {
    return null;
  }
}

async function clearGoogleLinkIntent(): Promise<void> {
  try {
    const store = await cookies();
    store.delete(GOOGLE_LINK_COOKIE);
  } catch {
    // Cookie writes are best-effort in callback contexts.
  }
}

async function readRequestLocale(): Promise<string> {
  try {
    const store = await cookies();
    return store.get("NEXT_LOCALE")?.value === "en" ? "en" : "ar";
  } catch {
    return "ar";
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  session: {
    strategy: "jwt",
    maxAge: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  pages: {
    signIn: "/login",
  },
  providers: [
    ...(googleEnabled()
      ? [
          Google({
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            authorization: { params: { prompt: "select_account" } },
          }),
        ]
      : []),
    Credentials({
      name: "Email and password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        turnstileToken: { label: "Turnstile", type: "text" },
      },
      async authorize(credentials, request) {
        const parsed = credentialsSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const ip = getClientIp(request.headers);
        const ipLimit = rateLimit(`login-ip:${ip}`, 20, LOGIN_FAIL_WINDOW_MS);
        const accountLimit = rateLimit(
          `login-account:${ip}:${parsed.data.email}`,
          10,
          LOGIN_FAIL_WINDOW_MS,
        );
        if (!ipLimit.success || !accountLimit.success) return null;

        const failKey = `login-fail:${ip}`;
        const failCount = peekRateLimit(failKey)?.count ?? 0;
        if (failCount >= LOGIN_FAIL_THRESHOLD) {
          const valid = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
          if (!valid) throw new CaptchaFailedError();
        }

        const user = (await prisma.user.findUnique({
          where: { email: parsed.data.email },
          select: DB_USER_SELECT,
        })) as DbUserForAuth | null;
        if (!user) {
          await dummyHashCompare(parsed.data.password);
          rateLimit(failKey, 10_000, LOGIN_FAIL_WINDOW_MS);
          return null;
        }
        if (!user.hasPassword) {
          await dummyHashCompare(parsed.data.password);
          rateLimit(failKey, 10_000, LOGIN_FAIL_WINDOW_MS);
          return null;
        }
        const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!valid) {
          rateLimit(failKey, 10_000, LOGIN_FAIL_WINDOW_MS);
          return null;
        }
        resetRateLimit(failKey);
        if (user.suspendedAt) throw new SuspendedAccountError();

        await prisma.user
          .update({ where: { id: user.id }, data: { lastSignInAt: new Date() } })
          .catch(() => undefined);

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== "google") return true;
      const email =
        typeof profile?.email === "string" ? profile.email.trim().toLowerCase() : "";
      const sub = typeof profile?.sub === "string" ? profile.sub : "";
      if (!email || !sub) return false;

      const byEmail = await prisma.user.findUnique({
        where: { email },
        select: { id: true, suspendedAt: true, email: true },
      });
      if (byEmail?.suspendedAt) return "/login?error=suspended";

      // A Google identity is bound to exactly one Sukrify account.
      const byGoogle = await prisma.user.findUnique({
        where: { googleId: sub },
        select: { id: true, email: true, suspendedAt: true },
      });
      if (byGoogle) {
        if (byGoogle.email !== email) return false;
        if (byGoogle.suspendedAt) return "/login?error=suspended";
      }

      // "Link Google account" from settings: the Google email must match the
      // signed-in account. The actual link is applied in the jwt callback
      // through the normal verification rules below.
      const linkUserId = await readGoogleLinkIntent();
      if (linkUserId) {
        const current = await prisma.user.findUnique({
          where: { id: linkUserId },
          select: { email: true },
        });
        if (!current || current.email !== email) {
          await clearGoogleLinkIntent();
          return "/settings?google=email_mismatch";
        }
        if (byGoogle && byGoogle.email !== current.email) {
          await clearGoogleLinkIntent();
          return "/settings?google=already_linked";
        }
      }
      return true;
    },
    async jwt({ token, user, account, profile }) {
      if (account?.provider === "google") {
        const email =
          typeof profile?.email === "string" ? profile.email.trim().toLowerCase() : "";
        const sub = typeof profile?.sub === "string" ? profile.sub : "";
        if (!email || !sub) return null;
        const displayName =
          typeof profile?.name === "string" ? profile.name.slice(0, 120) : null;
        const picture =
          typeof (profile as { picture?: unknown })?.picture === "string"
            ? String((profile as { picture?: string }).picture)
            : null;

        const byEmail = (await prisma.user.findUnique({
          where: { email },
          select: {
            ...DB_USER_SELECT,
            googleId: true,
          },
        })) as (DbUserForAuth & { googleId: string | null }) | null;
        if (byEmail?.suspendedAt) return null;
        const decision = decideGoogleLink(byEmail);

        let dbUser: DbUserForAuth;
        if (!byEmail) {
          const locale = await readRequestLocale();
          dbUser = await prisma.user.create({
            data: {
              email,
              name: displayName,
              image: picture,
              locale,
              googleId: sub,
              hasPassword: false,
              passwordHash: await unusablePasswordHash(),
              emailVerified: new Date(),
              lastSignInAt: new Date(),
            },
            select: DB_USER_SELECT,
          });
        } else if (decision === "takeover_unverified") {
          dbUser = await prisma.user.update({
            where: { id: byEmail.id },
            data: {
              googleId: sub,
              emailVerified: new Date(),
              passwordHash: await unusablePasswordHash(),
              hasPassword: false,
              image: byEmail.image ?? picture,
              name: byEmail.name ?? displayName,
              sessionVersion: { increment: 1 },
              lastSignInAt: new Date(),
            },
            select: DB_USER_SELECT,
          });
          await prisma.userSession.updateMany({
            where: { userId: byEmail.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
          void sendEmailSafe((service) =>
            service.sendGoogleTakeoverNotice(byEmail.email, {
              name: byEmail.name,
              locale: byEmail.locale,
            }),
          );
        } else {
          dbUser = await prisma.user.update({
            where: { id: byEmail.id },
            data: {
              googleId: byEmail.googleId ?? sub,
              image: byEmail.image ?? picture,
              name: byEmail.name ?? displayName,
              emailVerified: byEmail.emailVerified ?? new Date(),
              lastSignInAt: new Date(),
            },
            select: DB_USER_SELECT,
          });
        }

        await clearGoogleLinkIntent();
        const sid = await createUserSession(dbUser.id);
        token.userId = dbUser.id;
        token.sv = dbUser.sessionVersion;
        token.sid = sid;
        token.name = dbUser.name;
        token.email = dbUser.email;
        token.picture = dbUser.image;
        token.emailVerifiedBool = Boolean(dbUser.emailVerified);
        token.isAdmin = isAdminEmail(dbUser.email);
        return token;
      }

      if (user?.id) {
        const dbUser = (await prisma.user.findUnique({
          where: { id: user.id },
          select: DB_USER_SELECT,
        })) as DbUserForAuth | null;
        if (!dbUser || dbUser.suspendedAt) return null;
        const sid = await createUserSession(dbUser.id);
        token.userId = dbUser.id;
        token.sv = dbUser.sessionVersion;
        token.sid = sid;
        token.name = dbUser.name;
        token.email = dbUser.email;
        token.picture = dbUser.image;
        token.emailVerifiedBool = Boolean(dbUser.emailVerified);
        token.isAdmin = isAdminEmail(dbUser.email);
        return token;
      }

      // Session refresh: enforce suspension, session version, and per-device
      // revocation on every request.
      if (typeof token.userId !== "string" || !token.userId) return null;
      const dbUser = (await prisma.user.findUnique({
        where: { id: token.userId },
        select: DB_USER_SELECT,
      })) as DbUserForAuth | null;
      if (!dbUser) return null;

      const sid = typeof token.sid === "string" ? token.sid : "";
      let sessionRevoked = false;
      if (sid) {
        const session = await prisma.userSession.findUnique({
          where: { id: sid },
          select: { userId: true, revokedAt: true },
        });
        sessionRevoked =
          !session || Boolean(session.revokedAt) || session.userId !== dbUser.id;
      } else {
        token.sid = await createUserSession(dbUser.id);
      }

      const valid = isSessionStateValid({
        tokenVersion: typeof token.sv === "number" ? token.sv : 0,
        userVersion: dbUser.sessionVersion,
        suspended: Boolean(dbUser.suspendedAt),
        sessionRevoked,
      });
      if (!valid) return null;

      token.emailVerifiedBool = Boolean(dbUser.emailVerified);
      token.isAdmin = isAdminEmail(dbUser.email);
      token.name = dbUser.name;
      token.email = dbUser.email;
      token.picture = dbUser.image;
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = typeof token.userId === "string" ? token.userId : "";
        session.user.isAdmin = Boolean(token.isAdmin) || isAdminEmail(session.user.email);
        session.user.emailConfirmed = Boolean(token.emailVerifiedBool);
        session.user.sessionId = typeof token.sid === "string" ? token.sid : "";
      }
      return session;
    },
  },
  events: {
    async signOut(message) {
      const token =
        message && typeof message === "object" && "token" in message
          ? (message.token as { sid?: unknown } | null)
          : null;
      const sid = token && typeof token.sid === "string" ? token.sid : null;
      if (sid) {
        await prisma.userSession
          .update({ where: { id: sid }, data: { revokedAt: new Date() } })
          .catch(() => undefined);
      }
    },
  },
});

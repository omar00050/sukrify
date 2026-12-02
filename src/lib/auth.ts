import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { isAdminEmail } from "@/lib/admin";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation";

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
    Credentials({
      name: "Email and password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const ip = getClientIp(request.headers);
        const ipLimit = rateLimit(`login-ip:${ip}`, 20, 15 * 60_000);
        const accountLimit = rateLimit(
          `login-account:${ip}:${parsed.data.email}`,
          10,
          15 * 60_000,
        );
        if (!ipLimit.success || !accountLimit.success) return null;

        const user = await prisma.user.findUnique({
          where: { email: parsed.data.email },
        });
        if (!user) {
          await bcrypt.compare(
            parsed.data.password,
            "$2b$12$AN7t0z0BbRpqO2TegBeqjuf2749y0fOZ/cwdjzFJOKC9YvU2gVkGa",
          );
          return null;
        }
        const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!valid) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.userId = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        const userId = typeof token.userId === "string" ? token.userId : token.sub;
        session.user.id = userId ?? "";
        session.user.isAdmin = isAdminEmail(session.user.email);
      }
      return session;
    },
  },
});

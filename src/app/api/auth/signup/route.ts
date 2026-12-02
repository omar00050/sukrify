import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { apiError, enforceRateLimit, handleApiError, readJson } from "@/lib/api";
import { UTM_COOKIE, parseUtmCookie } from "@/lib/analytics-shared";
import { signupSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "signup", 5, 60 * 60_000);
    const data = await readJson(request, signupSchema);
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) return apiError(409, "email_taken");

    const cookieStore = await cookies();
    const utm = parseUtmCookie(cookieStore.get(UTM_COOKIE)?.value);
    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await prisma.user.create({
      data: {
        email: data.email,
        name: data.name || null,
        passwordHash,
        signupUtmSource: utm.utm_source ?? null,
        signupUtmMedium: utm.utm_medium ?? null,
        signupUtmCampaign: utm.utm_campaign ?? null,
        signupUtmTerm: utm.utm_term ?? null,
        signupUtmContent: utm.utm_content ?? null,
      },
      select: { id: true, email: true },
    });
    return Response.json({ user }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

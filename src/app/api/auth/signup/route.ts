import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { apiError, enforceRateLimit, handleApiError, readJson } from "@/lib/api";
import { signupSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "signup", 5, 60 * 60_000);
    const data = await readJson(request, signupSchema);
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) return apiError(409, "email_taken");

    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await prisma.user.create({
      data: {
        email: data.email,
        name: data.name || null,
        passwordHash,
      },
      select: { id: true, email: true },
    });
    return Response.json({ user }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

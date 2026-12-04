import { auth } from "@/lib/auth";
import { handleApiError, readJson } from "@/lib/api";
import { prisma } from "@/lib/db";
import { localeSchema } from "@/lib/validation";
import { LOCALE_COOKIE, LEGACY_LOCALE_COOKIE } from "@/i18n/routing";

export async function POST(request: Request) {
  try {
    const { locale } = await readJson(request, localeSchema);
    const session = await auth();
    if (session?.user?.id) {
      await prisma.user.update({
        where: { id: session.user.id },
        data: { locale },
      });
    }
    const response = Response.json({ locale });
    response.headers.append(
      "Set-Cookie",
      `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`,
    );
    response.headers.append(
      "Set-Cookie",
      `${LEGACY_LOCALE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`,
    );
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}

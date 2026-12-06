import { auth } from "@/lib/auth";
import { isAdminEmail } from "@/lib/admin";
import { ApiError } from "@/lib/api";

export async function requireAdminSession() {
  const session = await auth();
  if (!session?.user?.id || !isAdminEmail(session.user.email)) {
    throw new ApiError(404, "not_found");
  }
  return session.user;
}

import { isEmailConfigured } from "@/lib/email/service";
import { isGoogleConfigured } from "@/lib/google-oauth";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(
    {
      emailEnabled: isEmailConfigured(),
      googleEnabled: isGoogleConfigured(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

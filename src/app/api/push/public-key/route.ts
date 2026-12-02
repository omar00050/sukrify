import { getVapidPublicKey } from "@/lib/push";

export async function GET() {
  const publicKey = getVapidPublicKey();
  return Response.json(
    { enabled: Boolean(publicKey), publicKey: publicKey ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}

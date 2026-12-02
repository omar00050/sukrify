import { handleApiError, readJson, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { pushSubscriptionSchema, pushUnsubscribeSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const { subscription } = await readJson(request, pushSubscriptionSchema);
    await prisma.pushSubscription.upsert({
      where: { endpoint: subscription.endpoint },
      update: {
        userId: user.id,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
      create: {
        userId: user.id,
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
    });
    return Response.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireUser();
    const { endpoint } = await readJson(request, pushUnsubscribeSchema);
    await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: user.id } });
    return Response.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

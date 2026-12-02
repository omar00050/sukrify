import webpush from "web-push";
import { prisma } from "@/lib/db";
import { readingReviewedMessage } from "@/lib/push-messages";

interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

let cached: VapidConfig | null | undefined;

function getVapid(): VapidConfig | null {
  if (cached !== undefined) return cached;
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:admin@example.com";
  if (!publicKey || !privateKey) {
    cached = null;
    return null;
  }
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    cached = { publicKey, privateKey, subject };
  } catch (error) {
    console.error("[push] invalid VAPID configuration", error);
    cached = null;
  }
  return cached;
}

export function getVapidPublicKey(): string | null {
  return getVapid()?.publicKey ?? null;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  lang?: "ar" | "en";
}

export async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
  if (!getVapid()) return;
  const subscriptions = await prisma.pushSubscription.findMany({ where: { userId } });
  await Promise.allSettled(
    subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          JSON.stringify(payload),
          { TTL: 60 * 60 },
        );
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await prisma.pushSubscription
            .delete({ where: { id: subscription.id } })
            .catch(() => undefined);
        } else {
          console.error("[push] delivery failed", statusCode ?? error);
        }
      }
    }),
  );
}

export async function sendPushToUsers(userIds: string[], payload: PushPayload): Promise<void> {
  await Promise.allSettled(userIds.map((userId) => sendPushToUser(userId, payload)));
}

export async function notifyReadingDecision(
  recipientId: string,
  input: {
    patientName: string;
    status: "approved" | "rejected";
    count: number;
    profileUrl: string;
  },
): Promise<void> {
  const recipient = await prisma.user.findUnique({
    where: { id: recipientId },
    select: { locale: true, notifyReadingDecisions: true },
  });
  if (!recipient?.notifyReadingDecisions) return;
  await sendPushToUser(
    recipientId,
    readingReviewedMessage({
      locale: recipient.locale,
      patientName: input.patientName,
      status: input.status,
      count: input.count,
      profileUrl: input.profileUrl,
    }),
  );
}

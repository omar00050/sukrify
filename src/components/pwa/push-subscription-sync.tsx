"use client";

import { useEffect } from "react";
import { syncPushSubscription } from "@/lib/push-client";

export function PushSubscriptionSync() {
  useEffect(() => {
    void syncPushSubscription();
  }, []);
  return null;
}

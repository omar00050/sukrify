const DAY_MS = 24 * 60 * 60_000;
const STALE_DAYS = 90;
const FUTURE_TOLERANCE_MS = 5 * 60_000;

export interface AiDateCheck {
  future: boolean;
  stale: boolean;
  check: boolean;
}

export function evaluateAiDateCheck({
  measuredAt,
  otherDates,
  now = new Date(),
}: {
  measuredAt: Date;
  otherDates: Date[];
  now?: Date;
}): AiDateCheck {
  if (Number.isNaN(measuredAt.getTime())) {
    return { future: false, stale: false, check: false };
  }
  const future = measuredAt.getTime() > now.getTime() + FUTURE_TOLERANCE_MS;
  const validOthers = otherDates.filter((date) => !Number.isNaN(date.getTime()));
  const reference =
    validOthers.length > 0
      ? new Date(Math.max(...validOthers.map((date) => date.getTime())))
      : now;
  const stale = reference.getTime() - measuredAt.getTime() > STALE_DAYS * DAY_MS;
  return { future, stale, check: future || stale };
}

const KL_TIMEZONE = "Asia/Kuala_Lumpur";

const KL_YMD = new Intl.DateTimeFormat("en-CA", {
  timeZone: KL_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const KL_DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: KL_TIMEZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function klDayNumber(date: Date): number | null {
  if (Number.isNaN(date.getTime())) return null;
  const parts = KL_YMD.formatToParts(date);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  if (!year || !month || !day) return null;
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/**
 * Count calendar days between `receivedAt` and `now` in Asia/Kuala_Lumpur.
 */
export function daysSinceReceived(
  receivedAt: string | Date | null | undefined,
  now: Date = new Date()
): number {
  if (!receivedAt) return 0;
  const receivedDate =
    receivedAt instanceof Date ? receivedAt : new Date(receivedAt);
  const startDay = klDayNumber(receivedDate);
  const endDay = klDayNumber(now);
  if (startDay === null || endDay === null) return 0;
  return Math.max(0, endDay - startDay);
}

export function formatDateTime(input: string | Date | null | undefined): string {
  if (!input) return "";
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "";
  return KL_DATE_TIME.format(date);
}

export function formatMoney(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined || amount === "") return "RM 0.00";
  const num = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(num)) return "RM 0.00";
  return `RM ${num.toFixed(2)}`;
}

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

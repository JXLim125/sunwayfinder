import { formatDate } from "@/lib/format";

// A day is a text like "2026-12-21". The counting is in UTC, so the clock of the device never changes a day.

export interface DayLimits {
  min?: string;
  max?: string;
}

const DAY = 86_400_000;
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const toIso = (time: number) => new Date(time).toISOString().slice(0, 10);
const toTime = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
/** Monday is 0. */
const weekday = (iso: string) => (new Date(toTime(iso)).getUTCDay() + 6) % 7;

export function todayInCampus(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
}

function realDay(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? toIso(date.getTime()) : null;
}

/** Reads "21/12/2026", "21-12-26", "21122026", "21 Dec 2026" and "2026-12-21". The day is always before the month. */
export function readDate(typed: string): string | null {
  const text = typed.trim();
  const iso = ISO.exec(text);
  if (iso) return realDay(+iso[1], +iso[2], +iso[3]);
  const parts =
    /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})$/.exec(text) ??
    /^(\d{2})(\d{2})(\d{4})$/.exec(text) ??
    /^(\d{1,2}) ([a-z]{3,9})\.? (\d{4}|\d{2})$/i.exec(text);
  if (!parts) return null;
  const month = Number(parts[2]) || MONTHS.indexOf(parts[2].slice(0, 3).toLowerCase()) + 1;
  const year = Number(parts[3]) + (parts[3].length === 2 ? 2000 : 0);
  return month > 0 ? realDay(year, month, +parts[1]) : null;
}

export function showDate(value: string): string {
  const iso = ISO.exec(value);
  return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : value;
}

/** What is wrong with the value, or "". */
export function dateProblem(value: string, { min, max }: DayLimits): string {
  if (!value.trim()) return "";
  const day = readDate(value);
  if (!day) return `Type the date as day/month/year, for example ${showDate(max ?? todayInCampus())}.`;
  if (max && day > max) return `Choose ${formatDate(max, { includeYear: true })} or an earlier day.`;
  if (min && day < min) return `Choose ${formatDate(min, { includeYear: true })} or a later day.`;
  return "";
}

export function clampDay(day: string, { min, max }: DayLimits): string {
  if (max && day > max) return max;
  if (min && day < min) return min;
  return day;
}

/** The month of `day`, in weeks of seven. A place before the first or after the last day is null. */
export function monthWeeks(day: string): (string | null)[][] {
  const month = day.slice(0, 7);
  const days: (string | null)[] = Array(weekday(`${month}-01`)).fill(null);
  for (let time = toTime(`${month}-01`); toIso(time).startsWith(month); time += DAY) days.push(toIso(time));
  while (days.length % 7) days.push(null);
  return Array.from({ length: days.length / 7 }, (_, week) => days.slice(week * 7, week * 7 + 7));
}

/** Where a key goes from `day`, inside the limits. Null: the key does nothing in a calendar. */
export function moveDay(day: string, key: string, limits: DayLimits): string | null {
  const steps: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -7,
    ArrowDown: 7,
    Home: -weekday(day),
    End: 6 - weekday(day),
  };
  if (key in steps) return clampDay(toIso(toTime(day) + steps[key] * DAY), limits);
  if (key !== "PageUp" && key !== "PageDown") return null;
  const [year, month, date] = day.split("-").map(Number);
  const target = month + (key === "PageUp" ? -1 : 1);
  const lastDate = new Date(Date.UTC(year, target, 0)).getUTCDate();
  return clampDay(toIso(Date.UTC(year, target - 1, Math.min(date, lastDate))), limits);
}

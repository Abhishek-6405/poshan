/**
 * Calendar-day helpers. A "local date" is YYYY-MM-DD in the user's timezone.
 */

import { z } from "zod";

export const DEFAULT_TIMEZONE = "Asia/Kolkata" as const;

const LOCAL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidLocalDate(value: string): boolean {
  if (!LOCAL_DATE_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const LocalDateSchema = z
  .string()
  .trim()
  .refine(isValidLocalDate, "Use a date like 2026-09-28");

function partsIn(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

/** The calendar day an instant falls on in `timeZone`, e.g. 23:30 IST stays on the same day. */
export function localDateOf(instant: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  return partsIn(instant, timeZone).date;
}

/** Hour of day (0–23) of an instant in `timeZone`. */
export function localHourOf(instant: Date, timeZone: string = DEFAULT_TIMEZONE): number {
  return partsIn(instant, timeZone).hour;
}

/** Adds (or subtracts) whole days to a YYYY-MM-DD date. */
export function addDays(localDate: string, days: number): string {
  const date = new Date(`${localDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (to - from). */
export function daysBetween(from: string, to: string): number {
  const ms = new Date(`${to}T00:00:00.000Z`).getTime() - new Date(`${from}T00:00:00.000Z`).getTime();
  return Math.round(ms / 86_400_000);
}

/** Monday of the week containing a YYYY-MM-DD date. */
export function weekStartOf(localDate: string): string {
  const day = new Date(`${localDate}T00:00:00.000Z`).getUTCDay();
  return addDays(localDate, -((day + 6) % 7));
}

// Calendar-day helpers. All dates are plain YYYY-MM-DD strings in factory (Riyadh) time.

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

function toIso(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function dayNumber(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.floor(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}

export function daysBetween(from: string | null, to: string): number | null {
  if (!from) return null;
  return dayNumber(to) - dayNumber(from);
}

/**
 * Parses the date shapes found in the sheet: "20-Oct-2026", "12-Dec" (no year),
 * "2026-12-20 8:47:08" and "20/10/2026". A date without a year is read as its
 * latest occurrence that is not more than 30 days after today.
 */
export function parseSheetDate(raw: string, today: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (iso) return toIso(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const named = /^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*(?:[-/ ](\d{2,4}))?$/.exec(s);
  if (named) {
    const month = MONTHS[(named[2] ?? "").toLowerCase()];
    if (!month) return null;
    const day = Number(named[1]);
    if (named[3]) {
      const y = Number(named[3]);
      return toIso(y < 100 ? 2000 + y : y, month, day);
    }
    const thisYear = Number(today.slice(0, 4));
    const candidate = toIso(thisYear, month, day);
    if (candidate && dayNumber(candidate) - dayNumber(today) <= 30) return candidate;
    return toIso(thisYear - 1, month, day);
  }
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (slash) return toIso(Number(slash[3]), Number(slash[2]), Number(slash[1]));
  return null;
}

function riyadh(now: Date): Date {
  return new Date(now.getTime() + 3 * 3_600_000);
}

export function riyadhToday(now: Date): string {
  const r = riyadh(now);
  return `${r.getUTCFullYear()}-${pad(r.getUTCMonth() + 1)}-${pad(r.getUTCDate())}`;
}

export function riyadhTimestamp(now: Date): string {
  const r = riyadh(now);
  return `${riyadhToday(now)} ${pad(r.getUTCHours())}:${pad(r.getUTCMinutes())}:${pad(r.getUTCSeconds())}`;
}

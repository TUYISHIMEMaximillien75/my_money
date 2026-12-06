export const KIGALI_TIMEZONE = 'Africa/Kigali';

export type FilterPeriod = 'today' | 'week' | 'month' | 'all' | 'custom';

export interface DateRangeBounds {
  start: Date | null;
  endExclusive: Date | null;
  fromDate: string | null;
  toDate: string | null;
}

const WEEKDAY_TO_MONDAY_OFFSET: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateStr(value: string): boolean {
  if (!DATE_RE.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() + 1 === m &&
    dt.getUTCDate() === d
  );
}

export function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function daysBetweenInclusive(fromDate: string, toDate: string): number {
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.max(1, Math.round((toUtc - fromUtc) / 86_400_000) + 1);
}

export function getIsoWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 ? 7 : day; // Mon=1..Sun=7
}

export function getKigaliDateInfo(now: Date = new Date()): {
  dateStr: string;
  daysSinceMonday: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: KIGALI_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  }).formatToParts(now);

  const map = new Map<string, string>();
  for (const part of parts) {
    map.set(part.type, part.value);
  }

  const year = map.get('year')!;
  const month = map.get('month')!;
  const day = map.get('day')!;
  const weekday = map.get('weekday')!;

  return {
    dateStr: `${year}-${month}-${day}`,
    daysSinceMonday: WEEKDAY_TO_MONDAY_OFFSET[weekday] ?? 0,
  };
}

export function getKigaliPeriodBounds(
  period: FilterPeriod,
  customFrom?: string | null,
  customTo?: string | null,
  now: Date = new Date()
): DateRangeBounds {
  if (period === 'all') {
    return {
      start: null,
      endExclusive: null,
      fromDate: null,
      toDate: null,
    };
  }

  const { dateStr: todayStr, daysSinceMonday } = getKigaliDateInfo(now);

  if (period === 'today') {
    const tomorrowStr = shiftDateStr(todayStr, 1);
    return {
      start: new Date(`${todayStr}T00:00:00+02:00`),
      endExclusive: new Date(`${tomorrowStr}T00:00:00+02:00`),
      fromDate: todayStr,
      toDate: todayStr,
    };
  }

  if (period === 'week') {
    const mondayStr = shiftDateStr(todayStr, -daysSinceMonday);
    const sundayStr = shiftDateStr(mondayStr, 6);
    const nextMondayStr = shiftDateStr(mondayStr, 7);
    return {
      start: new Date(`${mondayStr}T00:00:00+02:00`),
      endExclusive: new Date(`${nextMondayStr}T00:00:00+02:00`),
      fromDate: mondayStr,
      toDate: sundayStr,
    };
  }

  if (period === 'month') {
    const year = Number(todayStr.slice(0, 4));
    const month = Number(todayStr.slice(5, 7));
    const monthStartStr = `${todayStr.slice(0, 7)}-01`;
    const nextYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextMonthStartStr = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;
    const monthEndStr = shiftDateStr(nextMonthStartStr, -1);
    return {
      start: new Date(`${monthStartStr}T00:00:00+02:00`),
      endExclusive: new Date(`${nextMonthStartStr}T00:00:00+02:00`),
      fromDate: monthStartStr,
      toDate: monthEndStr,
    };
  }

  // Custom range
  const from = customFrom && isValidDateStr(customFrom) ? customFrom : todayStr;
  const to = customTo && isValidDateStr(customTo) ? customTo : from;
  const normalizedFrom = from <= to ? from : to;
  const normalizedTo = from <= to ? to : from;
  const dayAfterTo = shiftDateStr(normalizedTo, 1);

  return {
    start: new Date(`${normalizedFrom}T00:00:00+02:00`),
    endExclusive: new Date(`${dayAfterTo}T00:00:00+02:00`),
    fromDate: normalizedFrom,
    toDate: normalizedTo,
  };
}

export function formatKigaliDate(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: KIGALI_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatKigaliTime(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: KIGALI_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function getKigaliDateKey(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return getKigaliDateInfo(date).dateStr;
}

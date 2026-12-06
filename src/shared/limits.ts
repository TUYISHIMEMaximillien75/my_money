import {
  daysBetweenInclusive,
  formatKigaliDate,
  getIsoWeekday,
  getKigaliDateInfo,
  shiftDateStr,
} from './timezone.js';
import type {
  LimitAlertStatus,
  LimitBreakdownDTO,
  LimitPeriod,
  WeekSliceBreakdown,
} from './types.js';

export function evaluateLimitStatus(
  spentAmount: number,
  amountLimit: number,
  warningPercent: number
): {
  spentAmount: number;
  remainingAmount: number;
  overAmount: number;
  percentUsed: number;
  status: LimitAlertStatus;
} {
  const spentCents = Math.max(0, Math.round(spentAmount * 100));
  const limitCents = Math.max(1, Math.round(amountLimit * 100));
  const remainingCents = Math.max(0, limitCents - spentCents);
  const overCents = Math.max(0, spentCents - limitCents);
  const percentUsed = Math.round((spentCents / limitCents) * 1000) / 10;

  let status: LimitAlertStatus = 'ok';
  if (spentCents >= limitCents) {
    status = 'exceeded';
  } else if (percentUsed >= warningPercent) {
    status = 'warning';
  }

  return {
    spentAmount: spentCents / 100,
    remainingAmount: remainingCents / 100,
    overAmount: overCents / 100,
    percentUsed,
    status,
  };
}

export function getLimitPeriodLabel(
  period: LimitPeriod,
  fromDate: string | null,
  toDate: string | null
): string {
  switch (period) {
    case 'today':
      return 'Daily Limit';
    case 'week':
      return 'Weekly Limit';
    case 'month':
      return 'Monthly Limit';
    case 'custom':
      if (fromDate && toDate) {
        return fromDate === toDate ? `Limit (${fromDate})` : `${fromDate} – ${toDate}`;
      }
      return 'Custom Limit';
  }
}

function formatShortDayRange(fromDate: string, toDate: string): string {
  const startLabel = formatKigaliDate(`${fromDate}T12:00:00+02:00`).replace(/\s+\d{4}$/, '');
  const endLabel = formatKigaliDate(`${toDate}T12:00:00+02:00`).replace(/\s+\d{4}$/, '');
  return fromDate === toDate ? startLabel : `${startLabel} – ${endLabel}`;
}

export function computeLimitBreakdown(
  period: LimitPeriod,
  amountLimit: number,
  fromDate: string | null,
  toDate: string | null,
  spentByDate: Map<string, number>,
  todayDateStr: string = getKigaliDateInfo().dateStr
): LimitBreakdownDTO {
  const start = fromDate ?? todayDateStr;
  const end = toDate ?? start;
  const daysCount = period === 'today' ? 1 : daysBetweenInclusive(start, end);
  const weeksCount = Math.round((daysCount / 7) * 10) / 10;

  const limitCents = Math.round(amountLimit * 100);
  const dailyCents = Math.round(limitCents / daysCount);
  const dailyAllowance = dailyCents / 100;

  const weeklyAllowance =
    period === 'today'
      ? null
      : period === 'week'
        ? amountLimit
        : daysCount >= 7
          ? Math.round((limitCents / (daysCount / 7))) / 100
          : null;

  const todaySpent = Math.round((spentByDate.get(todayDateStr) ?? 0) * 100) / 100;
  const todayRemaining = Math.max(
    0,
    Math.round((dailyAllowance - todaySpent) * 100) / 100
  );
  const todayOverspend = Math.max(
    0,
    Math.round((todaySpent - dailyAllowance) * 100) / 100
  );

  // Build Monday-Sunday calendar week slices for Month and multi-day Custom ranges
  const weekSlices: WeekSliceBreakdown[] = [];
  if (period === 'month' || (period === 'custom' && daysCount > 7)) {
    let cursor = start;
    let weekIdx = 1;
    while (cursor <= end) {
      const isoDay = getIsoWeekday(cursor); // 1=Mon..7=Sun
      const daysToSunday = 7 - isoDay;
      const candidateEnd = shiftDateStr(cursor, daysToSunday);
      const sliceEnd = candidateEnd <= end ? candidateEnd : end;
      const sliceDays = daysBetweenInclusive(cursor, sliceEnd);

      let sliceSpentCents = 0;
      let d = cursor;
      while (d <= sliceEnd) {
        sliceSpentCents += Math.round((spentByDate.get(d) ?? 0) * 100);
        d = shiftDateStr(d, 1);
      }

      const allocatedCents = Math.round((limitCents * sliceDays) / daysCount);
      weekSlices.push({
        label: `Week ${weekIdx} (${formatShortDayRange(cursor, sliceEnd)})`,
        fromDate: cursor,
        toDate: sliceEnd,
        daysCount: sliceDays,
        allocatedAmount: allocatedCents / 100,
        spentAmount: sliceSpentCents / 100,
      });

      cursor = shiftDateStr(sliceEnd, 1);
      weekIdx += 1;
    }
  }

  return {
    daysCount,
    weeksCount,
    dailyAllowance,
    weeklyAllowance,
    todaySpent,
    todayRemaining,
    todayOverspend,
    weekSlices,
  };
}

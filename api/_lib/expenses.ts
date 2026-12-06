import type { ExpenseRow } from '../../src/db/schema.js';
import type { ExpenseDTO, ExpenseSummaryDTO } from '../../src/shared/types.js';

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function serializeExpense(row: ExpenseRow): ExpenseDTO {
  return {
    id: row.id,
    amount: Math.round(Number(row.amount) * 100) / 100,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}

export function computeSummary(items: ExpenseDTO[]): ExpenseSummaryDTO {
  const count = items.length;
  if (count === 0) {
    return {
      totalAmount: 0,
      count: 0,
      averageAmount: 0,
    };
  }

  let totalCents = 0;
  for (const item of items) {
    totalCents += Math.round(item.amount * 100);
  }

  return {
    totalAmount: totalCents / 100,
    count,
    averageAmount: Math.round(totalCents / count) / 100,
  };
}

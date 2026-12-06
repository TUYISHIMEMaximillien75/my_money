export function parseAmountValue(raw: string | number): number {
  if (typeof raw === 'number') {
    return raw;
  }
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) {
    return Number.NaN;
  }
  return Number(cleaned);
}

export function formatRwf(rawAmount: number | string): string {
  const value = parseAmountValue(rawAmount);
  if (!Number.isFinite(value)) {
    return '0 RWF';
  }

  const rounded = Math.round(value * 100) / 100;
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 1e-9;

  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: isWhole ? 0 : 2,
  }).format(isWhole ? Math.round(rounded) : rounded);

  return `${formatted} RWF`;
}

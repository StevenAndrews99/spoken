/**
 * Money, as an integer number of minor units (cents).
 *
 * JavaScript has no decimal type, and using `number` for currency reintroduces
 * exactly the rounding errors the Swift version avoided with `Decimal`.
 * Integer cents keeps addition and multiplication by a quantity exact, and
 * confines rounding to the one place it is unavoidable: dividing a yearly
 * figure into months.
 *
 * A `number` holds cents exactly up to 2^53, which is about 90 trillion
 * dollars - comfortably beyond any personal budget.
 */
export type Money = number;

export const ZERO: Money = 0;

/** Builds cents from a whole-unit amount, e.g. `dollars(19.99)`. */
export function dollars(amount: number): Money {
  return Math.round(amount * 100);
}

export function toDecimalString(cents: Money): string {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  const whole = Math.floor(absolute / 100);
  const fraction = absolute % 100;
  return `${sign}${whole}.${fraction.toString().padStart(2, '0')}`;
}

/**
 * Parses a typed amount into cents without going through a float where it
 * matters. Accepts "1,299.50", "1299.5", "1299", ".5" and blank.
 */
export function parseMoney(text: string): Money {
  const cleaned = text.replace(/[\s,]/g, '').replace(/[^0-9.\-]/g, '');
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return 0;

  const negative = cleaned.startsWith('-');
  const digits = negative ? cleaned.slice(1) : cleaned;
  const [whole = '0', fraction = ''] = digits.split('.');

  const wholeCents = (Number.parseInt(whole, 10) || 0) * 100;
  // Take two decimal places, rounding the third rather than truncating it.
  const padded = `${fraction}00`.slice(0, 3);
  const fractionCents = Math.round(Number.parseInt(padded, 10) / 10) || 0;

  const total = wholeCents + fractionCents;
  return negative ? -total : total;
}

/** Divides cents, rounding half away from zero so displayed figures add up. */
export function divideMoney(cents: Money, divisor: number): Money {
  if (divisor === 0) return 0;
  const value = cents / divisor;
  return value < 0 ? -Math.round(-value) : Math.round(value);
}

export function formatMoney(cents: Money, currency = 'USD', fractionDigits = 2): string {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(cents / 100);
}

/** Whole-unit form for totals and headline figures. */
export function formatMoneyRounded(cents: Money, currency = 'USD'): string {
  return formatMoney(cents, currency, 0);
}

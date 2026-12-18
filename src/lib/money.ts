/**
 * Money is always an integer number of paise (1 rupee = 100 paise).
 * Never store or calculate money with floating-point rupees.
 */

export type Paise = number;

export function assertPaise(value: number): asserts value is Paise {
  if (!Number.isSafeInteger(value)) {
    throw new TypeError(`Money must be an integer number of paise, got ${value}`);
  }
}

export function rupeesToPaise(rupees: number): Paise {
  const paise = Math.round(rupees * 100);
  assertPaise(paise);
  return paise;
}

const formatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** 12345 → "₹123.45", 50000 → "₹500" */
export function formatPaise(paise: Paise): string {
  assertPaise(paise);
  return formatter.format(paise / 100);
}

export function sumPaise(values: readonly Paise[]): Paise {
  return values.reduce((total, value) => {
    assertPaise(value);
    return total + value;
  }, 0);
}

import { mulDiv, sum } from "@handijitcom/decimal";
import { addDays } from "@handijitcom/date";

import type { CurrencyAmount } from "../types/model";

/** The whole of a `Pct2` rate: %100. */
const PCT2_WHOLE = 10_000;

/**
 * The day a deferred opportunity is taken up again: `leadDays` calendar days before its
 * application period begins (`2027-04-01` with 30 days is `2027-03-02`). Zero days: the day the
 * period begins.
 */
const reopenDateOf = (periodStart: string, leadDays: number): string =>
  addDays(periodStart, -leadDays);

/**
 * `part` of `whole` as a `Pct2` rate (1 = %0,01), rounded half away from zero once (ORTAK §4):
 * 1 of 3 is `3333`, 2 of 3 is `6667`. Null when `whole` is 0, so an empty group shows no rate
 * instead of %0.
 */
const ratePct2 = (part: number, whole: number): number | null =>
  whole === 0 ? null : mulDiv(part, PCT2_WHOLE, whole);

/** Amounts added up per currency (`@handijitcom/decimal`'s `sum`), in currency order. */
const totalsByCurrency = (
  amounts: readonly CurrencyAmount[]
): CurrencyAmount[] => {
  const byCurrency = new Map<string, number[]>();
  for (const { currency, amount } of amounts) {
    const list = byCurrency.get(currency) ?? [];
    list.push(amount);
    byCurrency.set(currency, list);
  }
  return [...byCurrency.keys()].sort().map((currency) => ({
    currency,
    amount: sum(byCurrency.get(currency) as number[]),
  }));
};

export { ratePct2, reopenDateOf, totalsByCurrency };

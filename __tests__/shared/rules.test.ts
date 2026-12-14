import { describe, expect, test } from "vitest";

import { ratePct2, reopenDateOf, totalsByCurrency } from "../../lib/index";

describe("reopenDateOf", () => {
  test("counts calendar days back from the period's first day", () => {
    expect(reopenDateOf("2027-04-01", 30)).toBe("2027-03-02");
    expect(reopenDateOf("2027-04-01", 0)).toBe("2027-04-01");
    // Across a year, a leap day and a non-leap February.
    expect(reopenDateOf("2027-01-15", 30)).toBe("2026-12-16");
    expect(reopenDateOf("2028-03-01", 1)).toBe("2028-02-29");
    expect(reopenDateOf("2027-03-01", 1)).toBe("2027-02-28");
    expect(reopenDateOf("2028-03-30", 30)).toBe("2028-02-29");
    expect(reopenDateOf("2027-04-01", 3650)).toBe("2017-04-03");
  });
});

describe("ratePct2", () => {
  test("a part of a whole in hundredths of a percent, rounded half away from zero once", () => {
    expect(ratePct2(0, 0)).toBeNull();
    expect(ratePct2(0, 5)).toBe(0);
    expect(ratePct2(5, 5)).toBe(10_000);
    expect(ratePct2(1, 3)).toBe(3333);
    expect(ratePct2(2, 3)).toBe(6667);
    expect(ratePct2(1, 8)).toBe(1250);
    // Exactly half a hundredth: up.
    expect(ratePct2(1, 20_000)).toBe(1);
    expect(ratePct2(1, 20_001)).toBe(0);
    expect(ratePct2(2, 7)).toBe(2857);
  });
});

describe("totalsByCurrency", () => {
  test("adds the amounts per currency, in currency order", () => {
    expect(totalsByCurrency([])).toEqual([]);
    expect(
      totalsByCurrency([
        { currency: "TRY", amount: 100 },
        { currency: "EUR", amount: 5 },
        { currency: "TRY", amount: 250 },
        { currency: "HAS-G", amount: 12_345 },
      ])
    ).toEqual([
      { currency: "EUR", amount: 5 },
      { currency: "HAS-G", amount: 12_345 },
      { currency: "TRY", amount: 350 },
    ]);
  });

  test("a total past the safe integers is refused, never rounded", () => {
    expect(() =>
      totalsByCurrency([
        { currency: "TRY", amount: Number.MAX_SAFE_INTEGER },
        { currency: "TRY", amount: 1 },
      ])
    ).toThrow(RangeError);
  });
});

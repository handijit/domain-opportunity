import { describe, expect, test } from "vitest";

import { ALI, createWorld, fieldsOf, fromRequest } from "../support/world";
import type { World } from "../support/world";

/**
 * November's pipeline: three from requests (one won at 125 000,00 TL, one lost for price, one
 * open), two from contract renewals (one won in euros, one deferred), a project from an object's
 * age lost for delivery, and one lost outside this package. One opened in October, one removed.
 */
const seed = (world: World) => {
  const { service, cases, setDay } = world;
  setDay("2026-10-31");
  const october = service.opportunities.save(fromRequest());
  service.opportunities.markLost(october.id, { reason: "price" });
  setDay("2026-11-02");
  const won = service.opportunities.save(fromRequest());
  service.opportunities.win(won.id);
  const lost = service.opportunities.save(
    fromRequest({ ownerUserId: "mehmet", expectedAmount: 2_000_000 })
  );
  service.opportunities.markLost(lost.id, { reason: "price" });
  service.opportunities.save(fromRequest({ expectedAmount: null }));
  const euro = service.opportunities.save(
    fromRequest({
      source: "contract_renewal",
      currency: "EUR",
      expectedAmount: 300_000,
    })
  );
  service.opportunities.win(euro.id);
  const deferred = service.opportunities.save(
    fromRequest({ source: "contract_renewal" })
  );
  service.opportunities.defer(deferred.id, {
    period: "2027",
    periodStart: "2027-04-01",
  });
  const applicant = service.opportunities.save({
    type: "project",
    party: ALI,
    source: "object_age",
    ownerUserId: "mehmet",
  });
  service.opportunities.markLost(applicant.id, { reason: "delivery" });
  const outside = service.opportunities.save(
    fromRequest({ expectedAmount: 100 })
  );
  cases.files.move(outside.fileId, "vazgecti", { reason: "Elle" });
  const removed = service.opportunities.save(fromRequest());
  service.opportunities.remove(removed.id, removed.version);
  setDay("2026-12-05");
  const december = service.opportunities.save(fromRequest());
  service.opportunities.markLost(december.id, { reason: "delivery" });
};

describe("reports.conversion", () => {
  test("by source: counts, win and conversion rates, won and expected amounts per currency", () => {
    const world = createWorld({
      start: Date.parse("2026-09-01T07:00:00.000Z"),
    });
    seed(world);
    const report = world.service.reports.conversion({
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(report.by).toEqual(["source"]);
    expect(report.rows).toEqual([
      {
        key: { source: "request" },
        total: 4,
        open: 1,
        onHold: 0,
        won: 1,
        lost: 2,
        winRatePct2: 3333,
        conversionPct2: 2500,
        wonAmounts: [{ currency: "TRY", amount: 12_500_000 }],
        expectedAmounts: [{ currency: "TRY", amount: 14_500_100 }],
      },
      {
        key: { source: "contract_renewal" },
        total: 2,
        open: 0,
        onHold: 1,
        won: 1,
        lost: 0,
        winRatePct2: 10_000,
        conversionPct2: 5000,
        wonAmounts: [{ currency: "EUR", amount: 300_000 }],
        expectedAmounts: [
          { currency: "EUR", amount: 300_000 },
          { currency: "TRY", amount: 12_500_000 },
        ],
      },
      {
        key: { source: "object_age" },
        total: 1,
        open: 0,
        onHold: 0,
        won: 0,
        lost: 1,
        winRatePct2: 0,
        conversionPct2: 0,
        wonAmounts: [],
        expectedAmounts: [],
      },
    ]);
    expect(report.totals).toMatchObject({
      total: 7,
      won: 2,
      lost: 3,
      winRatePct2: 4000,
      conversionPct2: 2857,
    });
  });

  test("by source and owner, by owner (nobody too), by type, or one total row", () => {
    const world = createWorld({
      start: Date.parse("2026-09-01T07:00:00.000Z"),
    });
    seed(world);
    const period = { from: "2026-11-01", to: "2026-11-30" };
    expect(
      world.service.reports
        .conversion({ ...period, by: ["source", "owner"] })
        .rows.map((row) => [row.key, row.total])
    ).toEqual([
      [{ source: "request", owner: "ayse" }, 3],
      [{ source: "contract_renewal", owner: "ayse" }, 2],
      [{ source: "object_age", owner: "mehmet" }, 1],
      [{ source: "request", owner: "mehmet" }, 1],
    ]);
    expect(
      world.service.reports
        .conversion({ ...period, by: ["owner"] })
        .rows.map((row) => [row.key, row.total])
    ).toEqual([
      [{ owner: "ayse" }, 5],
      [{ owner: "mehmet" }, 2],
    ]);
    world.service.opportunities.save({
      type: "project",
      party: ALI,
      source: "field_observation",
    });
    expect(
      world.service.reports
        .conversion({
          ...period,
          to: "2026-12-31",
          by: ["type", "owner"],
          type: "project",
        })
        .rows.map((row) => [row.key, row.total])
    ).toEqual([
      [{ type: "project", owner: "mehmet" }, 1],
      [{ type: "project", owner: null }, 1],
    ]);
    const single = world.service.reports.conversion({ ...period, by: [] });
    expect(single.rows).toHaveLength(1);
    expect(single.rows[0]?.key).toEqual({});
  });

  test("an empty period has no rows and no rates", () => {
    const world = createWorld({
      start: Date.parse("2026-09-01T07:00:00.000Z"),
    });
    const report = world.service.reports.conversion({
      from: "2025-01-01",
      to: "2025-01-31",
    });
    expect(report.rows).toEqual([]);
    expect(report.totals).toEqual({
      total: 0,
      open: 0,
      onHold: 0,
      won: 0,
      lost: 0,
      winRatePct2: null,
      conversionPct2: null,
      wonAmounts: [],
      expectedAmounts: [],
    });
  });

  test("refuses a period that ends before it begins, missing days and unknown dimensions", () => {
    const world = createWorld({
      start: Date.parse("2026-09-01T07:00:00.000Z"),
    });
    expect(
      fieldsOf(() =>
        world.service.reports.conversion({
          from: "2026-11-30",
          to: "2026-11-01",
        })
      )
    ).toEqual({ to: "Bitiş tarihi başlangıçtan önce olamaz." });
    expect(
      fieldsOf(() => world.service.reports.conversion({} as never))
    ).toEqual({ from: "Bu alan zorunlu.", to: "Bu alan zorunlu." });
    expect(
      fieldsOf(() =>
        world.service.reports.conversion({
          from: "x",
          to: "2026-11-01",
          by: ["colour"],
        } as never)
      )
    ).toEqual({
      by: "Geçerli bir kırılım seçin (kaynak, sorumlu, tür).",
      from: "Tarihi YYYY-AA-GG biçiminde girin.",
    });
    expect(
      fieldsOf(() =>
        world.service.reports.conversion({
          from: "2026-11-01",
          to: "x",
          by: ["source", "source"],
        })
      )
    ).toMatchObject({ by: expect.any(String), to: expect.any(String) });
    expect(
      fieldsOf(() =>
        world.service.reports.conversion({
          from: "2026-11-01",
          to: "2026-11-02",
          by: "source",
        } as never)
      )
    ).toMatchObject({ by: expect.any(String) });
  });
});

describe("reports.lost", () => {
  test("the ones lost in the period by reason, the largest first, the ones without a reason too", () => {
    const world = createWorld({
      start: Date.parse("2026-09-01T07:00:00.000Z"),
    });
    seed(world);
    const report = world.service.reports.lost({
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(report.total).toBe(3);
    expect(report.rows).toEqual([
      {
        reason: null,
        count: 1,
        sharePct2: 3333,
        amounts: [{ currency: "TRY", amount: 100 }],
      },
      {
        reason: { code: "price", label: "Fiyat" },
        count: 1,
        sharePct2: 3333,
        amounts: [{ currency: "TRY", amount: 2_000_000 }],
      },
      {
        reason: { code: "delivery", label: "Teslim süresi" },
        count: 1,
        sharePct2: 3333,
        amounts: [],
      },
    ]);
    const autumn = world.service.reports.lost({
      from: "2026-10-01",
      to: "2026-12-31",
      type: "sales",
    });
    expect(
      autumn.rows.map((row) => [
        row.reason?.code ?? null,
        row.count,
        row.sharePct2,
      ])
    ).toEqual([
      ["price", 2, 5000],
      [null, 1, 2500],
      ["delivery", 1, 2500],
    ]);
  });
});

import { describe, expect, test } from "vitest";

import {
  createWorld,
  fieldsOf,
  fromRequest,
  refusal,
  WORK_ORDER,
} from "../support/world";

describe("the won amount (ciro)", () => {
  test("is the win's amount in its currency, the opportunity's by default", () => {
    const { service } = createWorld();
    const a = service.opportunities.save(fromRequest());
    expect(
      service.opportunities.win(a.id, { amount: 9_000_000, currency: "EUR" })
    ).toMatchObject({ wonAmount: 9_000_000, wonCurrency: "EUR" });
    const b = service.opportunities.save(fromRequest({ currency: "USD" }));
    expect(
      service.opportunities.win(b.id, { amount: 100, target: WORK_ORDER })
    ).toMatchObject({ wonAmount: 100, wonCurrency: "USD" });
  });

  test("is none when nothing was expected, and a currency asks for its amount", () => {
    const { service } = createWorld();
    const a = service.opportunities.save(fromRequest({ expectedAmount: null }));
    expect(
      fieldsOf(() => service.opportunities.win(a.id, { currency: "EUR" }))
    ).toEqual({ amount: "Bu alan zorunlu." });
    expect(service.opportunities.win(a.id)).toMatchObject({
      state: "done",
      wonAmount: null,
      wonCurrency: null,
    });
  });

  test("is cleared when the opportunity leaves the done state", () => {
    const { service } = createWorld();
    const a = service.opportunities.save(fromRequest());
    service.opportunities.move(a.id, "kazanildi");
    expect(service.opportunities.get(a.id)).toMatchObject({
      wonAmount: 12_500_000,
      wonCurrency: "TRY",
    });
    expect(
      service.opportunities.move(a.id, "yeni", {
        reason: "Yeniden görüşülüyor",
      })
    ).toMatchObject({ state: "open", wonAmount: null, wonCurrency: null });
  });

  test("a win outside this package counts the expected amount in the report", () => {
    const { service, cases } = createWorld();
    const a = service.opportunities.save(fromRequest());
    cases.files.convert(a.fileId);
    expect(
      service.reports.conversion({ from: "2026-11-01", to: "2026-11-30" })
        .totals.wonAmounts
    ).toEqual([{ currency: "TRY", amount: 12_500_000 }]);
  });
});

describe("a deferral", () => {
  test("still waiting is given up when the opportunity leaves its on-hold stages by hand", () => {
    const { service } = createWorld();
    const a = service.opportunities.save(fromRequest());
    service.opportunities.defer(a.id, {
      period: "2027",
      periodStart: "2027-04-01",
    });
    expect(service.opportunities.move(a.id, "teklif").deferral).toBeNull();
    expect(
      service.opportunities.reopenDue({ today: "2027-03-02" }).reopened
    ).toEqual([]);
  });
});

describe("the file changed outside this package", () => {
  test("a file removed on its own refuses the opportunity's steps", () => {
    const { service, cases } = createWorld();
    const a = service.opportunities.save(fromRequest());
    cases.files.remove(a.fileId, 1);
    expect(
      refusal(() =>
        service.opportunities.defer(a.id, {
          period: "2027",
          periodStart: "2027-04-01",
        })
      ).details
    ).toEqual({ reason: "notFound" });
  });

  test("a party cleared on the file reads as none", () => {
    const { service, cases } = createWorld();
    const a = service.opportunities.save(fromRequest());
    cases.files.save({ id: a.fileId, version: 1, party: null });
    expect(service.opportunities.get(a.id)?.party).toBeNull();
  });
});

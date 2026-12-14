import { describe, expect, test } from "vitest";

import {
  ALI,
  BETA,
  createWorld,
  fieldsOf,
  fromRequest,
  LIFT,
  WORK_ORDER,
} from "../support/world";
import type { World } from "../support/world";

/** Five opportunities across the filters, oldest first. */
const seed = (world: World) => {
  const { service, setDay } = world;
  setDay("2026-10-01");
  const a = service.opportunities.save(
    fromRequest({ decisionDate: "2026-12-01" })
  );
  setDay("2026-10-15");
  const b = service.opportunities.save(
    fromRequest({
      party: BETA,
      ownerUserId: "mehmet",
      source: "service_record",
      origin: WORK_ORDER,
      object: LIFT,
      expectedAmount: 50_000_000,
      decisionDate: "2026-11-01",
      note: "Site yöneticisi Kaya",
    })
  );
  setDay("2026-11-01");
  const c = service.opportunities.save(
    fromRequest({ ownerUserId: null, expectedAmount: null, title: "Kabin" })
  );
  setDay("2026-11-10");
  const d = service.opportunities.save({
    type: "project",
    party: ALI,
    source: "object_age",
  });
  const e = service.opportunities.save(fromRequest({ expectedAmount: 1 }));
  service.opportunities.recordContact(a.id, "2026-11-05T10:00:00.000Z");
  service.opportunities.recordContact(b.id, "2026-11-08T10:00:00.000Z");
  service.opportunities.move(b.id, "teklif");
  service.opportunities.markLost(e.id, { reason: "price" });
  service.opportunities.defer(c.id, {
    period: "2027",
    periodStart: "2027-03-01",
  });
  return { a, b, c, d, e };
};

const ids = (
  world: World,
  query: Parameters<World["service"]["opportunities"]["list"]>[0]
) => world.service.opportunities.list(query).items.map((each) => each.id);

describe("opportunities.list", () => {
  test("newest first by default, with the total", () => {
    const world = createWorld({
      start: Date.parse("2026-09-01T07:00:00.000Z"),
    });
    const { a, b, c, d, e } = seed(world);
    const page = world.service.opportunities.list();
    expect(page.total).toBe(5);
    expect(page.items.map((each) => each.id)).toEqual([
      e.id,
      d.id,
      c.id,
      b.id,
      a.id,
    ]);
    expect(ids(world, { limit: 2, offset: 1 })).toEqual([d.id, c.id]);
  });

  test("filters by type, state, stage, source, owner and records", () => {
    const world = createWorld({
      start: Date.parse("2026-09-01T07:00:00.000Z"),
    });
    const { b, c, d, e } = seed(world);
    expect(ids(world, { type: "project" })).toEqual([d.id]);
    expect(ids(world, { state: "on_hold" })).toEqual([c.id]);
    expect(ids(world, { state: "cancelled" })).toEqual([e.id]);
    expect(ids(world, { stage: "teklif" })).toEqual([b.id]);
    expect(ids(world, { source: "service_record" })).toEqual([b.id]);
    expect(ids(world, { ownerUserId: "mehmet" })).toEqual([b.id]);
    expect(ids(world, { ownerUserId: null })).toEqual([d.id, c.id]);
    expect(ids(world, { party: BETA })).toEqual([b.id]);
    expect(ids(world, { origin: WORK_ORDER })).toEqual([b.id]);
    expect(ids(world, { object: LIFT })).toEqual([b.id]);
    expect(ids(world, { party: null as never })).toHaveLength(5);
  });

  test("filters by the opening, decision and reopening days (the period, a passed decision day, the deferral calendar)", () => {
    const world = createWorld({
      start: Date.parse("2026-09-01T07:00:00.000Z"),
    });
    const { a, b, c } = seed(world);
    expect(
      ids(world, { openedFrom: "2026-10-01", openedTo: "2026-10-31" })
    ).toEqual([b.id, a.id]);
    expect(
      ids(world, { openedFrom: "2026-11-01", openedTo: "2026-11-01" })
    ).toEqual([c.id]);
    expect(ids(world, { state: "open", decisionTo: "2026-11-13" })).toEqual([
      b.id,
    ]);
    expect(ids(world, { decisionFrom: "2026-11-02" })).toEqual([a.id]);
    expect(
      ids(world, { reopenFrom: "2027-01-30", reopenTo: "2027-01-30" })
    ).toEqual([c.id]);
    expect(ids(world, { openedFrom: null as never })).toHaveLength(5);
  });

  test("finds words in the file's title and party and in the opportunity's own fields", () => {
    const world = createWorld({
      start: Date.parse("2026-09-01T07:00:00.000Z"),
    });
    const { b, c, d } = seed(world);
    expect(ids(world, { search: "kabin" })).toEqual([c.id]);
    expect(ids(world, { search: "beta site" })).toEqual([b.id]);
    expect(ids(world, { search: "kaya yöneticisi" })).toEqual([b.id]);
    expect(ids(world, { search: "object ali" })).toEqual([d.id]);
    expect(ids(world, { search: "  " })).toHaveLength(5);
  });

  test("sorts by the decision day, the amount, the last contact and the reopening day, empty ones last", () => {
    const world = createWorld({
      start: Date.parse("2026-09-01T07:00:00.000Z"),
    });
    const { a, b, c, d, e } = seed(world);
    expect(ids(world, { sort: "decisionDate" })).toEqual([
      b.id,
      a.id,
      c.id,
      d.id,
      e.id,
    ]);
    expect(ids(world, { sort: "expectedAmount" })).toEqual([
      b.id,
      a.id,
      e.id,
      c.id,
      d.id,
    ]);
    expect(ids(world, { sort: "lastContact" })).toEqual([
      b.id,
      a.id,
      c.id,
      d.id,
      e.id,
    ]);
    expect(ids(world, { sort: "reopenDate" })).toEqual([
      c.id,
      a.id,
      b.id,
      d.id,
      e.id,
    ]);
    expect(ids(world, { sort: "newest" })).toEqual([
      e.id,
      d.id,
      c.id,
      b.id,
      a.id,
    ]);
  });

  test("refuses unknown filters and values", () => {
    const world = createWorld({
      start: Date.parse("2026-09-01T07:00:00.000Z"),
    });
    expect(
      fieldsOf(() =>
        world.service.opportunities.list({
          state: "won",
          sort: "amount",
          deleted: "all",
          limit: 501,
          offset: -1,
          ownerUserId: "",
          source: "X",
          decisionFrom: "2026-13-01",
          colour: "red",
        } as never)
      )
    ).toEqual({
      colour: "Bu alan burada kullanılamaz.",
      state: "Geçerli bir durum seçin.",
      source:
        "Küçük harf, rakam, nokta, alt çizgi ya da tireyle en çok 64 karakter girin.",
      ownerUserId: "Geçerli bir kullanıcı seçin.",
      decisionFrom: "Tarihi YYYY-AA-GG biçiminde girin.",
      deleted: "Bu alan burada kullanılamaz.",
      sort: "Geçerli bir sıralama seçin.",
      limit: "Geçerli bir sayı girin.",
      offset: "Geçerli bir sayı girin.",
    });
    expect(
      fieldsOf(() => world.service.opportunities.list("x" as never))
    ).toEqual({ input: "Bu alan zorunlu." });
  });
});

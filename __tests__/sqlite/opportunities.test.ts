import { describe, expect, test } from "vitest";

import { isOpportunityError } from "../../lib/index";
import { createOpportunityService } from "../../lib/sqlite";
import {
  ACME,
  ALI,
  BETA,
  createWorld,
  fieldsOf,
  fromRequest,
  LIFT,
  LOCATION,
  refusal,
  REQUEST,
  WORK_ORDER,
} from "../support/world";

describe("opportunities.save: a new one", () => {
  test("opens a file of the type in its first open stage with the pipeline fields", () => {
    const { service, cases } = createWorld();
    const made = service.opportunities.save(
      fromRequest({
        location: LOCATION,
        object: LIFT,
        decisionDate: "2026-12-01",
        reference: "F-1",
        note: "Asansör yenileme",
      })
    );
    expect(made).toMatchObject({
      version: 1,
      typeCode: "sales",
      title: "Acme Yapı",
      reference: "F-1",
      party: ACME,
      ownerUserId: "ayse",
      state: "open",
      stage: "yeni",
      stageLabel: "Yeni",
      waiting: { days: 0, waitDays: 3, alertDays: null, tone: "neutral" },
      openedOn: "2026-11-14",
      closedOn: null,
      source: "request",
      origin: REQUEST,
      location: LOCATION,
      object: LIFT,
      expectedAmount: 12_500_000,
      currency: "TRY",
      decisionDate: "2026-12-01",
      lastContactAt: null,
      deferral: null,
      lostReason: null,
      lostNote: "",
      won: null,
      wonAmount: null,
      wonCurrency: null,
      note: "Asansör yenileme",
      deletedAt: null,
    });
    // The file is the case file module's: its board and its own reads know it.
    expect(cases.files.get(made.fileId)).toMatchObject({
      typeCode: "sales",
      title: "Acme Yapı",
      party: ACME,
    });
    expect(service.opportunities.get(made.id)).toEqual(made);
    expect(service.opportunities.getByFile(made.fileId)).toEqual(made);
  });

  test("takes a title, a stage, an opening day and a currency; defaults the rest", () => {
    const { service } = createWorld();
    const made = service.opportunities.save({
      type: "project",
      party: ALI,
      title: "Ali Veli — Asansör",
      stage: "gorusuldu",
      openedOn: "2026-11-01",
      source: "object_age",
      currency: "EUR",
    });
    expect(made).toMatchObject({
      title: "Ali Veli — Asansör",
      stage: "gorusuldu",
      openedOn: "2026-11-01",
      ownerUserId: null,
      origin: null,
      location: null,
      object: null,
      expectedAmount: null,
      currency: "EUR",
      decisionDate: null,
      waiting: { waitDays: null },
    });
  });

  test("an empty title takes the party's name", () => {
    const { service } = createWorld();
    expect(service.opportunities.save(fromRequest({ title: " " })).title).toBe(
      "Acme Yapı"
    );
  });

  test("refuses a new one without its type, party and source, every field at once", () => {
    const { service } = createWorld();
    expect(fieldsOf(() => service.opportunities.save({ version: 1 }))).toEqual({
      version: "Bu alan burada kullanılamaz.",
      type: "Bu alan zorunlu.",
      party: "Bu alan zorunlu.",
      source: "Bu alan zorunlu.",
    });
    expect(
      fieldsOf(() =>
        service.opportunities.save(
          fromRequest({
            source: "Talep!",
            currency: "XXX1",
            expectedAmount: -1,
            decisionDate: "2026-02-30",
            origin: { type: "talep", id: REQUEST.id },
            location: { type: "party.location", id: "x" },
          })
        )
      )
    ).toEqual({
      source:
        "Küçük harf, rakam, nokta, alt çizgi ya da tireyle en çok 64 karakter girin.",
      currency: "Geçerli bir para birimi seçin.",
      expectedAmount: "Geçerli bir sayı girin.",
      decisionDate: "Tarihi YYYY-AA-GG biçiminde girin.",
      origin: "Geçerli bir kayıt türü değil.",
      location: "Geçerli bir kayıt kimliği değil.",
    });
  });

  test("an unknown type or stage is the case file module's refusal; nothing is written", () => {
    const { service } = createWorld();
    expect(
      refusal(() => service.opportunities.save(fromRequest({ type: "yok" })))
        .details
    ).toEqual({ reason: "typeNotFound" });
    expect(
      refusal(() =>
        service.opportunities.save(fromRequest({ stage: "kazanildi" }))
      ).details
    ).toEqual({ reason: "unknownStage" });
    expect(service.opportunities.list().total).toBe(0);
  });
});

describe("opportunities.save: a change", () => {
  test("changes the pipeline fields under the opportunity's lock and the file's fields with them", () => {
    const { service, cases } = createWorld();
    const made = service.opportunities.save(fromRequest());
    const changed = service.opportunities.save({
      id: made.id,
      version: made.version,
      type: "sales",
      title: "Acme — kabin",
      party: BETA,
      ownerUserId: null,
      note: "Not",
      reference: "R-2",
      origin: null,
      object: LIFT,
      expectedAmount: null,
      currency: "USD",
      decisionDate: "2027-01-10",
      source: "field_observation",
    });
    expect(changed).toMatchObject({
      version: 2,
      title: "Acme — kabin",
      party: BETA,
      ownerUserId: null,
      note: "Not",
      reference: "R-2",
      origin: null,
      object: LIFT,
      expectedAmount: null,
      currency: "USD",
      decisionDate: "2027-01-10",
      source: "field_observation",
    });
    expect(cases.files.get(made.fileId)?.title).toBe("Acme — kabin");
    // The file's fields alone: the opportunity's lock is checked and its version raised with
    // the file's.
    const titled = service.opportunities.save({
      id: made.id,
      version: 2,
      title: "Yeni ad",
    });
    expect(titled).toMatchObject({ version: 3, title: "Yeni ad" });
    expect(cases.files.get(made.fileId)?.version).toBe(3);
    // The module's fields alone leave the file as it is.
    expect(
      service.opportunities.save({
        id: made.id,
        version: 3,
        decisionDate: "2027-02-01",
      })
    ).toMatchObject({
      version: 4,
      title: "Yeni ad",
      decisionDate: "2027-02-01",
    });
    expect(cases.files.get(made.fileId)?.version).toBe(3);
  });

  test("refuses a stale version, an unknown id, a cleared party and the new-only fields", () => {
    const { service } = createWorld();
    const made = service.opportunities.save(fromRequest());
    service.opportunities.save({
      id: made.id,
      version: 1,
      decisionDate: "2027-01-01",
    });
    expect(
      refusal(() =>
        service.opportunities.save({
          id: made.id,
          version: 1,
          decisionDate: "2027-01-02",
        })
      ).code
    ).toBe("VERSION_CONFLICT");
    expect(
      refusal(() =>
        service.opportunities.save({
          id: "0193a3c4-7e21-7a3b-9c4d-ffffffffffff",
          version: 1,
        })
      ).code
    ).toBe("NOT_FOUND");
    expect(
      fieldsOf(() =>
        service.opportunities.save({
          id: made.id,
          party: null as never,
          stage: "teklif",
          openedOn: "2026-01-01",
        })
      )
    ).toEqual({
      version: "Bu alan zorunlu.",
      stage: "Yalnız yeni fırsatta girilebilir.",
      openedOn: "Yalnız yeni fırsatta girilebilir.",
      party: "Bu alan zorunlu.",
    });
    expect(
      fieldsOf(() =>
        service.opportunities.save({ id: made.id, version: 2, type: "project" })
      )
    ).toEqual({ type: "Fırsatın türü değiştirilemez." });
    expect(
      fieldsOf(() =>
        service.opportunities.save({ id: "x", version: 0, source: "" })
      )
    ).toEqual({
      id: "Geçerli bir kayıt kimliği değil.",
      version: "Geçerli bir sayı girin.",
      source:
        "Küçük harf, rakam, nokta, alt çizgi ya da tireyle en çok 64 karakter girin.",
    });
  });
});

describe("opportunities.get and getByFile", () => {
  test("answer null for an unknown, a malformed or a removed one", () => {
    const { service } = createWorld();
    const made = service.opportunities.save(fromRequest());
    expect(service.opportunities.get("x")).toBeNull();
    expect(service.opportunities.get(1 as never)).toBeNull();
    expect(service.opportunities.getByFile("x")).toBeNull();
    expect(
      service.opportunities.getByFile("0193a3c4-7e21-7a3b-9c4d-ffffffffffff")
    ).toBeNull();
    service.opportunities.remove(made.id, made.version);
    expect(service.opportunities.get(made.id)).toBeNull();
    expect(service.opportunities.getByFile(made.fileId)).toBeNull();
  });
});

describe("opportunities.remove and restore", () => {
  test("take the opportunity and its file to the bin and back together", () => {
    const { service, cases } = createWorld();
    const made = service.opportunities.save(fromRequest());
    const removed = service.opportunities.remove(made.id, made.version);
    expect(removed.deletedAt).not.toBeNull();
    expect(cases.files.get(made.fileId)).toBeNull();
    expect(service.opportunities.list().total).toBe(0);
    expect(
      service.opportunities
        .list({ deleted: "only" })
        .items.map((each) => each.id)
    ).toEqual([made.id]);
    const restored = service.opportunities.restore(made.id, removed.version);
    expect(restored).toMatchObject({ deletedAt: null, version: 3 });
    expect(cases.files.get(made.fileId)).not.toBeNull();
  });

  test("a file removed or restored on its own is left as it is", () => {
    const { service, cases } = createWorld();
    const made = service.opportunities.save(fromRequest());
    cases.files.remove(made.fileId, 1);
    const removed = service.opportunities.remove(made.id, 1);
    cases.files.restore(made.fileId, 2);
    expect(service.opportunities.restore(made.id, removed.version).state).toBe(
      "open"
    );
  });

  test("refuse a stale version, a live one to restore and an unknown one", () => {
    const { service } = createWorld();
    const made = service.opportunities.save(fromRequest());
    expect(refusal(() => service.opportunities.remove(made.id, 9)).code).toBe(
      "VERSION_CONFLICT"
    );
    expect(refusal(() => service.opportunities.restore(made.id, 1)).code).toBe(
      "NOT_FOUND"
    );
    expect(refusal(() => service.opportunities.restore("x", 1)).code).toBe(
      "NOT_FOUND"
    );
    expect(refusal(() => service.opportunities.remove("x", 1)).code).toBe(
      "NOT_FOUND"
    );
    for (const version of [undefined, 0, 1.5, "1"])
      for (const work of [
        () => service.opportunities.remove(made.id, version as never),
        () => {
          const removed = service.opportunities.remove(made.id, made.version);
          try {
            service.opportunities.restore(made.id, version as never);
          } finally {
            service.opportunities.restore(made.id, removed.version);
            made.version = service.opportunities.get(made.id)?.version ?? 0;
          }
        },
      ])
        expect(fieldsOf(work)).toEqual({ version: "Bu alan zorunlu." });
  });
});

describe("opportunities.recordContact", () => {
  test("keeps the latest contact; an older one leaves it", () => {
    const { service } = createWorld();
    const made = service.opportunities.save(fromRequest());
    const first = service.opportunities.recordContact(made.id);
    expect(first.lastContactAt).toMatch(/^2026-11-14T07:00:\d\d\.000Z$/);
    expect(first.version).toBe(2);
    const later = service.opportunities.recordContact(
      made.id,
      "2026-11-20T09:30:00.000Z"
    );
    expect(later).toMatchObject({
      lastContactAt: "2026-11-20T09:30:00.000Z",
      version: 3,
    });
    expect(
      service.opportunities.recordContact(made.id, "2026-11-15T09:30:00.000Z")
    ).toMatchObject({ lastContactAt: "2026-11-20T09:30:00.000Z", version: 4 });
    // The same one again is no other contact.
    expect(
      service.opportunities.recordContact(made.id, "2026-11-15T09:30:00.000Z")
        .version
    ).toBe(4);
    expect(
      fieldsOf(() => service.opportunities.recordContact(made.id, "dün"))
    ).toEqual({ at: "Geçerli bir an değil." });
  });
});

describe("opportunities.takeBackContact", () => {
  const FIRST = "2026-11-15T09:30:00.000Z";
  const MARK = "2026-11-18T09:30:00.000Z";
  const LATER = "2026-11-20T09:30:00.000Z";

  test("gives the last contact its earlier moment again, or none", () => {
    const { service } = createWorld();
    const { opportunities } = service;
    const { id } = opportunities.save(fromRequest());
    opportunities.recordContact(id, MARK, "stage");
    expect(opportunities.takeBackContact(id, "stage")).toMatchObject({
      lastContactAt: null,
      version: 3,
    });
    opportunities.recordContact(id, FIRST, "call");
    opportunities.recordContact(id, MARK, "stage");
    expect(opportunities.takeBackContact(id, "stage").lastContactAt).toBe(
      FIRST
    );
  });

  test("keeps a contact recorded since, and takes back one mark at a time", () => {
    const { service } = createWorld();
    const { opportunities } = service;
    const { id } = opportunities.save(fromRequest());
    opportunities.recordContact(id, FIRST, "stage");
    opportunities.recordContact(id, MARK, "stage");
    opportunities.recordContact(id, LATER, "call");
    const back = opportunities.takeBackContact(id, "stage");
    expect(back.lastContactAt).toBe(LATER);
    // The mark is gone though it was not the last one: nothing brings its day back.
    expect(opportunities.takeBackContact(id, "call").lastContactAt).toBe(FIRST);
    expect(opportunities.takeBackContact(id, "stage").lastContactAt).toBeNull();
    // Nothing of that source is left: nothing is written.
    const { version } = opportunities.get(id)!;
    expect(opportunities.takeBackContact(id, "stage").version).toBe(version);
  });

  test("goes back with the rest of the work when that fails", () => {
    const { data, service } = createWorld();
    const { opportunities } = service;
    const { id } = opportunities.save(fromRequest());
    opportunities.recordContact(id, MARK, "stage");
    expect(() =>
      data.transaction(() => {
        opportunities.takeBackContact(id, "stage");
        throw new Error("the stage did not move");
      })
    ).toThrow("the stage did not move");
    expect(opportunities.get(id)?.lastContactAt).toBe(MARK);
  });

  test("a contact of before the contacts were kept is the one gone back to", () => {
    const { db, service } = createWorld();
    const { opportunities } = service;
    const { id } = opportunities.save(fromRequest());
    db.prepare("UPDATE opportunity_opportunity SET last_contact_at = ?").run(
      FIRST
    );
    opportunities.recordContact(id, MARK, "stage");
    expect(opportunities.takeBackContact(id, "stage").lastContactAt).toBe(
      FIRST
    );
  });

  test("asks which contact, of an opportunity that is there", () => {
    const { service } = createWorld();
    const { opportunities } = service;
    const { id } = opportunities.save(fromRequest());
    for (const source of [undefined, " "])
      expect(
        fieldsOf(() => opportunities.takeBackContact(id, source as string))
      ).toEqual({ source: "Bu alan zorunlu." });
    expect(
      refusal(() => opportunities.takeBackContact("x", "stage")).code
    ).toBe("NOT_FOUND");
  });
});

describe("the service's options", () => {
  test("refuse a missing case file service and a lead time out of range", () => {
    const { data, cases } = createWorld();
    expect(() => createOpportunityService(data, undefined as never)).toThrow(
      TypeError
    );
    expect(() =>
      createOpportunityService(data, { caseFiles: null as never })
    ).toThrow(/caseFiles/);
    expect(() =>
      createOpportunityService(data, { caseFiles: {} as never })
    ).toThrow(/caseFiles/);
    expect(() =>
      createOpportunityService(data, { caseFiles: cases, reopenLeadDays: -1 })
    ).toThrow(/reopenLeadDays/);
    expect(() =>
      createOpportunityService(data, { caseFiles: cases, reopenLeadDays: 1.5 })
    ).toThrow(/reopenLeadDays/);
    expect(() =>
      createOpportunityService(data, {
        caseFiles: cases,
        reopenLeadDays: 4000,
      })
    ).toThrow(/reopenLeadDays/);
  });

  test("take the case file service as a function, a time zone and the program's texts", () => {
    const { data, cases } = createWorld();
    const service = createOpportunityService(data, {
      caseFiles: () => cases,
      timeZone: () => "Asia/Tokyo",
      texts: { errors: { notFound: "Yok." } },
    });
    const error = refusal(() => service.opportunities.remove("x", 1));
    expect(isOpportunityError(error)).toBe(true);
    expect(error.message).toBe("Yok.");
    expect(service.opportunities.save(fromRequest()).openedOn).toBe(
      "2026-11-14"
    );
    const fixed = createOpportunityService(data, {
      caseFiles: cases,
      timeZone: "Europe/Istanbul",
    });
    expect(fixed.opportunities.list().total).toBe(1);
  });
});

void WORK_ORDER;

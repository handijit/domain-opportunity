import type { CaseFileService } from "@handijitcom/domain-case-file";
import { describe, expect, test } from "vitest";

import {
  createWorld,
  ORDER,
  fieldsOf,
  fromRequest,
  refusal,
  WORK_ORDER,
} from "../support/world";

describe("opportunities.move", () => {
  test("moves the file along its stages; the waiting days and colour are the file's", () => {
    const { service, advance } = createWorld();
    const made = service.opportunities.save(fromRequest());
    const moved = service.opportunities.move(made.id, "kesif", {
      version: made.version,
    });
    expect(moved).toMatchObject({ stage: "kesif", stageLabel: "Keşif" });
    advance(3);
    expect(service.opportunities.get(made.id)?.waiting).toEqual({
      days: 3,
      waitDays: 2,
      alertDays: 5,
      tone: "warning",
    });
    advance(3);
    expect(service.opportunities.get(made.id)?.waiting.tone).toBe("danger");
    expect(service.opportunities.move(made.id, "teklif").stage).toBe("teklif");
  });

  test("into a cancelled stage asks for an active lost reason and keeps it", () => {
    const { service, cases } = createWorld();
    const made = service.opportunities.save(fromRequest());
    expect(
      refusal(() => service.opportunities.move(made.id, "kaybedildi")).details
        .reason
    ).toBe("lostReasonRequired");
    expect(
      refusal(() =>
        service.opportunities.move(made.id, "kaybedildi", { lostReason: "yok" })
      ).message
    ).toBe("“yok” kayıp nedenleri listesinde yok ya da kullanımda değil.");
    const lost = service.opportunities.move(made.id, "kaybedildi", {
      lostReason: "price",
    });
    expect(lost).toMatchObject({
      state: "cancelled",
      stage: "kaybedildi",
      closedOn: "2026-11-14",
      lostReason: { code: "price", label: "Fiyat" },
      lostNote: "",
      waiting: { tone: "neutral" },
    });
    expect(cases.files.get(made.fileId)?.closeReason).toBe("Fiyat");
    // Back to an open stage: the flow asks a reason, and the lost reason is cleared.
    const back = service.opportunities.move(made.id, "teklif", {
      reason: "Müşteri geri döndü",
    });
    expect(back).toMatchObject({
      state: "open",
      lostReason: null,
      closedOn: null,
    });
  });

  test("an on-hold stage takes its revisit day; an unknown stage is refused", () => {
    const { service } = createWorld();
    const made = service.opportunities.save(fromRequest());
    expect(
      service.opportunities.move(made.id, "ertelendi", {
        revisitDate: "2027-01-05",
        reason: " ",
      }).state
    ).toBe("on_hold");
    expect(
      refusal(() => service.opportunities.move(made.id, "yok")).message
    ).toBe("“yok” bu fırsat türünde uygun bir aşama değil.");
    expect(
      fieldsOf(() =>
        service.opportunities.move(made.id, "teklif", {
          version: 0,
          lostReason: "A",
          revisitDate: "x",
          other: 1,
        } as never)
      )
    ).toEqual({
      other: "Bu alan burada kullanılamaz.",
      version: "Geçerli bir sayı girin.",
      lostReason:
        "Küçük harf, rakam, nokta, alt çizgi ya da tireyle en çok 64 karakter girin.",
      revisitDate: "Tarihi YYYY-AA-GG biçiminde girin.",
    });
    expect(
      refusal(() =>
        service.opportunities.move(made.id, "teklif", { version: 9 })
      ).code
    ).toBe("VERSION_CONFLICT");
  });

  test("an opportunity whose type was taken out cannot move", () => {
    const { service, db } = createWorld();
    const made = service.opportunities.save(fromRequest());
    db.prepare(
      "UPDATE casefile_type SET deleted_at = '2026-11-14T08:00:00.000Z' WHERE code = 'sales'"
    ).run();
    expect(
      refusal(() => service.opportunities.move(made.id, "teklif")).code
    ).toBe("NOT_FOUND");
    // Read without its type: no stage label, no thresholds.
    expect(service.opportunities.get(made.id)).toMatchObject({
      stageLabel: null,
      waiting: { waitDays: null, alertDays: null },
    });
  });
});

describe("opportunities.markLost", () => {
  test("loses it with a reason, a note and the type's first or a named cancelled stage", () => {
    const { service } = createWorld();
    const first = service.opportunities.save(fromRequest());
    expect(
      service.opportunities.markLost(first.id, {
        reason: "price",
        note: "Rakip %10 ucuz",
        version: 1,
      })
    ).toMatchObject({
      stage: "kaybedildi",
      lostReason: { code: "price" },
      lostNote: "Rakip %10 ucuz",
    });
    // Lost again with another reason in the same stage: the reason changes, the file stays.
    expect(
      service.opportunities.markLost(first.id, { reason: "delivery" })
    ).toMatchObject({
      stage: "kaybedildi",
      lostReason: { code: "delivery", label: "Teslim süresi" },
      lostNote: "",
    });
    expect(
      service.opportunities.markLost(first.id, {
        reason: "delivery",
        stage: "vazgecti",
      }).stage
    ).toBe("vazgecti");
  });

  test("refuses no reason, an inactive or unknown one, a stage that is not cancelled", () => {
    const { service } = createWorld();
    const made = service.opportunities.save(fromRequest());
    expect(
      refusal(() => service.opportunities.markLost(made.id, {} as never))
        .details.reason
    ).toBe("lostReasonRequired");
    expect(
      refusal(() => service.opportunities.markLost(made.id, undefined as never))
        .details.reason
    ).toBe("lostReasonRequired");
    expect(
      fieldsOf(() =>
        service.opportunities.markLost(made.id, { note: 5 } as never)
      )
    ).toEqual({ note: "Bu alan zorunlu." });
    service.lostReasons.define("price", { label: "Fiyat", active: false });
    expect(
      refusal(() =>
        service.opportunities.markLost(made.id, { reason: "price" })
      ).details.reason
    ).toBe("lostReasonNotFound");
    expect(
      refusal(() =>
        service.opportunities.markLost(made.id, {
          reason: "delivery",
          stage: "teklif",
        })
      ).details.reason
    ).toBe("unknownStage");
  });

  test("a type without a cancelled stage has nowhere to lose to", () => {
    const { service, cases } = createWorld();
    cases.fileTypes.define("bare", {
      stages: [{ key: "acik", label: "Açık" }],
    });
    const made = service.opportunities.save(fromRequest({ type: "bare" }));
    expect(
      refusal(() =>
        service.opportunities.markLost(made.id, { reason: "price" })
      ).message
    ).toBe(
      "Fırsat türünde “kaybedildi” durumunda aşama yok. Aşamaları ayarlardan ekleyin."
    );
  });
});

describe("opportunities.win", () => {
  test("turns the file into its record (the win link), once", () => {
    const { service, cases } = createWorld();
    const made = service.opportunities.save(fromRequest());
    const won = service.opportunities.win(made.id, {
      target: WORK_ORDER,
      version: 1,
      copyAttachments: false,
    });
    expect(won).toMatchObject({
      state: "done",
      stage: "kazanildi",
      closedOn: "2026-11-14",
      won: { target: WORK_ORDER },
    });
    expect(cases.files.get(made.fileId)?.conversion?.target).toEqual(
      WORK_ORDER
    );
    expect(
      refusal(() => service.opportunities.win(made.id)).details.reason
    ).toBe("alreadyConverted");
  });

  test("an applicant won into its enrollment, or with no record and a named stage", () => {
    const { service } = createWorld();
    const applicant = service.opportunities.save(
      fromRequest({ type: "project", source: "field_observation" })
    );
    expect(
      service.opportunities.win(applicant.id, { target: ORDER }).won
    ).toMatchObject({ target: ORDER });
    const other = service.opportunities.save(fromRequest());
    expect(
      service.opportunities.win(other.id, { stage: "kazanildi" }).won
    ).toMatchObject({ target: null });
    expect(
      fieldsOf(() =>
        service.opportunities.win(other.id, {
          copyAttachments: "evet",
        } as never)
      )
    ).toEqual({ copyAttachments: "Evet ya da hayır seçin." });
  });
});

describe("opportunities.defer and reopenDue", () => {
  test("defers to an application period: the reopening day is 30 days before it begins", () => {
    const { service } = createWorld();
    const made = service.opportunities.save(fromRequest());
    const deferred = service.opportunities.defer(made.id, {
      period: "2027-ilkbahar",
      periodStart: "2027-04-01",
      version: 1,
    });
    expect(deferred).toMatchObject({
      state: "on_hold",
      stage: "ertelendi",
      deferral: {
        period: "2027-ilkbahar",
        periodStart: "2027-04-01",
        reopenDate: "2027-03-02",
        reopenStage: null,
        reopened: false,
      },
    });
    expect(
      service.opportunities.list({
        reopenFrom: "2027-03-01",
        reopenTo: "2027-03-31",
      }).total
    ).toBe(1);
  });

  test("takes lead days, a reopening day of the user's, an on-hold stage and a stage to go back to", () => {
    const { service, cases } = createWorld({ reopenLeadDays: () => 10 });
    const a = service.opportunities.save(fromRequest());
    expect(
      service.opportunities.defer(a.id, {
        period: "2028",
        periodStart: "2028-03-01",
      }).deferral?.reopenDate
    ).toBe("2028-02-20");
    // 0 days before a leap day's period: the day itself; one day before: 29 February.
    expect(
      service.opportunities.defer(a.id, {
        period: "2028",
        periodStart: "2028-03-01",
        leadDays: 1,
      }).deferral?.reopenDate
    ).toBe("2028-02-29");
    expect(
      service.opportunities.defer(a.id, {
        period: "2028",
        periodStart: "2028-03-01",
        leadDays: 0,
        stage: "sezon",
        reopenStage: "teklif",
      })
    ).toMatchObject({
      stage: "sezon",
      deferral: { reopenDate: "2028-03-01", reopenStage: "teklif" },
    });
    // Deferred again in the stage it waits in: only the file's revisit day changes.
    const again = service.opportunities.defer(a.id, {
      period: "2028",
      periodStart: "2028-03-01",
      reopenDate: "2028-01-15",
      stage: "sezon",
    });
    expect(again.deferral?.reopenDate).toBe("2028-01-15");
    expect(cases.files.get(a.fileId)?.revisitDate).toBe("2028-01-15");
  });

  test("refuses a closed one, a type without an on-hold stage and bad input", () => {
    const { service } = createWorld();
    const won = service.opportunities.save(fromRequest());
    service.opportunities.win(won.id);
    expect(
      refusal(() =>
        service.opportunities.defer(won.id, {
          period: "2027",
          periodStart: "2027-01-01",
        })
      ).message
    ).toBe("Fırsat bu işlem için uygun durumda değil (kazanıldı).");
    const applicant = service.opportunities.save(
      fromRequest({ type: "project" })
    );
    expect(
      refusal(() =>
        service.opportunities.defer(applicant.id, {
          period: "2027",
          periodStart: "2027-01-01",
        })
      ).details.reason
    ).toBe("noStage");
    const open = service.opportunities.save(fromRequest());
    expect(
      refusal(() =>
        service.opportunities.defer(open.id, {
          period: "2027",
          periodStart: "2027-01-01",
          stage: "teklif",
        })
      ).details.reason
    ).toBe("unknownStage");
    expect(
      refusal(() =>
        service.opportunities.defer(open.id, {
          period: "2027",
          periodStart: "2027-01-01",
          reopenStage: "ertelendi",
        })
      ).details.reason
    ).toBe("unknownStage");
    expect(
      fieldsOf(() =>
        service.opportunities.defer(open.id, {
          leadDays: 4000,
          periodStart: null,
        } as never)
      )
    ).toEqual({
      period: "Bu alan zorunlu.",
      periodStart: "Tarihi YYYY-AA-GG biçiminde girin.",
      leadDays: "Geçerli bir sayı girin.",
    });
    expect(
      fieldsOf(() => service.opportunities.defer(open.id, {} as never))
    ).toEqual({ period: "Bu alan zorunlu.", periodStart: "Bu alan zorunlu." });
  });

  test("reopenDue takes the due ones back to their stage once, for the engine's task", () => {
    const { service, setDay } = createWorld({ reopenStage: "teklif" });
    const a = service.opportunities.save(fromRequest());
    const b = service.opportunities.save(fromRequest());
    const c = service.opportunities.save(fromRequest());
    service.opportunities.defer(a.id, {
      period: "2027-bahar",
      periodStart: "2027-04-01",
    });
    service.opportunities.defer(b.id, {
      period: "2027-bahar",
      periodStart: "2027-04-01",
      reopenStage: "dusunuyor",
    });
    service.opportunities.defer(c.id, {
      period: "2027-yaz",
      periodStart: "2027-07-01",
    });
    expect(service.opportunities.reopenDue().reopened).toEqual([]);
    setDay("2027-03-02");
    const run = service.opportunities.reopenDue();
    expect(run.today).toBe("2027-03-02");
    expect(
      run.reopened.map((each) => [
        each.opportunity.id,
        each.opportunity.stage,
        each.opportunity.deferral?.reopened,
        each.key,
      ])
    ).toEqual([
      [a.id, "teklif", true, `${a.id}:2027-bahar`],
      [b.id, "dusunuyor", true, `${b.id}:2027-bahar`],
    ]);
    expect(run.failed).toEqual([]);
    // A second run, or a run on another day, finds nothing new.
    expect(service.opportunities.reopenDue().reopened).toEqual([]);
    expect(
      service.opportunities.reopenDue({ today: "2027-05-31" }).reopened
    ).toEqual([]);
    expect(
      service.opportunities
        .reopenDue({ today: "2027-06-01", limit: 1 })
        .reopened.map((each) => each.opportunity.id)
    ).toEqual([c.id]);
  });

  test("reopenDue goes to the first open stage without a named one, and reports what it could not move", () => {
    let failing = false;
    const { service, db, setDay } = createWorld({
      wrap: (cases): CaseFileService => ({
        ...cases,
        files: {
          ...cases.files,
          move: (...args) => {
            if (failing) throw new Error("disk dolu");
            return cases.files.move(...args);
          },
        },
      }),
    });
    const a = service.opportunities.save(fromRequest());
    const b = service.opportunities.save(fromRequest());
    const c = service.opportunities.save(fromRequest());
    for (const each of [a, b, c])
      service.opportunities.defer(each.id, {
        period: "2027",
        periodStart: "2027-01-31",
      });
    // b's type loses its open stages' match: its reopen stage was taken out of the type.
    db.prepare(
      "UPDATE opportunity_opportunity SET reopen_stage = 'eski' WHERE id = ?"
    ).run(b.id);
    setDay("2027-01-01");
    const first = service.opportunities.reopenDue({ limit: 2 });
    expect(first.reopened.map((each) => each.opportunity.stage)).toEqual([
      "yeni",
      "yeni",
    ]);
    failing = true;
    expect(service.opportunities.reopenDue().failed).toEqual([
      { id: c.id, code: "ERROR", message: "disk dolu" },
    ]);
    failing = false;
    db.prepare(
      "UPDATE casefile_type SET deleted_at = '2027-01-01T08:00:00.000Z' WHERE code = 'sales'"
    ).run();
    expect(service.opportunities.reopenDue().failed).toEqual([
      {
        id: c.id,
        code: "NOT_FOUND",
        message: "Fırsat bulunamadı. Silinmiş olabilir.",
      },
    ]);
    expect(
      fieldsOf(() => service.opportunities.reopenDue({ today: "x", limit: 0 }))
    ).toEqual({
      today: "Tarihi YYYY-AA-GG biçiminde girin.",
      limit: "Geçerli bir sayı girin.",
    });
  });
});

describe("board", () => {
  test("the type's stage board with the opportunity's facts on each card", () => {
    const { service, cases } = createWorld();
    const a = service.opportunities.save(
      fromRequest({ decisionDate: "2026-12-01" })
    );
    service.opportunities.save(fromRequest({ expectedAmount: null }));
    service.opportunities.recordContact(a.id, "2026-11-13T10:00:00.000Z");
    // A file of the type made without an opportunity is not a card here.
    cases.files.save({ type: "sales", title: "Elle açılan dosya" });
    const board = service.board("sales");
    const yeni = board.columns.find((column) => column.stage === "yeni");
    expect(yeni?.count).toBe(2);
    expect(
      yeni?.cards.map((card) => [
        card.opportunityId === a.id,
        card.expectedAmount,
        card.currency,
        card.source,
        card.decisionDate,
        card.lastContactAt,
      ])
    ).toEqual([
      [
        true,
        12_500_000,
        "TRY",
        "request",
        "2026-12-01",
        "2026-11-13T10:00:00.000Z",
      ],
      [false, null, "TRY", "request", null, null],
    ]);
    expect(
      service
        .board("sales", { includeClosed: false })
        .columns.find((column) => column.stage === "kazanildi")?.cards
    ).toEqual([]);
    expect(service.board("project").columns.every((c) => c.count === 0)).toBe(
      true
    );
  });
});

import { ServiceError } from "@handijitcom/data";
import { describe, expect, test } from "vitest";

import {
  fillText,
  isOpportunityError,
  mergeOpportunityTexts,
  OPPORTUNITY_TEXTS,
  OpportunityError,
  opportunityError,
  reviveOpportunityError,
} from "../../lib/index";

describe("the texts", () => {
  test("are Turkish, frozen, and a program's words replace some of them", () => {
    expect(Object.isFrozen(OPPORTUNITY_TEXTS.errors)).toBe(true);
    const texts = mergeOpportunityTexts({
      errors: { notFound: "Fırsat yok." },
      states: { open: "aktif" },
    });
    expect(texts.errors.notFound).toBe("Fırsat yok.");
    expect(texts.errors.invalid).toBe(OPPORTUNITY_TEXTS.errors.invalid);
    expect(texts.states).toEqual({
      open: "aktif",
      on_hold: "ertelendi",
      done: "kazanıldı",
      cancelled: "kaybedildi",
    });
    expect(mergeOpportunityTexts()).toEqual(OPPORTUNITY_TEXTS);
  });

  test("fillText fills the named places and leaves unknown ones", () => {
    expect(fillText("{a} ve {b}, {c}", { a: "bir", b: 2 })).toBe(
      "bir ve 2, {c}"
    );
    expect(fillText("sabit")).toBe("sabit");
  });
});

describe("OpportunityError", () => {
  test("is a ServiceError with its code, fields and Turkish sentence", () => {
    const error = opportunityError(
      OPPORTUNITY_TEXTS,
      "unknownStage",
      { stage: "teklif" },
      [{ field: "stage", message: "x" }]
    );
    expect(error).toBeInstanceOf(OpportunityError);
    expect(error).toBeInstanceOf(ServiceError);
    expect(error.name).toBe("OpportunityError");
    expect(error.code).toBe("NOT_FOUND");
    expect(error.details).toEqual({ reason: "unknownStage" });
    expect(error.message).toBe(
      "“teklif” bu fırsat türünde uygun bir aşama değil."
    );
    expect(error.fields).toEqual([{ field: "stage", message: "x" }]);
    expect(isOpportunityError(error)).toBe(true);
    expect(isOpportunityError(new Error("x"))).toBe(false);
    expect(opportunityError(OPPORTUNITY_TEXTS, "notFound").fields).toEqual([]);
  });

  test("crosses a process and comes back as itself", () => {
    const revived = reviveOpportunityError({
      name: "OpportunityError",
      message: "Kayıp nedeni seçin.",
      code: "INVALID",
      fields: [{ field: "reason", message: "Kayıp nedeni seçin." }],
      details: { reason: "lostReasonRequired" },
    } as never);
    expect(revived).toBeInstanceOf(OpportunityError);
    expect(revived.code).toBe("INVALID");
    expect(revived.fields).toHaveLength(1);
    expect(revived.details).toEqual({ reason: "lostReasonRequired" });
    expect(new OpportunityError("x", "NOT_FOUND").fields).toEqual([]);
  });
});

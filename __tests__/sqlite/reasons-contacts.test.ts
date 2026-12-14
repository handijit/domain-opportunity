import { describe, expect, test } from "vitest";

import {
  ALI,
  createWorld,
  fieldsOf,
  fromRequest,
  refusal,
} from "../support/world";

describe("lostReasons", () => {
  test("define, change, deactivate, remove and bring back a reason; its id is fixed by its code", () => {
    const { service } = createWorld();
    expect(service.lostReasons.list().map((each) => each.code)).toEqual([
      "price",
      "delivery",
    ]);
    const made = service.lostReasons.define("other_brand", {
      label: "Profil tercihi",
    });
    expect(made).toMatchObject({
      code: "other_brand",
      label: "Profil tercihi",
      sortOrder: 0,
      active: true,
      version: 1,
      deletedAt: null,
    });
    expect(service.lostReasons.list().map((each) => each.code)).toEqual([
      "other_brand",
      "price",
      "delivery",
    ]);
    const changed = service.lostReasons.define("other_brand", {
      label: "Başka marka",
      sortOrder: 3,
      active: false,
    });
    expect(changed).toMatchObject({
      id: made.id,
      label: "Başka marka",
      sortOrder: 3,
      active: false,
      version: 2,
    });
    expect(service.lostReasons.list().map((each) => each.code)).toEqual([
      "price",
      "delivery",
    ]);
    expect(
      service.lostReasons
        .list({ includeInactive: true })
        .map((each) => each.code)
    ).toEqual(["price", "delivery", "other_brand"]);
    service.lostReasons.remove("other_brand");
    service.lostReasons.remove("other_brand");
    service.lostReasons.remove(5 as never);
    expect(service.lostReasons.list({ includeInactive: true })).toHaveLength(2);
    // Defined again: the same row comes back, keeping what the new input leaves out.
    expect(
      service.lostReasons.define("other_brand", { label: "Başka marka" })
    ).toMatchObject({
      id: made.id,
      active: false,
      sortOrder: 3,
      deletedAt: null,
    });
  });

  test("a removed reason stays on the opportunities lost with it", () => {
    const { service } = createWorld();
    const made = service.opportunities.save(fromRequest());
    service.opportunities.markLost(made.id, { reason: "price" });
    service.lostReasons.remove("price");
    expect(service.opportunities.get(made.id)?.lostReason).toEqual({
      code: "price",
      label: "Fiyat",
    });
  });

  test("refuses a malformed code and an empty or long label", () => {
    const { service } = createWorld();
    expect(
      fieldsOf(() =>
        service.lostReasons.define("Fiyat", {
          label: "",
          sortOrder: -1,
          active: 1,
        } as never)
      )
    ).toEqual({
      code: "Küçük harf, rakam, nokta, alt çizgi ya da tireyle en çok 64 karakter girin.",
      label: "Bu alan zorunlu.",
      sortOrder: "Geçerli bir sayı girin.",
      active: "Evet ya da hayır seçin.",
    });
    expect(
      fieldsOf(() =>
        service.lostReasons.define("x", { label: "a".repeat(121) })
      )
    ).toEqual({ label: "En çok 120 karakter olabilir." });
  });
});

describe("contacts", () => {
  const CEYDA = {
    type: "party.contact",
    id: "0193a3c4-7e21-7a3b-9c4d-2f1e0b9a8c82",
    name: "Ceyda Kara",
  };

  test("one row per contact: added, its role changed, removed and added again", () => {
    const { service } = createWorld();
    const made = service.opportunities.save(fromRequest());
    const first = service.contacts.save(made.id, {
      contact: ALI,
      role: "decision_maker",
      note: "Yönetim kurulu başkanı",
    });
    expect(first).toMatchObject({
      opportunityId: made.id,
      contact: ALI,
      role: "decision_maker",
      note: "Yönetim kurulu başkanı",
      version: 1,
    });
    service.contacts.save(made.id, { contact: CEYDA, role: "user" });
    const changed = service.contacts.save(made.id, {
      contact: { ...ALI, name: "Ali Veli Bey" },
      role: "influencer",
    });
    expect(changed).toMatchObject({
      id: first.id,
      version: 2,
      role: "influencer",
      contact: { name: "Ali Veli Bey" },
      note: "Yönetim kurulu başkanı",
    });
    expect(
      service.contacts.list(made.id).map((each) => each.contact.name)
    ).toEqual(["Ali Veli Bey", "Ceyda Kara"]);
    service.contacts.remove(made.id, ALI);
    service.contacts.remove(made.id, ALI);
    expect(service.contacts.list(made.id)).toHaveLength(1);
    const back = service.contacts.save(made.id, {
      contact: ALI,
      role: "user",
    });
    expect(back).toMatchObject({ id: first.id, role: "user" });
    expect(service.contacts.list(made.id)).toHaveLength(2);
  });

  test("refuses a missing contact or role and an unknown opportunity", () => {
    const { service } = createWorld();
    const made = service.opportunities.save(fromRequest());
    expect(fieldsOf(() => service.contacts.save(made.id, {} as never))).toEqual(
      {
        contact: "Bu alan zorunlu.",
        role: "Bu alan zorunlu.",
      }
    );
    expect(
      fieldsOf(() =>
        service.contacts.save(made.id, {
          contact: { type: "party.contact", id: ALI.id, name: 1 },
          role: "Karar",
        } as never)
      )
    ).toEqual({
      "contact.name": "En çok 200 karakter olabilir.",
      role: "Küçük harf, rakam, nokta, alt çizgi ya da tireyle en çok 64 karakter girin.",
    });
    expect(
      refusal(() => service.contacts.save("x", { contact: ALI, role: "user" }))
        .code
    ).toBe("NOT_FOUND");
    expect(refusal(() => service.contacts.list("x")).code).toBe("NOT_FOUND");
    expect(
      fieldsOf(() => service.contacts.remove(made.id, null as never))
    ).toEqual({ contact: "Bu alan zorunlu." });
    expect(
      fieldsOf(() => service.contacts.remove(made.id, { type: "x" } as never))
    ).toEqual({ contact: "Geçerli bir kayıt türü değil." });
  });
});

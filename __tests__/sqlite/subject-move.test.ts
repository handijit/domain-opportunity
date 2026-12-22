import {
  createPartyStore,
  migratePartySchema,
} from "@handijitcom/domain-party/sqlite";
import {
  auditPartyMerge,
  findPartyReferences,
} from "@handijitcom/domain-party/testing";
import { describe, expect, test } from "vitest";

import type { SubjectMover } from "../../lib/sqlite";
import type { PartyRef } from "@handijitcom/domain-case-file";
import { ACME, createWorld, fromRequest } from "../support/world";

// Two cards of domain-party become one: what this module keeps about them follows, inside the
// merge's own transaction.

const person = (card: { contact: string }): PartyRef => ({
  type: "party.contact",
  id: card.contact,
  name: "Ali",
});

/** The module beside the real cards, wired as a program does; `refuse` stops a merge at its end. */
const open = (refuse = false) => {
  const w = createWorld();
  migratePartySchema(w.db);
  const modules = [w.service, w.cases];
  const moveSubject = (...move: Parameters<SubjectMover["moveSubject"]>) => {
    for (const one of modules) one.moveSubject(...move);
  };
  const party = createPartyStore(w.data, {
    onContactMerge: (from, to) => {
      moveSubject("party.contact", from, to, "Aynı kişi");
    },
    onAccountMerge: (from, to) => {
      moveSubject("party.account", from, to);
      if (refuse) throw new Error("refused at the end");
    },
  });
  const card = (name: string) => {
    const contact = party.contacts.save({ kind: "customer", name }).id;
    return { contact, account: party.accounts.ensure(contact).id };
  };
  type Card = ReturnType<typeof card>;
  const merge = (keep: Card, gone: Card) =>
    party.contacts.merge({
      keepId: keep.contact,
      mergeId: gone.contact,
      mergeVersion: party.contacts.get(gone.contact)?.version as number,
    });
  return { ...w, party, card, merge };
};

/** Real records naming a card and its account. */
const fill = (
  w: ReturnType<typeof open>,
  { contact, account }: { contact: string; account: string }
): void => {
  const made = w.service.opportunities.save(
    fromRequest({ party: { type: "party.account", id: account, name: "Ali" } })
  );
  w.service.contacts.save(made.id, {
    contact: person({ contact }),
    role: "user",
  });
};

describe("moveSubject", () => {
  test("no column of the module is left on the card that went", () => {
    const w = open();
    const { checked, problems } = auditPartyMerge({
      data: w.data,
      party: w.party,
      exempt: {
        "workflow_transition.subject_id":
          "the record a flow runs on, a case file here",
      },
    });
    expect(checked).not.toEqual([]);
    expect(problems).toEqual([]);
  });

  test("moves real records in the merge and journals each", () => {
    const w = open();
    const [keep, gone] = [w.card("Ali Yılmaz"), w.card("Ali Yilmaz")];
    fill(w, gone);
    const named = () =>
      [gone.contact, gone.account]
        .flatMap((id) => findPartyReferences(w.db, id))
        .filter((column) => !column.startsWith("party_"));
    expect(named()).not.toEqual([]);
    w.merge(keep, gone);
    expect(named()).toEqual([]);
    expect(w.data.journal.verify().ok).toBe(true);
  });

  test("a merge refused at its end leaves every row where it was", () => {
    const w = open(true);
    const [keep, gone] = [w.card("Ali Yılmaz"), w.card("Ali Yilmaz")];
    fill(w, gone);
    const named = () =>
      [gone.contact, gone.account, keep.contact, keep.account].map((id) =>
        findPartyReferences(w.db, id)
      );
    const before = named();
    expect(() => w.merge(keep, gone)).toThrow("refused at the end");
    expect(named()).toEqual(before);
  });

  test("refuses to move a record to itself", () => {
    const w = open();
    expect(() => w.service.moveSubject("party.contact", "a", "a")).toThrow(
      TypeError
    );
  });

  test("one person with a role on both cards keeps the kept card's; the other's role and note are added to its note", () => {
    const w = open();
    const [keep, gone] = [w.card("Ali"), w.card("Ali Y.")];
    const made = [1, 2].map(
      () => w.service.opportunities.save(fromRequest({ party: ACME })).id
    );
    const [first, second] = made as [(typeof made)[0], (typeof made)[0]];
    w.service.contacts.save(first, {
      contact: person(keep),
      role: "decision_maker",
      note: "Başkan",
    });
    w.service.contacts.save(first, {
      contact: person(gone),
      role: "user",
      note: "Sabah aranır",
    });
    w.service.contacts.save(second, { contact: person(keep), role: "user" });
    w.service.contacts.save(second, { contact: person(gone), role: "user" });
    w.merge(keep, gone);
    expect(
      w.service.contacts
        .list(first)
        .map((row) => [row.contact.id, row.role, row.note])
    ).toEqual([[keep.contact, "decision_maker", "Başkan\nuser: Sabah aranır"]]);
    expect(
      w.service.contacts.list(second).map((row) => [row.role, row.note])
    ).toEqual([["user", ""]]);
  });

  test("a role that moved is the one the kept card's next save changes", () => {
    const w = open();
    const [keep, gone] = [w.card("Ali"), w.card("Ali Y.")];
    const { id } = w.service.opportunities.save(fromRequest({ party: ACME }));
    const role = w.service.contacts.save(id, {
      contact: person(gone),
      role: "user",
    });
    w.merge(keep, gone);
    expect(
      w.service.contacts.save(id, { contact: person(keep), role: "influencer" })
        .id
    ).toBe(role.id);
  });
});

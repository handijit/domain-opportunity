import { describe, expect, test } from "vitest";

import {
  isOpportunityError,
  OPPORTUNITY_TEXTS,
  readInput,
} from "../../lib/index";
import type { InputReader, OpportunityError } from "../../lib/index";

const ID = "0193a3c4-7e21-7a3b-9c4d-2f1e0b9a8c71";

/** The fields `read` complained about, or {} when it passed. */
const issuesOf = (
  input: unknown,
  known: readonly string[],
  read: (reader: InputReader) => void
): Record<string, string> => {
  const reader = readInput(input, OPPORTUNITY_TEXTS, known);
  read(reader);
  try {
    reader.done();
    return {};
  } catch (error) {
    expect(isOpportunityError(error)).toBe(true);
    return Object.fromEntries(
      (error as OpportunityError).fields.map((each) => [
        each.field,
        each.message,
      ])
    );
  }
};

describe("readInput", () => {
  test("refuses an input that is not an object and fields it does not know", () => {
    expect(issuesOf("x", [], () => undefined)).toEqual({
      input: "Bu alan zorunlu.",
    });
    expect(issuesOf(null, [], () => undefined)).toEqual({});
    expect(issuesOf(undefined, [], () => undefined)).toEqual({});
    expect(issuesOf({ a: 1, b: undefined }, [], () => undefined)).toEqual({
      a: "Bu alan burada kullanılamaz.",
    });
  });

  test("text: trimmed, at most so long, required when asked", () => {
    const values: unknown[] = [];
    expect(
      issuesOf(
        { a: "  x ", b: 1, c: "abcd", d: " " },
        ["a", "b", "c", "d", "e"],
        (r) => {
          values.push(r.text("a", 5), r.text("b", 5), r.text("c", 3));
          values.push(
            r.text("d", 5, true),
            r.text("e", 5, true),
            r.text("f", 5)
          );
        }
      )
    ).toEqual({
      b: "Bu alan zorunlu.",
      c: "En çok 3 karakter olabilir.",
      d: "Bu alan zorunlu.",
      e: "Bu alan zorunlu.",
    });
    expect(values).toEqual(["x", undefined, "abcd", "", undefined, undefined]);
  });

  test("code, date, instant, id and user", () => {
    const values: unknown[] = [];
    expect(
      issuesOf(
        {
          code: "a.b-c_1",
          badCode: "A",
          date: "2028-02-29",
          noDate: null,
          badDate: "2027-02-29",
          instant: "2026-11-14T07:00:00.000Z",
          badInstant: "2026-11-14",
          id: ID,
          badId: "1",
          user: "ayse",
          noUser: null,
          badUser: " ",
        },
        [
          "code",
          "badCode",
          "date",
          "noDate",
          "badDate",
          "instant",
          "badInstant",
          "id",
          "badId",
          "user",
          "noUser",
          "badUser",
        ],
        (r) => {
          values.push(r.code("code"), r.code("badCode"), r.code("none"));
          values.push(r.code("none2", true));
          values.push(r.date("date"), r.date("noDate"), r.date("badDate"));
          values.push(
            r.date("none3"),
            r.date("noDate", true),
            r.date("none4", true)
          );
          values.push(
            r.instant("instant"),
            r.instant("badInstant"),
            r.instant("x")
          );
          values.push(r.id("id"), r.id("badId"), r.id("x"));
          values.push(r.user("user"), r.user("noUser"), r.user("badUser"));
        }
      )
    ).toEqual({
      badCode:
        "Küçük harf, rakam, nokta, alt çizgi ya da tireyle en çok 64 karakter girin.",
      none2: "Bu alan zorunlu.",
      badDate: "Tarihi YYYY-AA-GG biçiminde girin.",
      noDate: "Tarihi YYYY-AA-GG biçiminde girin.",
      none4: "Bu alan zorunlu.",
      badInstant: "Geçerli bir an değil.",
      badId: "Geçerli bir kayıt kimliği değil.",
      badUser: "Geçerli bir kullanıcı seçin.",
    });
    expect(values).toEqual([
      "a.b-c_1",
      undefined,
      undefined,
      undefined,
      "2028-02-29",
      null,
      undefined,
      undefined,
      undefined,
      undefined,
      "2026-11-14T07:00:00.000Z",
      undefined,
      undefined,
      ID,
      undefined,
      undefined,
      "ayse",
      null,
      undefined,
    ]);
    expect(
      issuesOf({ user: "a".repeat(129) }, ["user"], (r) => r.user("user"))
    ).toEqual({ user: "Geçerli bir kullanıcı seçin." });
  });

  test("record and party", () => {
    const values: unknown[] = [];
    expect(
      issuesOf(
        {
          ref: { type: "party.account", id: ID },
          none: null,
          noType: { id: ID },
          badId: { type: "party.account", id: "1" },
          array: [],
          party: { type: "party.account", id: ID, name: " Acme " },
          nullParty: null,
          longName: { type: "party.account", id: ID, name: "a".repeat(201) },
          badParty: { type: "x", id: ID, name: "a" },
        },
        [
          "ref",
          "none",
          "noType",
          "badId",
          "array",
          "party",
          "nullParty",
          "longName",
          "badParty",
        ],
        (r) => {
          values.push(r.record("ref"), r.record("none"), r.record("noType"));
          values.push(r.record("badId"), r.record("array"), r.record("x"));
          values.push(
            r.party("party"),
            r.party("nullParty"),
            r.party("longName")
          );
          values.push(r.party("badParty"), r.party("y"));
        }
      )
    ).toEqual({
      noType: "Geçerli bir kayıt türü değil.",
      badId: "Geçerli bir kayıt kimliği değil.",
      array: "Geçerli bir kayıt türü değil.",
      nullParty: "Bu alan zorunlu.",
      "longName.name": "En çok 200 karakter olabilir.",
      badParty: "Geçerli bir kayıt türü değil.",
    });
    expect(values).toEqual([
      { type: "party.account", id: ID },
      null,
      undefined,
      undefined,
      undefined,
      undefined,
      { type: "party.account", id: ID, name: "Acme" },
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  test("integers, booleans, currencies and a choice", () => {
    const values: unknown[] = [];
    expect(
      issuesOf(
        {
          n: 5,
          low: -1,
          high: 11,
          frac: 1.5,
          big: 2 ** 53,
          cleared: null,
          yes: true,
          no: "evet",
          try: "TRY",
          gold: "HAS-G",
          badCurrency: "TL",
          numCurrency: 949,
          pick: "b",
          badPick: "z",
        },
        [
          "n",
          "low",
          "high",
          "frac",
          "big",
          "cleared",
          "yes",
          "no",
          "try",
          "gold",
          "badCurrency",
          "numCurrency",
          "pick",
          "badPick",
        ],
        (r) => {
          values.push(r.integer("n", 0, 10), r.integer("low", 0, 10));
          values.push(r.integer("high", 0, 10), r.integer("frac", 0, 10));
          values.push(
            r.integer("big", 0, Number.MAX_VALUE),
            r.integer("x", 0, 1)
          );
          values.push(
            r.nullableInteger("cleared", 0, 1),
            r.nullableInteger("n", 0, 10)
          );
          values.push(r.boolean("yes"), r.boolean("no"), r.boolean("x"));
          values.push(
            r.currency("try"),
            r.currency("gold"),
            r.currency("badCurrency")
          );
          values.push(r.currency("numCurrency"), r.currency("x"));
          values.push(
            r.oneOf("pick", ["a", "b"], "seç"),
            r.oneOf("badPick", ["a"], "seç")
          );
          values.push(r.oneOf("x", ["a"], "seç"));
        }
      )
    ).toEqual({
      low: "Geçerli bir sayı girin.",
      high: "Geçerli bir sayı girin.",
      frac: "Geçerli bir sayı girin.",
      big: "Geçerli bir sayı girin.",
      no: "Evet ya da hayır seçin.",
      badCurrency: "Geçerli bir para birimi seçin.",
      numCurrency: "Geçerli bir para birimi seçin.",
      badPick: "seç",
    });
    expect(values).toEqual([
      5,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      null,
      5,
      true,
      undefined,
      undefined,
      "TRY",
      "HAS-G",
      undefined,
      undefined,
      undefined,
      "b",
      undefined,
      undefined,
    ]);
  });

  test("keeps the first problem of a field and passes when there is none", () => {
    expect(
      issuesOf({}, [], (r) => {
        r.issue("a", "birinci");
        r.issue("a", "ikinci");
      })
    ).toEqual({ a: "birinci" });
    expect(issuesOf({ a: "x" }, ["a"], (r) => r.has("a"))).toEqual({});
  });
});

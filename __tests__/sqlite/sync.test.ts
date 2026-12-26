import type { DatabaseSync } from "node:sqlite";

import { columnsOf, mergeRows } from "@handijitcom/data";
import type { Row, TableDefinition } from "@handijitcom/data";
import { CASE_FILE_TABLES } from "@handijitcom/domain-case-file/sqlite";
import { describe, expect, test } from "vitest";

import { OPPORTUNITY_TABLES } from "../../lib/sqlite";
import { ALI, createWorld, fromRequest, START } from "../support/world";

// The evidence that the module's synced tables travel between two files: a sync package's
// apply step writes the rows as they are, and a three-way merge keeps two computers' changes.

const own = Object.values(OPPORTUNITY_TABLES).filter((table) => table.syncable);
// The files an opportunity stands on travel with it (the case file module's synced tables).
const synced = [
  ...Object.values(CASE_FILE_TABLES).filter((table) => table.syncable),
  ...own,
];

const columnsFor = (table: TableDefinition): string[] =>
  Object.keys(columnsOf(table)).filter(
    (name) => table.columns[name]?.local !== true
  );

const rowsOf = (db: DatabaseSync, table: TableDefinition): Row[] =>
  db
    .prepare(
      `SELECT ${columnsFor(table).join(", ")} FROM ${table.name} ORDER BY id`
    )
    .all() as Row[];

/** Writes rows into a file as a sync package's apply step would: by id, every declared column. */
const apply = (
  db: DatabaseSync,
  table: TableDefinition,
  rows: readonly Row[]
): void => {
  const columns = columnsFor(table);
  const upsert = db.prepare(
    `INSERT INTO ${table.name} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})
     ON CONFLICT (id) DO UPDATE SET ${columns
       .filter((name) => name !== "id")
       .map((name) => `${name} = excluded.${name}`)
       .join(", ")}`
  );
  for (const row of rows)
    upsert.run(...columns.map((name) => row[name] as string | number | null));
};

/** A whole package from one file applied to another. */
const applyAll = (from: DatabaseSync, to: DatabaseSync): void => {
  to.exec("PRAGMA defer_foreign_keys = ON");
  to.exec("BEGIN");
  for (const table of synced) apply(to, table, rowsOf(from, table));
  to.exec("COMMIT");
};

describe("sync between two files", () => {
  test("migrates an empty database to the module's tables, once", () => {
    const { db } = createWorld();
    expect(db.prepare("SELECT version FROM opportunity_schema").get()).toEqual({
      version: 2,
    });
    db.close();
  });

  test("round trip of opportunities, lost reasons and contact roles between two files through a sync package's apply and merge", () => {
    const a = createWorld();
    const b = createWorld({ start: START + 500_000 });
    const made = a.service.opportunities.save(fromRequest());
    a.service.contacts.save(made.id, { contact: ALI, role: "user" });
    a.service.lostReasons.define("brand", { label: "Marka tercihi" });
    const deferred = a.service.opportunities.save(fromRequest());
    a.service.opportunities.defer(deferred.id, {
      period: "2027",
      periodStart: "2027-04-01",
    });

    // The package from A applied to B: the same rows, the same opportunity read from them.
    applyAll(a.db, b.db);
    for (const table of own)
      expect(rowsOf(b.db, table)).toEqual(rowsOf(a.db, table));
    // The waiting days are read on each computer's clock; everything else is the same.
    expect({
      ...b.service.opportunities.get(made.id),
      waiting: null,
    }).toEqual({ ...a.service.opportunities.get(made.id), waiting: null });
    expect(b.service.contacts.list(made.id)).toEqual(
      a.service.contacts.list(made.id)
    );
    expect(b.service.lostReasons.list().map((each) => each.code)).toContain(
      "brand"
    );

    // Both change the opportunity: the decision day on A, the expected amount on B; a three-way
    // merge keeps both.
    const base = rowsOf(a.db, OPPORTUNITY_TABLES.opportunity).find(
      (row) => row.id === made.id
    ) as Row;
    a.service.opportunities.save({
      id: made.id,
      version: 1,
      decisionDate: "2027-01-10",
    });
    b.service.opportunities.save({
      id: made.id,
      version: 1,
      expectedAmount: 1_000_000,
    });
    const pick = (db: DatabaseSync) =>
      rowsOf(db, OPPORTUNITY_TABLES.opportunity).find(
        (row) => row.id === made.id
      ) as Row;
    const merged = mergeRows({
      table: OPPORTUNITY_TABLES.opportunity,
      base,
      local: { row: pick(b.db), node: "b" },
      incoming: { row: pick(a.db), node: "a" },
      mergedAt: new Date(START + 600_000).toISOString(),
    });
    expect(merged.outcome).toBe("merged");
    apply(a.db, OPPORTUNITY_TABLES.opportunity, [merged.row]);
    apply(b.db, OPPORTUNITY_TABLES.opportunity, [merged.row]);
    for (const { service } of [a, b])
      expect(service.opportunities.get(made.id)).toMatchObject({
        decisionDate: "2027-01-10",
        expectedAmount: 1_000_000,
      });

    // The reopening timer on A travels to B, where it does not run again (S32).
    expect(
      a.service.opportunities.reopenDue({ today: "2027-03-02" }).reopened
    ).toHaveLength(1);
    applyAll(a.db, b.db);
    expect(
      b.service.opportunities.reopenDue({ today: "2027-03-02" }).reopened
    ).toEqual([]);
    expect(b.service.opportunities.get(deferred.id)?.deferral?.reopened).toBe(
      true
    );
  });
});

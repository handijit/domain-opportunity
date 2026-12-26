import { DatabaseSync } from "node:sqlite";

import { migrateDataTables } from "@handijitcom/data/sqlite";
import { describe, expect, test } from "vitest";

import {
  migrateOpportunitySchema,
  OPPORTUNITY_MODULE,
  OPPORTUNITY_SCHEMA_SQL,
  OPPORTUNITY_SCHEMA_STEPS,
  OPPORTUNITY_SCHEMA_VERSION,
  OPPORTUNITY_TABLES,
  opportunitySchemaVersion,
} from "../../lib/sqlite";
import { createWorld, fromRequest } from "../support/world";

describe("migrateOpportunitySchema", () => {
  test("creates the tables once and records the version", () => {
    const db = new DatabaseSync(":memory:");
    migrateDataTables(db);
    expect(opportunitySchemaVersion(db)).toBe(0);
    expect(migrateOpportunitySchema(db)).toEqual({ from: 0, to: 2 });
    expect(
      migrateOpportunitySchema(db, { transaction: (work) => work() })
    ).toEqual({
      from: 2,
      to: 2,
    });
    expect(opportunitySchemaVersion(db)).toBe(OPPORTUNITY_SCHEMA_VERSION);
    const tables = (
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'opportunity_%' ORDER BY name"
        )
        .all() as { name: string }[]
    ).map((row) => row.name);
    expect(tables).toEqual([
      "opportunity_contact_role",
      "opportunity_lost_reason",
      "opportunity_opportunity",
      "opportunity_schema",
    ]);
  });

  test("declares the tables in sync order with the money's scale", () => {
    expect(Object.keys(OPPORTUNITY_TABLES)).toEqual([
      "lostReason",
      "opportunity",
      "contactRole",
      "schema",
    ]);
    expect(OPPORTUNITY_TABLES.opportunity.columns.expected_amount?.scale).toBe(
      "kurus"
    );
    expect(OPPORTUNITY_TABLES.lostReason.columns.code?.businessKey).toBe(true);
  });

  test("step 1 is as released, and the module an engine's chain takes runs after casefile", () => {
    expect(OPPORTUNITY_SCHEMA_STEPS).toHaveLength(2);
    expect(OPPORTUNITY_SCHEMA_STEPS[0]).toBe(OPPORTUNITY_SCHEMA_SQL);
    expect(OPPORTUNITY_MODULE).toEqual({
      name: "opportunity",
      layer: "domain",
      tables: Object.values(OPPORTUNITY_TABLES),
      steps: OPPORTUNITY_SCHEMA_STEPS,
      after: ["casefile"],
    });
    expect(Object.isFrozen(OPPORTUNITY_MODULE)).toBe(true);
  });

  test("the database holds its own rules: one opportunity per file, both halves of a reference, a source", () => {
    const { db, service } = createWorld();
    const made = service.opportunities.save(fromRequest());
    const insert = (columns: string, values: string) => () =>
      db
        .prepare(
          `INSERT INTO opportunity_opportunity (id, version, created_at, updated_at, file_id, source${columns}) VALUES ('0193a3c4-7e21-7a3b-9c4d-0000000000f1', 1, 'x', 'x', '${made.fileId}', 'request'${values})`
        )
        .run();
    expect(insert("", "")).toThrow(/UNIQUE/);
    db.prepare("UPDATE opportunity_opportunity SET deleted_at = 'x'").run();
    expect(insert(", origin_type", ", 'service.request'")).toThrow(/CHECK/);
    expect(insert(", expected_amount", ", -1")).toThrow(/CHECK/);
    expect(insert(", decision_date", ", '2026'")).toThrow(/CHECK/);
    expect(insert(", deferred_period", ", '2027'")).toThrow(/CHECK/);
    expect(insert(", currency", ", 'TL'")).toThrow(/CHECK/);
    expect(insert("", "")).not.toThrow();
  });
});

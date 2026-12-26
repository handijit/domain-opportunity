import {
  COMMON_COLUMNS_SQL,
  liveUniqueIndexSql,
  migrateModule,
  moduleSchemaVersion,
  SEARCH_COLUMN_SQL,
} from "@handijitcom/data/sqlite";
import type {
  ModuleStep,
  SqlConnection,
  Transaction,
} from "@handijitcom/data/sqlite";

import { OPPORTUNITY_TABLES } from "./tables";

/** A polymorphic reference (ORTAK §2): both columns, or neither. */
const pair = (role: string): string =>
  `CHECK ((${role}_type IS NULL) = (${role}_id IS NULL)),
  CHECK (${role}_id IS NULL OR length(${role}_id) = 36)`;

/**
 * The module's tables, one schema step (declared in `OPPORTUNITY_TABLES`).
 *
 * - `opportunity_lost_reason`: the company's lost reasons, the code unique among live rows.
 * - `opportunity_opportunity`: one per `@handijitcom/domain-case-file` file (its stages, owner
 *   and board are the file's); the money is the currency's minor unit (ORTAK §4); a deferral
 *   keeps its period, the period's first day, the reopening day and the stage to go back to;
 *   `reopened_period` is the period the timer reopened it for, once; the won amount (`ciro`)
 *   with its currency while it is won; `file_version`, the file's version its last write left,
 *   so every write through this package, the file's fields and stage moves too, raises the
 *   opportunity's version (its optimistic lock, ORTAK §3).
 * - `opportunity_contact_role`: one row per opportunity and contact among live rows.
 */
const OPPORTUNITY_SCHEMA_SQL = `
CREATE TABLE opportunity_lost_reason (
  ${COMMON_COLUMNS_SQL},
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  label_sort TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  ${SEARCH_COLUMN_SQL}
);
${liveUniqueIndexSql("opportunity_lost_reason_code_idx", "opportunity_lost_reason", ["code"])};

CREATE TABLE opportunity_opportunity (
  ${COMMON_COLUMNS_SQL},
  file_id TEXT NOT NULL REFERENCES casefile_file (id),
  source TEXT NOT NULL CHECK (source <> ''),
  origin_type TEXT,
  origin_id TEXT,
  location_type TEXT,
  location_id TEXT,
  object_type TEXT,
  object_id TEXT,
  expected_amount INTEGER CHECK (expected_amount IS NULL OR expected_amount >= 0),
  currency TEXT NOT NULL DEFAULT 'TRY' CHECK (length(currency) BETWEEN 3 AND 8),
  decision_date TEXT CHECK (decision_date IS NULL OR length(decision_date) = 10),
  last_contact_at TEXT,
  deferred_period TEXT,
  period_start TEXT,
  reopen_date TEXT,
  reopen_stage TEXT,
  reopened_period TEXT,
  lost_reason_id TEXT REFERENCES opportunity_lost_reason (id),
  lost_note TEXT NOT NULL DEFAULT '',
  won_amount INTEGER CHECK (won_amount IS NULL OR won_amount >= 0),
  won_currency TEXT CHECK (won_currency IS NULL OR length(won_currency) BETWEEN 3 AND 8),
  file_version INTEGER NOT NULL DEFAULT 1 CHECK (file_version >= 1),
  ${SEARCH_COLUMN_SQL},
  ${pair("origin")},
  ${pair("location")},
  ${pair("object")},
  CHECK ((deferred_period IS NULL) = (reopen_date IS NULL)),
  CHECK ((deferred_period IS NULL) = (period_start IS NULL)),
  CHECK ((won_amount IS NULL) = (won_currency IS NULL))
);
${liveUniqueIndexSql("opportunity_opportunity_file_idx", "opportunity_opportunity", ["file_id"])};
CREATE INDEX opportunity_opportunity_source_idx
  ON opportunity_opportunity (source) WHERE deleted_at IS NULL;
CREATE INDEX opportunity_opportunity_origin_idx
  ON opportunity_opportunity (origin_type, origin_id) WHERE deleted_at IS NULL;
CREATE INDEX opportunity_opportunity_object_idx
  ON opportunity_opportunity (object_type, object_id) WHERE deleted_at IS NULL;
CREATE INDEX opportunity_opportunity_decision_idx
  ON opportunity_opportunity (decision_date) WHERE deleted_at IS NULL;
CREATE INDEX opportunity_opportunity_reopen_idx
  ON opportunity_opportunity (reopen_date) WHERE deleted_at IS NULL;
CREATE INDEX opportunity_opportunity_lost_idx
  ON opportunity_opportunity (lost_reason_id) WHERE deleted_at IS NULL;
CREATE INDEX opportunity_opportunity_created_idx
  ON opportunity_opportunity (created_at);

CREATE TABLE opportunity_contact_role (
  ${COMMON_COLUMNS_SQL},
  opportunity_id TEXT NOT NULL REFERENCES opportunity_opportunity (id),
  contact_type TEXT NOT NULL,
  contact_id TEXT NOT NULL CHECK (length(contact_id) = 36),
  contact_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role <> ''),
  note TEXT NOT NULL DEFAULT '',
  ${SEARCH_COLUMN_SQL}
);
${liveUniqueIndexSql("opportunity_contact_role_idx", "opportunity_contact_role", ["opportunity_id", "contact_type", "contact_id"])};
CREATE INDEX opportunity_contact_role_contact_idx
  ON opportunity_contact_role (contact_type, contact_id) WHERE deleted_at IS NULL;
`;

/**
 * Version 2: the contacts recorded on an opportunity, so that one taken back gives the last contact
 * its earlier day again. One recorded before this step is known by `last_contact_at` alone.
 */
const CONTACT_LOG_SQL = `
ALTER TABLE opportunity_opportunity ADD COLUMN contact_log TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(contact_log));
`;

/** The steps, in order: step `n` takes the tables from version `n - 1` to `n`. */
const OPPORTUNITY_SCHEMA_STEPS: readonly ModuleStep[] = Object.freeze([
  OPPORTUNITY_SCHEMA_SQL,
  CONTACT_LOG_SQL,
]);

/** The version this package's service expects. */
const OPPORTUNITY_SCHEMA_VERSION = OPPORTUNITY_SCHEMA_STEPS.length;

/** Options of `migrateOpportunitySchema`. */
type MigrateOpportunityOptions = {
  /** The host's transaction helper; default savepoints, which nest in the host's transaction. */
  transaction?: Transaction;
};

/**
 * Brings the module's tables to `OPPORTUNITY_SCHEMA_VERSION` with `@handijitcom/data`'s module
 * migration (`migrateModule`, version in `opportunity_schema`), inside one transaction.
 * Idempotent. Call it after `migrateDataTables` and `@handijitcom/domain-case-file`'s
 * `migrateCaseFileSchema` (its files are referred to). A database newer than this package throws
 * data's `SchemaTooNewError` instead of being changed.
 */
const migrateOpportunitySchema = (
  db: SqlConnection,
  { transaction }: MigrateOpportunityOptions = {}
): { from: number; to: number } =>
  migrateModule(db, {
    name: "opportunity",
    steps: OPPORTUNITY_SCHEMA_STEPS,
    ...(transaction === undefined ? {} : { transaction }),
  });

/**
 * The module as an engine's migration chain takes it (`@handijitcom/engine-kit`'s
 * `defineEngineModule`): its name, layer, tables and steps, after `casefile` (an opportunity's
 * file is a foreign key to `casefile_file`). `opportunity_schema`, the version table, is among
 * the tables.
 */
const OPPORTUNITY_MODULE = Object.freeze({
  name: "opportunity",
  layer: "domain",
  tables: Object.freeze(Object.values(OPPORTUNITY_TABLES)),
  steps: OPPORTUNITY_SCHEMA_STEPS,
  after: Object.freeze(["casefile"]),
} as const);

/** The version of the module's tables in `db` (0: none). Reads only. */
const opportunitySchemaVersion = (db: SqlConnection): number =>
  moduleSchemaVersion(db, "opportunity");

export {
  migrateOpportunitySchema,
  OPPORTUNITY_MODULE,
  OPPORTUNITY_SCHEMA_SQL,
  OPPORTUNITY_SCHEMA_STEPS,
  OPPORTUNITY_SCHEMA_VERSION,
  opportunitySchemaVersion,
};
export type { MigrateOpportunityOptions };

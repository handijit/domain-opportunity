#!/bin/sh
# The gate measures the source; this measures the tarball a consumer installs. It packs the built
# package, installs the tarball into an empty project with its peers from npm, loads both entries
# by their published names as an ES module and as CommonJS, and runs real work through them: a
# migrated file where an opportunity from a call is deferred, reopened by the timer once, lost for
# price, and counted in the conversion report.
# Run it after `npm run build`. Network access is needed for the peers.
set -e

ROOT="$(pwd)"
TARBALL="$ROOT/$(npm pack --silent | tail -n 1)"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"; rm -f "$TARBALL"' EXIT
cd "$WORK"
npm init -y >/dev/null
npm install --ignore-scripts --no-audit --no-fund --loglevel=error \
  "$TARBALL" "@handijitcom/domain-case-file@^1.0.0" "@handijitcom/data@^2.1.0" \
  "@handijitcom/workflow@^1.1.0" "@handijitcom/access@^1.1.0" "@handijitcom/date@^1.0.0" \
  "@handijitcom/decimal@^1.0.0" "@handijitcom/tr@^1.1.0" "@handijitcom/tr-codes@^1.0.0" \
  "@handijitcom/formula@^1.0.0"

cat > esm.mjs <<'JS'
import { DatabaseSync } from "node:sqlite";

import { mergePermissions } from "@handijitcom/access";
import { createDataContext, migrateDataTables } from "@handijitcom/data/sqlite";
import { CASE_FILE_PERMISSIONS, CASE_FILE_TYPE, CASE_FILE_WORKFLOW } from "@handijitcom/domain-case-file";
import { createCaseFileService, migrateCaseFileSchema } from "@handijitcom/domain-case-file/sqlite";
import { WORKFLOW_PERMISSIONS } from "@handijitcom/workflow";
import { createWorkflowService, migrateWorkflowSchema } from "@handijitcom/workflow/sqlite";
import { createPermissionTable } from "@handijitcom/workflow/testing";
import { isOpportunityError } from "@handijitcom/domain-opportunity";
import { createOpportunityService, migrateOpportunitySchema, OPPORTUNITY_MODULE } from "@handijitcom/domain-opportunity/sqlite";

const db = new DatabaseSync(":memory:");
migrateDataTables(db);
migrateWorkflowSchema(db);
migrateCaseFileSchema(db);
migrateOpportunitySchema(db);
const data = createDataContext(db, { actor: () => "ayse" });
const cases = createCaseFileService(data, { workflow: () => workflow });
const workflow = createWorkflowService(data, {
  workflows: [CASE_FILE_WORKFLOW],
  subjects: { [CASE_FILE_TYPE]: cases.subject },
  permissions: createPermissionTable({ ayse: ["*"] }),
  permissionRegistry: mergePermissions(WORKFLOW_PERMISSIONS, CASE_FILE_PERMISSIONS),
});
cases.fileTypes.define("sales", {
  stages: [
    { key: "new", label: "Yeni" },
    { key: "quoted", label: "Teklif" },
    { key: "deferred", label: "Ertelendi", state: "on_hold" },
    { key: "won", label: "Kazanıldı", state: "done" },
    { key: "lost", label: "Kaybedildi", state: "cancelled" },
  ],
});
const sales = createOpportunityService(data, { caseFiles: cases, reopenStage: "quoted" });
sales.lostReasons.define("price", { label: "Fiyat" });
const made = sales.opportunities.save({
  type: "sales",
  party: { type: "party.account", id: "0193a3c4-7e21-7a3b-9c4d-2f1e0b9a8c71", name: "Acme" },
  source: "request",
  expectedAmount: 12_500_000,
});
sales.opportunities.defer(made.id, { period: "2099", periodStart: "2099-04-01" });
const first = sales.opportunities.reopenDue({ today: "2099-03-02" });
const second = sales.opportunities.reopenDue({ today: "2099-03-02" });
let reason;
try {
  sales.opportunities.markLost(made.id, { reason: "unknown" });
} catch (error) {
  if (isOpportunityError(error)) reason = error.details.reason;
}
sales.opportunities.markLost(made.id, { reason: "price" });
const report = sales.reports.lost({ from: "2000-01-01", to: "2199-12-31" });
if (
  first.reopened[0]?.opportunity.stage !== "quoted" ||
  second.reopened.length !== 0 ||
  reason !== "lostReasonNotFound" ||
  report.rows[0]?.reason?.code !== "price" ||
  OPPORTUNITY_MODULE.after[0] !== "casefile"
)
  throw new Error("ESM: the entries do not work together");
console.log("@handijitcom/domain-opportunity and its /sqlite entry: ESM OK");
JS

cat > cjs.cjs <<'JS'
const { DatabaseSync } = require("node:sqlite");

const { migrateDataTables } = require("@handijitcom/data/sqlite");
const { migrateCaseFileSchema } = require("@handijitcom/domain-case-file/sqlite");
const { OpportunityError, reopenDateOf } = require("@handijitcom/domain-opportunity");
const { migrateOpportunitySchema, OPPORTUNITY_SCHEMA_VERSION } = require("@handijitcom/domain-opportunity/sqlite");

if (new OpportunityError("x", "NOT_FOUND").name !== "OpportunityError" || reopenDateOf("2027-04-01", 30) !== "2027-03-02")
  throw new Error("CJS: the pure entry is broken");
const db = new DatabaseSync(":memory:");
migrateDataTables(db);
migrateCaseFileSchema(db);
if (migrateOpportunitySchema(db).to !== OPPORTUNITY_SCHEMA_VERSION)
  throw new Error("CJS: the sqlite entry is broken");
console.log("@handijitcom/domain-opportunity and its /sqlite entry: CJS OK");
JS

node esm.mjs
node cjs.cjs

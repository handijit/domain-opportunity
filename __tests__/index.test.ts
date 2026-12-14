import { describe, expect, test } from "vitest";

import * as pure from "../lib/index";
import * as sqlite from "../lib/sqlite";

const names = (module: object): string[] => Object.keys(module).sort();

// The sentinel of the public contract: a name that appears or disappears here is a release
// decision (minor or major), never an accident.
describe("the public API", () => {
  test("sentinel: the pure entry exports exactly its documented names", () => {
    expect(names(pure)).toEqual(
      [
        "CODE",
        "CONTACT_ROLE_TYPE",
        "DEFAULT_CURRENCY",
        "DEFAULT_LIMIT",
        "DEFAULT_REOPEN_LEAD_DAYS",
        "DEFAULT_REOPEN_LIMIT",
        "LIMITS",
        "LOST_REASON_TYPE",
        "MAX_AMOUNT",
        "MAX_LEAD_DAYS",
        "MAX_LIMIT",
        "OPPORTUNITY_REFUSAL_CODES",
        "OPPORTUNITY_SOURCES",
        "OPPORTUNITY_TEXTS",
        "OPPORTUNITY_TYPE",
        "OpportunityError",
        "fillText",
        "isOpportunityError",
        "mergeOpportunityTexts",
        "opportunityError",
        "ratePct2",
        "readInput",
        "reopenDateOf",
        "reviveOpportunityError",
        "totalsByCurrency",
      ].sort()
    );
  });

  test("sentinel: the SQLite entry exports exactly its documented names", () => {
    expect(names(sqlite)).toEqual(
      [
        "OPPORTUNITY_MODULE",
        "OPPORTUNITY_SCHEMA_SQL",
        "OPPORTUNITY_SCHEMA_STEPS",
        "OPPORTUNITY_SCHEMA_VERSION",
        "OPPORTUNITY_TABLES",
        "createOpportunityService",
        "migrateOpportunitySchema",
        "opportunitySchemaVersion",
      ].sort()
    );
  });
});

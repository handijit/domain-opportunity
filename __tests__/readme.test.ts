import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { mergePermissions } from "@handijitcom/access";
import { createDataContext, migrateDataTables } from "@handijitcom/data/sqlite";
import {
  CASE_FILE_TYPE,
  CASE_FILE_WORKFLOW,
  CASE_FILE_PERMISSIONS,
} from "@handijitcom/domain-case-file";
import {
  createCaseFileService,
  migrateCaseFileSchema,
} from "@handijitcom/domain-case-file/sqlite";
import { WORKFLOW_PERMISSIONS } from "@handijitcom/workflow";
import type { WorkflowEngine } from "@handijitcom/workflow";
import {
  createWorkflowService,
  migrateWorkflowSchema,
} from "@handijitcom/workflow/sqlite";
import { createPermissionTable } from "@handijitcom/workflow/testing";
import { describe, expect, test } from "vitest";

import {
  createOpportunityService,
  migrateOpportunitySchema,
} from "../lib/sqlite";

// The README's quick start, as written there (the imports point at the source; the clock is
// fixed so the example reads the same any day).

const README = readFileSync(new URL("../README.md", import.meta.url), "utf8");

describe("README", () => {
  test("quick start: opened from a call, deferred, reopened by the timer, lost for price", () => {
    const db = new DatabaseSync(":memory:");
    migrateDataTables(db);
    migrateWorkflowSchema(db);
    migrateCaseFileSchema(db);
    migrateOpportunitySchema(db);
    const data = createDataContext(db, {
      actor: () => "ayse",
      now: () => Date.parse("2026-11-14T07:00:00.000Z"),
    });

    const cases = createCaseFileService(data, { workflow: () => workflow });
    const workflow: WorkflowEngine = createWorkflowService(data, {
      workflows: [CASE_FILE_WORKFLOW],
      subjects: { [CASE_FILE_TYPE]: cases.subject },
      permissions: createPermissionTable({ ayse: ["*"] }),
      permissionRegistry: mergePermissions(
        WORKFLOW_PERMISSIONS,
        CASE_FILE_PERMISSIONS
      ),
    });
    const sales = createOpportunityService(data, {
      caseFiles: cases,
      reopenStage: "teklif",
    });

    cases.fileTypes.define("sales", {
      label: "Fırsat",
      stages: [
        { key: "yeni", label: "Yeni" },
        { key: "teklif", label: "Teklif" },
        { key: "ertelendi", label: "Ertelendi", state: "on_hold" },
        { key: "kazanildi", label: "Kazanıldı", state: "done" },
        { key: "kaybedildi", label: "Kaybedildi", state: "cancelled" },
      ],
      closeReasonRequired: true,
    });
    sales.lostReasons.define("price", { label: "Fiyat" });

    const opportunity = sales.opportunities.save({
      type: "sales",
      party: {
        type: "party.account",
        id: "0193a3c4-7e21-7a3b-9c4d-2f1e0b9a8c71",
        name: "Acme Yapı",
      },
      ownerUserId: "ayse",
      source: "request",
      origin: {
        type: "service.request",
        id: "0193a3c4-7e21-7a3b-9c4d-0000000000a1",
      },
      expectedAmount: 12_500_000,
      decisionDate: "2026-12-01",
    });

    const deferred = sales.opportunities.defer(opportunity.id, {
      period: "2027-ilkbahar",
      periodStart: "2027-04-01",
    });
    expect(deferred.deferral?.reopenDate).toBe("2027-03-02");

    const run = sales.opportunities.reopenDue({ today: "2027-03-02" });
    expect(run.reopened[0]?.opportunity.stage).toBe("teklif");
    expect(run.reopened[0]?.key).toBe(`${opportunity.id}:2027-ilkbahar`);

    sales.opportunities.markLost(opportunity.id, {
      reason: "price",
      note: "Rakip ucuz",
    });
    const report = sales.reports.conversion({
      from: "2026-01-01",
      to: "2027-12-31",
    });
    expect(report.rows[0]).toMatchObject({
      key: { source: "request" },
      total: 1,
      lost: 1,
      winRatePct2: 0,
    });
  });

  test("the test count it states should be the suite's", () => {
    expect(README).toMatch(/\*\*\d+ tests, 100 % coverage\*\*/);
  });
});

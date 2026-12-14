import { DatabaseSync } from "node:sqlite";

import { mergePermissions } from "@handijitcom/access";
import { createDataContext, migrateDataTables } from "@handijitcom/data/sqlite";
import type { DataContext } from "@handijitcom/data/sqlite";
import {
  CASE_FILE_TYPE,
  CASE_FILE_WORKFLOW,
  CASE_FILE_PERMISSIONS,
} from "@handijitcom/domain-case-file";
import type {
  CaseFileService,
  FileTypeInput,
  PartyRef,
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

import type { OpportunityError, OpportunityInput } from "../../lib/index";
import {
  createOpportunityService,
  migrateOpportunitySchema,
} from "../../lib/sqlite";
import type { OpportunityServiceOptions } from "../../lib/sqlite";

/** 14 November 2026, 10:00 in Istanbul. */
const START = Date.parse("2026-11-14T07:00:00.000Z");
const DAY = 86_400_000;

/** A service engine's opportunity pipeline (`sales.opportunity`). */
const SALES: FileTypeInput = {
  label: "Fırsat",
  stages: [
    { key: "yeni", label: "Yeni" },
    { key: "kesif", label: "Keşif", waitDays: 2, alertDays: 5 },
    { key: "teklif", label: "Teklif" },
    { key: "dusunuyor", label: "Düşünüyor" },
    { key: "ertelendi", label: "Ertelendi", state: "on_hold" },
    { key: "sezon", label: "Sezona kaldı", state: "on_hold" },
    { key: "kazanildi", label: "Kazanıldı", state: "done" },
    { key: "kaybedildi", label: "Kaybedildi", state: "cancelled" },
    { key: "vazgecti", label: "Vazgeçti", state: "cancelled" },
  ],
  waitDays: 3,
  closeReasonRequired: true,
};

/** A project pipeline: no on-hold stage. */
const PROJECT: FileTypeInput = {
  label: "Proje",
  stages: [
    { key: "yeni", label: "Yeni" },
    { key: "gorusuldu", label: "Görüşüldü" },
    { key: "siparis", label: "Sipariş", state: "done" },
    { key: "kayip", label: "Kayıp", state: "cancelled" },
  ],
  waitDays: null,
  closeReasonRequired: true,
};

/** Two accounts and a contact of `@handijitcom/domain-party`. */
const ACME: PartyRef = {
  type: "party.account",
  id: "0193a3c4-7e21-7a3b-9c4d-2f1e0b9a8c71",
  name: "Acme Yapı",
};
const BETA: PartyRef = {
  type: "party.account",
  id: "0193a3c4-7e21-7a3b-9c4d-2f1e0b9a8c72",
  name: "Beta Site Yönetimi",
};
const ALI: PartyRef = {
  type: "party.contact",
  id: "0193a3c4-7e21-7a3b-9c4d-2f1e0b9a8c81",
  name: "Ali Veli",
};

/** Records of the engines' other modules an opportunity refers to. */
const REQUEST = {
  type: "service.request",
  id: "0193a3c4-7e21-7a3b-9c4d-0000000000a1",
};
const WORK_ORDER = {
  type: "workorder.work_order",
  id: "0193a3c4-7e21-7a3b-9c4d-0000000000b1",
};
const LOCATION = {
  type: "party.location",
  id: "0193a3c4-7e21-7a3b-9c4d-0000000000c1",
};
const LIFT = {
  type: "asset.object",
  id: "0193a3c4-7e21-7a3b-9c4d-0000000000d1",
};
const ORDER = {
  type: "commercialdocument.document",
  id: "0193a3c4-7e21-7a3b-9c4d-0000000000e1",
};

/** A sales opportunity with ACME from a request, 125 000,00 TL expected. */
const fromRequest = (
  over: Partial<OpportunityInput> = {}
): OpportunityInput => ({
  type: "sales",
  party: ACME,
  ownerUserId: "ayse",
  source: "request",
  origin: REQUEST,
  expectedAmount: 12_500_000,
  ...over,
});

type WorldOptions = Partial<Omit<OpportunityServiceOptions, "caseFiles">> & {
  start?: number;
  path?: string;
  /** Wraps the case file service the opportunity service gets (a failing stand-in). */
  wrap?: (service: CaseFileService) => CaseFileService;
};

/** One file: data, workflow, case files (both types defined) and the opportunity service. */
const createWorld = (options: WorldOptions = {}) => {
  const { start, path, wrap, ...serviceOptions } = options;
  const db = new DatabaseSync(path ?? ":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  migrateDataTables(db);
  migrateWorkflowSchema(db);
  migrateCaseFileSchema(db);
  migrateOpportunitySchema(db);
  let time = start ?? START;
  const data: DataContext = createDataContext(db, {
    now: () => (time += 1_000),
    actor: () => "ayse",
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
  cases.fileTypes.define("sales", SALES);
  cases.fileTypes.define("project", PROJECT);
  const service = createOpportunityService(data, {
    caseFiles: wrap === undefined ? cases : wrap(cases),
    ...serviceOptions,
  });
  service.lostReasons.define("price", { label: "Fiyat", sortOrder: 1 });
  service.lostReasons.define("delivery", {
    label: "Teslim süresi",
    sortOrder: 2,
  });
  return {
    db,
    data,
    cases,
    workflow,
    service,
    /** Moves the clock by whole days. */
    advance: (days: number): void => {
      time += days * DAY;
    },
    /** Sets the clock to 10:00 in Istanbul on `day`. */
    setDay: (day: string): void => {
      time = Date.parse(`${day}T07:00:00.000Z`);
    },
  };
};
type World = ReturnType<typeof createWorld>;

/** The refusal `work` throws. */
const refusal = (work: () => unknown): OpportunityError => {
  try {
    work();
  } catch (error) {
    return error as OpportunityError;
  }
  throw new Error("nothing was refused");
};

/** The field errors of a refusal, as a form reads them. */
const fieldsOf = (work: () => unknown): Record<string, string> =>
  Object.fromEntries(
    refusal(work).fields.map(({ field, message }) => [field, message])
  );

export type { World };
export {
  ACME,
  ALI,
  PROJECT,
  BETA,
  createWorld,
  DAY,
  ORDER,
  fieldsOf,
  fromRequest,
  LIFT,
  LOCATION,
  refusal,
  REQUEST,
  SALES,
  START,
  WORK_ORDER,
};

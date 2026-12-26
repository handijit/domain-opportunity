import { isId, searchWords } from "@handijitcom/data";
import type { Row } from "@handijitcom/data";
import { createStore, fixedId, readCompany } from "@handijitcom/data/sqlite";
import type { DataContext, SqlValue } from "@handijitcom/data/sqlite";
import { dayOf } from "@handijitcom/domain-case-file";
import type {
  CaseFile,
  CaseFileService,
  CaseFileState,
  FileType,
  FileTypeStage,
  RecordRef,
} from "@handijitcom/domain-case-file";
import {
  CONTACT_ROLE_TYPE,
  DEFAULT_CURRENCY,
  DEFAULT_LIMIT,
  DEFAULT_REOPEN_LEAD_DAYS,
  DEFAULT_REOPEN_LIMIT,
  LIMITS,
  LOST_REASON_TYPE,
  MAX_AMOUNT,
  MAX_LEAD_DAYS,
  MAX_LIMIT,
  mergeOpportunityTexts,
  opportunityError,
  readInput,
  reopenDateOf,
} from "@handijitcom/domain-opportunity";
import type {
  ContactRole,
  Opportunity,
  OpportunityBoard,
  OpportunityService,
  OpportunitySort,
  OpportunityTextOverrides,
  OpportunityRefusal,
  ReopenRun,
} from "@handijitcom/domain-opportunity";
import { sortKeyTr } from "@handijitcom/tr";
import type { FieldIssue } from "@handijitcom/data";

import { createReports } from "./reports";
import {
  OPPORTUNITY_SELECT,
  textOrNull,
  toContactRole,
  toLostReason,
  toOpportunity,
} from "./rows";
import { OPPORTUNITY_TABLES } from "./tables";
import { createSubjectMover } from "./subject-move";
import type { SubjectMover } from "./subject-move";

/** A contact of an opportunity's `contact_log`: its moment and what recorded it. */
type RecordedContact = { readonly at: string; readonly source: string | null };

/** Options of `createOpportunityService`. */
type OpportunityServiceOptions = {
  /**
   * The program's case file service (`createCaseFileService` of `@handijitcom/domain-case-file`):
   * an opportunity's file, its stages, board, tasks and attachments. A function is read on every
   * call, so the services can be made in any order.
   */
  caseFiles: CaseFileService | (() => CaseFileService);
  /** The company's IANA time zone; default `data_company.time_zone`, else `Europe/Istanbul`. */
  timeZone?: string | (() => string);
  /**
   * Days before an application period begins that a deferred opportunity reopens (the engine's
   * setting); default 30. A function is read on every deferral.
   */
  reopenLeadDays?: number | (() => number);
  /**
   * The open stage a deferred opportunity returns to when its type has it (`teklif`) and the
   * deferral named none; else the type's first open stage.
   */
  reopenStage?: string;
  /** The program's words over `OPPORTUNITY_TEXTS`. */
  texts?: OpportunityTextOverrides;
};

const DEFAULT_TIME_ZONE = "Europe/Istanbul";

const SORTS: readonly OpportunitySort[] = [
  "newest",
  "decisionDate",
  "expectedAmount",
  "lastContact",
  "reopenDate",
];

/** Each sort's `ORDER BY`: empty values last, the id last of all so a page never shuffles. */
const ORDER: Readonly<Record<OpportunitySort, string>> = {
  newest: "o.created_at DESC, o.id DESC",
  decisionDate: "o.decision_date IS NULL, o.decision_date, o.id",
  expectedAmount: "o.expected_amount IS NULL, o.expected_amount DESC, o.id",
  lastContact: "o.last_contact_at IS NULL, o.last_contact_at DESC, o.id",
  reopenDate: "o.reopen_date IS NULL, o.reopen_date, o.id",
};

const STATES: readonly CaseFileState[] = [
  "open",
  "on_hold",
  "done",
  "cancelled",
];

/** The fields of a save that are the file's (`@handijitcom/domain-case-file`), not the module's. */
const FILE_FIELDS = [
  "title",
  "reference",
  "party",
  "ownerUserId",
  "note",
] as const;

/**
 * The opportunity service over the host's `@handijitcom/data` context (`createDataContext` in the
 * data process), after `migrateDataTables`, the case file module's migrations and
 * `migrateOpportunitySchema` ran. Every write runs in one synchronous transaction nested in the
 * caller's: the opportunity's row and its file's step (through the case file service) go
 * together or not at all.
 */
const createOpportunityService = (
  context: DataContext,
  options: OpportunityServiceOptions
): OpportunityService & SubjectMover => {
  if (typeof options !== "object" || options === null)
    throw new TypeError("opportunity: the service needs its options");
  const given = options.caseFiles as unknown;
  if (
    typeof given !== "function" &&
    (typeof given !== "object" ||
      given === null ||
      typeof (given as CaseFileService).files !== "object")
  )
    throw new TypeError(
      "opportunity: options.caseFiles must be the program's case file service (createCaseFileService) or a function that answers it"
    );
  const leadDaysOf = (): number => {
    const value =
      typeof options.reopenLeadDays === "function"
        ? options.reopenLeadDays()
        : (options.reopenLeadDays ?? DEFAULT_REOPEN_LEAD_DAYS);
    if (!Number.isInteger(value) || value < 0 || value > MAX_LEAD_DAYS)
      throw new TypeError(
        `opportunity: reopenLeadDays is a whole number of days from 0 to ${String(MAX_LEAD_DAYS)}`
      );
    return value;
  };
  if (typeof options.reopenLeadDays === "number") leadDaysOf();
  const texts = mergeOpportunityTexts(options.texts);
  const opportunities = createStore(context, OPPORTUNITY_TABLES.opportunity);
  const reasons = createStore(context, OPPORTUNITY_TABLES.lostReason);
  const roles = createStore(context, OPPORTUNITY_TABLES.contactRole);
  const cases = (): CaseFileService =>
    typeof options.caseFiles === "function"
      ? options.caseFiles()
      : options.caseFiles;
  const zone = (): string => {
    if (typeof options.timeZone === "string") return options.timeZone;
    if (typeof options.timeZone === "function") return options.timeZone();
    return readCompany(context)?.time_zone ?? DEFAULT_TIME_ZONE;
  };
  const today = (): string => dayOf(context.now(), zone());

  const refuse = (
    reason: OpportunityRefusal,
    values: Readonly<Record<string, string | number>> = {},
    fields: readonly FieldIssue[] = []
  ): never => {
    throw opportunityError(texts, reason, values, fields);
  };

  /** A whole version (ORTAK §3) for a removal or a restore, or `INVALID` on `version`. */
  const lockOf = (version: unknown): number =>
    Number.isSafeInteger(version) && (version as number) >= 1
      ? (version as number)
      : refuse("invalid", {}, [
          { field: "version", message: texts.invalid.required },
        ]);

  // --- Reading ------------------------------------------------------------------------------

  /** The file types by code, read once per call (`fileTypes.get` is a stage set read each). */
  const typesOf = () => {
    const known = new Map<string, FileType>();
    return {
      map: known,
      get: (code: string): FileType | undefined => {
        if (!known.has(code)) {
          const type = cases().fileTypes.get(code);
          if (type !== null) known.set(code, type);
        }
        return known.get(code);
      },
    };
  };

  /** Joined rows as opportunities, with each row's type read once. */
  const viewsOf = (rows: readonly Row[]): Opportunity[] => {
    const types = typesOf();
    for (const row of rows) types.get(row.t_code as string);
    const now = context.now();
    const timeZone = zone();
    return rows.map((row) => toOpportunity(row, types.map, now, timeZone));
  };

  const selectRows = (
    where: string,
    params: readonly SqlValue[],
    tail = ""
  ): Row[] =>
    context.db
      .prepare(`${OPPORTUNITY_SELECT} WHERE ${where}${tail}`)
      .all(...params) as Row[];

  /** The opportunity `id`, also from the bin with `deleted`. */
  const viewOf = (id: string): Opportunity =>
    viewsOf(selectRows("o.id = ?", [id]))[0] as Opportunity;

  /** The live row of `id`, or `NOT_FOUND`. */
  const liveRow = (id: unknown): Row =>
    (typeof id === "string" && isId(id) ? opportunities.get(id) : undefined) ??
    refuse("notFound");

  /** The live opportunity of `id` with its file, or `NOT_FOUND`. */
  const liveView = (id: unknown): Opportunity => {
    const row = liveRow(id);
    return viewOf(row.id as string);
  };

  /** The live file of an opportunity (its version and stage). */
  const fileOf = (opportunity: Opportunity): CaseFile =>
    cases().files.get(opportunity.fileId) ?? refuse("notFound");

  /** The file type of an opportunity, or `NOT_FOUND` when it was taken out. */
  const typeOf = (opportunity: Opportunity): FileType =>
    cases().fileTypes.get(opportunity.typeCode) ?? refuse("notFound");

  const stageIn = (
    type: FileType,
    key: string,
    state?: CaseFileState
  ): FileTypeStage =>
    type.stages.find(
      (each) =>
        each.key === key && (state === undefined || each.state === state)
    ) ?? refuse("unknownStage", { stage: key });

  const firstStage = (type: FileType, state: CaseFileState): FileTypeStage =>
    type.stages.find((each) => each.state === state) ??
    refuse("noStage", { state: texts.states[state] });

  /**
   * The opportunity's lock before its file is written: a stale `version` is data's
   * `VERSION_CONFLICT` and nothing is written (a patch that changes nothing writes nothing).
   */
  const checkVersion = (current: Opportunity, version: number): void => {
    opportunities.update(current.id, version, {});
  };

  /**
   * The columns a stage change writes besides the file's version: a deferral still waiting for
   * its reopening is given up when the opportunity leaves its on-hold stages by hand (moved,
   * lost or won), so the timer never takes it back later; the won amount is kept while it is
   * won (a move into a `done` stage keeps the expected amount as won) and cleared when it
   * leaves `done`.
   */
  const stageColumns = (
    current: Opportunity,
    target: CaseFileState
  ): Record<string, unknown> => {
    const patch: Record<string, unknown> = {};
    if (
      target !== "on_hold" &&
      current.deferral !== null &&
      !current.deferral.reopened
    )
      Object.assign(patch, {
        deferred_period: null,
        period_start: null,
        reopen_date: null,
        reopen_stage: null,
        reopened_period: null,
      });
    if (target === "done" && current.state !== "done")
      Object.assign(patch, {
        won_amount: current.expectedAmount,
        won_currency: current.expectedAmount === null ? null : current.currency,
      });
    if (target !== "done" && current.state === "done")
      Object.assign(patch, { won_amount: null, won_currency: null });
    return patch;
  };

  // --- Lost reasons -------------------------------------------------------------------------

  const reasonId = (code: string): string => fixedId(LOST_REASON_TYPE, code);

  /** An active lost reason by code, or `LOST_REASON_NOT_FOUND`. */
  const activeReason = (code: string): Row => {
    const row = reasons.get(reasonId(code));
    return row !== undefined && row.active === 1
      ? row
      : refuse("lostReasonNotFound", { code });
  };

  const lostReasons: OpportunityService["lostReasons"] = {
    define: (code, input) =>
      context.transaction(() => {
        const reader = readInput({ ...(input as object), code }, texts, [
          "code",
          "label",
          "sortOrder",
          "active",
        ]);
        reader.code("code", true);
        const label = reader.text("label", LIMITS.label, true);
        const sortOrder = reader.integer("sortOrder", 0, 1_000_000);
        const active = reader.boolean("active");
        reader.done();
        const id = reasonId(code);
        const patch: Record<string, unknown> = {
          label,
          label_sort: sortKeyTr(label as string),
        };
        if (sortOrder !== undefined) patch.sort_order = sortOrder;
        if (active !== undefined) patch.active = active;
        const existing = reasons.get(id, { deleted: true });
        if (existing === undefined)
          return toLostReason(
            reasons.insert({
              id,
              code,
              sort_order: 0,
              active: true,
              ...patch,
            })
          );
        const live =
          existing.deleted_at === null
            ? existing
            : reasons.restore(id, existing.version as number);
        return toLostReason(reasons.update(id, live.version as number, patch));
      }),

    list: ({ includeInactive = false } = {}) =>
      reasons
        .list({
          ...(includeInactive ? {} : { where: "active = 1" }),
          orderBy: "sort_order, label_sort, code",
        })
        .map(toLostReason),

    remove: (code) => {
      const row =
        typeof code === "string" ? reasons.get(reasonId(code)) : undefined;
      if (row !== undefined)
        reasons.remove(row.id as string, row.version as number);
    },
  };

  // --- Opportunities ------------------------------------------------------------------------

  const OWN_FIELDS = [
    "source",
    "origin",
    "location",
    "object",
    "expectedAmount",
    "currency",
    "decisionDate",
  ];

  /** The module's columns a save writes, from the fields the input names. */
  const ownColumns = (
    reader: ReturnType<typeof readInput>,
    isNew: boolean
  ): Record<string, unknown> => {
    const patch: Record<string, unknown> = {};
    const set = (column: string, value: unknown): void => {
      if (value !== undefined) patch[column] = value;
    };
    set("source", reader.code("source", isNew));
    for (const role of ["origin", "location", "object"]) {
      const ref = reader.record(role);
      if (ref !== undefined) {
        patch[`${role}_type`] = ref?.type ?? null;
        patch[`${role}_id`] = ref?.id ?? null;
      }
    }
    set(
      "expected_amount",
      reader.nullableInteger("expectedAmount", 0, MAX_AMOUNT)
    );
    set("currency", reader.currency("currency"));
    set("decision_date", reader.date("decisionDate"));
    return patch;
  };

  /** The file's fields a save names, as `@handijitcom/domain-case-file`'s `files.save` takes them. */
  const fileColumns = (
    reader: ReturnType<typeof readInput>
  ): Record<string, unknown> => {
    const patch: Record<string, unknown> = {};
    const set = (field: string, value: unknown): void => {
      if (value !== undefined) patch[field] = value;
    };
    set("title", reader.text("title", LIMITS.title));
    set("reference", reader.text("reference", LIMITS.reference));
    set("party", reader.party("party"));
    set("ownerUserId", reader.user("ownerUserId"));
    set("note", reader.text("note", LIMITS.note));
    return patch;
  };

  const save: OpportunityService["opportunities"]["save"] = (input) =>
    context.transaction(() => {
      const known = [
        "id",
        "version",
        "type",
        "stage",
        "openedOn",
        ...FILE_FIELDS,
        ...OWN_FIELDS,
      ];
      const reader = readInput(input, texts, known);
      const body = input as Readonly<Record<string, unknown>>;
      if (!reader.has("id")) {
        if (reader.has("version"))
          reader.issue("version", texts.invalid.unknownField);
        const type = reader.text("type", 64, true);
        if (!reader.has("party")) reader.issue("party", texts.invalid.required);
        const file = fileColumns(reader);
        const stage = reader.text("stage", 64);
        const openedOn = reader.date("openedOn");
        const own = ownColumns(reader, true);
        reader.done();
        const party = file.party as { name: string };
        const created = cases().files.save({
          type: type as string,
          ...file,
          ...(file.title === undefined || file.title === ""
            ? { title: party.name }
            : {}),
          ...(stage === undefined ? {} : { stage }),
          ...(openedOn === undefined || openedOn === null ? {} : { openedOn }),
        });
        const row = opportunities.insert({
          file_id: created.id,
          currency: DEFAULT_CURRENCY,
          lost_note: "",
          file_version: created.version,
          ...own,
        });
        return viewOf(row.id as string);
      }
      const id = reader.id("id");
      const version = reader.integer("version", 1, Number.MAX_SAFE_INTEGER);
      if (!reader.has("version"))
        reader.issue("version", texts.invalid.required);
      for (const field of ["stage", "openedOn"])
        if (reader.has(field)) reader.issue(field, texts.invalid.newOnly);
      if (body.party === null) reader.issue("party", texts.invalid.required);
      const file = fileColumns(reader);
      const own = ownColumns(reader, false);
      const type = reader.text("type", 64);
      reader.done();
      const current = liveView(id);
      if (type !== undefined && type !== current.typeCode)
        throw opportunityError(texts, "invalid", {}, [
          { field: "type", message: texts.invalid.typeChange },
        ]);
      const patch: Record<string, unknown> = { ...own };
      if (Object.keys(file).length > 0) {
        // The file's fields under the opportunity's lock: checked first, and the file's new
        // version written to the row, so a change of the title, party, owner or note raises
        // the opportunity's version too.
        checkVersion(current, version as number);
        patch.file_version = cases().files.save({
          id: current.fileId,
          version: fileOf(current).version,
          ...file,
        }).version;
      }
      opportunities.update(current.id, version as number, patch);
      return viewOf(current.id);
    });

  const get: OpportunityService["opportunities"]["get"] = (id) => {
    const row =
      typeof id === "string" && isId(id) ? opportunities.get(id) : undefined;
    return row === undefined ? null : viewOf(row.id as string);
  };

  const getByFile: OpportunityService["opportunities"]["getByFile"] = (
    fileId
  ) => {
    if (typeof fileId !== "string" || !isId(fileId)) return null;
    const [row] = selectRows("o.file_id = ? AND o.deleted_at IS NULL", [
      fileId,
    ]);
    return row === undefined ? null : (viewsOf([row])[0] as Opportunity);
  };

  /** A query's conditions over the joined row: each word in the module's or the file's search. */
  const searchWhere = (
    search: string | undefined,
    where: string[],
    params: SqlValue[]
  ): void => {
    for (const word of searchWords(search ?? "")) {
      where.push("(o.search LIKE ? OR f.search LIKE ?)");
      params.push(`%${word}%`, `%${word}%`);
    }
  };

  const list: OpportunityService["opportunities"]["list"] = (query = {}) => {
    const reader = readInput(query, texts, [
      "type",
      "state",
      "stage",
      "source",
      "ownerUserId",
      "party",
      "origin",
      "object",
      "openedFrom",
      "openedTo",
      "decisionFrom",
      "decisionTo",
      "reopenFrom",
      "reopenTo",
      "search",
      "deleted",
      "sort",
      "limit",
      "offset",
    ]);
    const where: string[] = [];
    const params: SqlValue[] = [];
    const equal = (column: string, value: SqlValue | undefined): void => {
      if (value === undefined) return;
      where.push(`${column} = ?`);
      params.push(value);
    };
    equal("t.code", reader.text("type", 64));
    equal("f.state", reader.oneOf("state", STATES, texts.invalid.state));
    equal("f.stage", reader.text("stage", 64));
    equal("o.source", reader.code("source"));
    const owner = reader.user("ownerUserId");
    if (owner === null) where.push("f.owner_user_id IS NULL");
    else equal("f.owner_user_id", owner);
    for (const [field, prefix] of [
      ["party", "f.party"],
      ["origin", "o.origin"],
      ["object", "o.object"],
    ] as const) {
      const ref = reader.record(field);
      if (ref !== undefined && ref !== null) {
        where.push(`${prefix}_type = ? AND ${prefix}_id = ?`);
        params.push(ref.type, ref.id);
      }
    }
    for (const [from, to, column] of [
      ["openedFrom", "openedTo", "f.opened_on"],
      ["decisionFrom", "decisionTo", "o.decision_date"],
      ["reopenFrom", "reopenTo", "o.reopen_date"],
    ] as const) {
      const low = reader.date(from);
      const high = reader.date(to);
      if (typeof low === "string") {
        where.push(`${column} >= ?`);
        params.push(low);
      }
      if (typeof high === "string") {
        where.push(`${column} <= ?`);
        params.push(high);
      }
    }
    const search = reader.text("search", LIMITS.search);
    const deleted = reader.oneOf(
      "deleted",
      ["exclude", "only"] as const,
      texts.invalid.unknownField
    );
    const sort =
      reader.oneOf("sort", SORTS, texts.invalid.sort) ?? ("newest" as const);
    const limit = reader.integer("limit", 1, MAX_LIMIT) ?? DEFAULT_LIMIT;
    const offset = reader.integer("offset", 0, Number.MAX_SAFE_INTEGER) ?? 0;
    reader.done();
    searchWhere(search, where, params);
    where.unshift(
      deleted === "only" ? "o.deleted_at IS NOT NULL" : "o.deleted_at IS NULL"
    );
    const condition = where.join(" AND ");
    const total = (
      context.db
        .prepare(
          `SELECT COUNT(*) AS count FROM (${OPPORTUNITY_SELECT} WHERE ${condition})`
        )
        .get(...params) as { count: number }
    ).count;
    return {
      items: viewsOf(
        selectRows(
          condition,
          [...params, limit as number, offset as number],
          ` ORDER BY ${ORDER[sort]} LIMIT ? OFFSET ?`
        )
      ),
      total,
    };
  };

  /** Writes a lost opportunity: its reason and note, and the file's `cancelled` stage. */
  const lose = (
    current: Opportunity,
    target: FileTypeStage,
    reason: Row,
    note: string,
    version: number | undefined
  ): Opportunity =>
    context.transaction(() => {
      const lock = version ?? current.version;
      checkVersion(current, lock);
      const patch: Record<string, unknown> = {
        lost_reason_id: reason.id,
        lost_note: note,
        ...stageColumns(current, "cancelled"),
      };
      if (current.state !== "cancelled" || current.stage !== target.key)
        patch.file_version = cases().files.move(current.fileId, target.key, {
          reason: reason.label as string,
        }).version;
      opportunities.update(current.id, lock, patch);
      return viewOf(current.id);
    });

  const move: OpportunityService["opportunities"]["move"] = (
    id,
    stage,
    moveOptions = {}
  ) => {
    const reader = readInput(moveOptions, texts, [
      "version",
      "reason",
      "lostReason",
      "revisitDate",
    ]);
    const version = reader.integer("version", 1, Number.MAX_SAFE_INTEGER);
    const reason = reader.text("reason", LIMITS.reason);
    const lostCode = reader.code("lostReason");
    const revisitDate = reader.date("revisitDate");
    reader.done();
    const current = liveView(id);
    const target = stageIn(typeOf(current), String(stage));
    if (target.state === "cancelled") {
      if (lostCode === undefined)
        return refuse("lostReasonRequired", {}, [
          { field: "lostReason", message: texts.errors.lostReasonRequired },
        ]);
      return lose(current, target, activeReason(lostCode), "", version);
    }
    return context.transaction(() => {
      const lock = version ?? current.version;
      checkVersion(current, lock);
      const moved = cases().files.move(current.fileId, target.key, {
        ...(reason === undefined || reason === "" ? {} : { reason }),
        ...(typeof revisitDate === "string" ? { revisitDate } : {}),
      });
      opportunities.update(current.id, lock, {
        ...(current.state === "cancelled"
          ? { lost_reason_id: null, lost_note: "" }
          : {}),
        ...stageColumns(current, target.state),
        file_version: moved.version,
      });
      return viewOf(current.id);
    });
  };

  const markLost: OpportunityService["opportunities"]["markLost"] = (
    id,
    lostOptions
  ) => {
    const reader = readInput(lostOptions, texts, [
      "reason",
      "note",
      "stage",
      "version",
    ]);
    const code = reader.code("reason");
    const note = reader.text("note", LIMITS.note);
    const stage = reader.text("stage", 64);
    const version = reader.integer("version", 1, Number.MAX_SAFE_INTEGER);
    if (!reader.has("reason")) {
      reader.done();
      return refuse("lostReasonRequired", {}, [
        { field: "reason", message: texts.errors.lostReasonRequired },
      ]);
    }
    reader.done();
    const current = liveView(id);
    const type = typeOf(current);
    const target =
      stage === undefined
        ? firstStage(type, "cancelled")
        : stageIn(type, stage, "cancelled");
    return lose(
      current,
      target,
      activeReason(code as string),
      note ?? "",
      version
    );
  };

  const win: OpportunityService["opportunities"]["win"] = (
    id,
    winOptions = {}
  ) => {
    const reader = readInput(winOptions, texts, [
      "target",
      "stage",
      "version",
      "copyAttachments",
      "amount",
      "currency",
    ]);
    const target = reader.record("target");
    const stage = reader.text("stage", 64);
    const version = reader.integer("version", 1, Number.MAX_SAFE_INTEGER);
    const copyAttachments = reader.boolean("copyAttachments");
    const amount = reader.integer("amount", 0, MAX_AMOUNT);
    const currency = reader.currency("currency");
    if (currency !== undefined && !reader.has("amount"))
      reader.issue("amount", texts.invalid.required);
    reader.done();
    const current = liveView(id);
    return context.transaction(() => {
      const lock = version ?? current.version;
      checkVersion(current, lock);
      const converted = cases().files.convert(current.fileId, {
        ...(target === undefined ? {} : { target }),
        ...(stage === undefined ? {} : { stage }),
        ...(copyAttachments === undefined ? {} : { copyAttachments }),
      });
      opportunities.update(current.id, lock, {
        ...stageColumns(current, "done"),
        // The won amount (`ciro`): the one given (the accepted quote's), else the expected one.
        ...(amount === undefined
          ? {}
          : { won_amount: amount, won_currency: currency ?? current.currency }),
        file_version: converted.file.version,
      });
      return viewOf(current.id);
    });
  };

  const defer: OpportunityService["opportunities"]["defer"] = (
    id,
    deferOptions
  ) => {
    const reader = readInput(deferOptions, texts, [
      "period",
      "periodStart",
      "leadDays",
      "reopenDate",
      "stage",
      "reopenStage",
      "version",
    ]);
    const period = reader.code("period", true);
    const periodStart = reader.date("periodStart", true);
    const leadDays = reader.integer("leadDays", 0, MAX_LEAD_DAYS);
    const asked = reader.date("reopenDate");
    const stage = reader.text("stage", 64);
    const reopenStage = reader.text("reopenStage", 64);
    const version = reader.integer("version", 1, Number.MAX_SAFE_INTEGER);
    reader.done();
    const current = liveView(id);
    if (current.state !== "open" && current.state !== "on_hold")
      return refuse("wrongState", { state: texts.states[current.state] });
    const type = typeOf(current);
    const hold =
      stage === undefined
        ? firstStage(type, "on_hold")
        : stageIn(type, stage, "on_hold");
    if (reopenStage !== undefined) stageIn(type, reopenStage, "open");
    const reopenDate =
      typeof asked === "string"
        ? asked
        : reopenDateOf(periodStart as string, leadDays ?? leadDaysOf());
    return context.transaction(() => {
      const lock = version ?? current.version;
      checkVersion(current, lock);
      const file = fileOf(current);
      const written =
        file.state === "on_hold" && file.stage === hold.key
          ? cases().files.save({
              id: file.id,
              version: file.version,
              revisitDate: reopenDate,
            })
          : cases().files.move(file.id, hold.key, { revisitDate: reopenDate });
      opportunities.update(current.id, lock, {
        deferred_period: period,
        period_start: periodStart,
        reopen_date: reopenDate,
        reopen_stage: reopenStage ?? null,
        reopened_period: null,
        file_version: written.version,
      });
      return viewOf(current.id);
    });
  };

  /** The open stage a deferred opportunity goes back to. */
  const reopenTarget = (type: FileType, row: Row): FileTypeStage => {
    const open = (key: unknown): FileTypeStage | undefined =>
      type.stages.find((each) => each.key === key && each.state === "open");
    return (
      open(row.reopen_stage) ??
      open(options.reopenStage) ??
      firstStage(type, "open")
    );
  };

  const reopenDue: OpportunityService["opportunities"]["reopenDue"] = (
    runOptions = {}
  ) => {
    const reader = readInput(runOptions, texts, ["today", "limit"]);
    const asked = reader.date("today");
    const limit =
      reader.integer("limit", 1, MAX_LIMIT * 10) ?? DEFAULT_REOPEN_LIMIT;
    reader.done();
    const day = typeof asked === "string" ? asked : today();
    const due = selectRows(
      `o.deleted_at IS NULL AND f.deleted_at IS NULL AND f.state = 'on_hold'
       AND o.deferred_period IS NOT NULL AND o.reopen_date <= ?
       AND (o.reopened_period IS NULL OR o.reopened_period <> o.deferred_period)`,
      [day, limit as number],
      " ORDER BY o.reopen_date, o.id LIMIT ?"
    );
    const run: ReopenRun = { today: day, reopened: [], failed: [] };
    for (const row of due) {
      const id = row.id as string;
      const period = row.deferred_period as string;
      try {
        const opportunity = context.transaction(() => {
          const type =
            cases().fileTypes.get(row.t_code as string) ?? refuse("notFound");
          const target = reopenTarget(type, row);
          const moved = cases().files.move(row.file_id as string, target.key);
          opportunities.update(id, row.version as number, {
            reopened_period: period,
            file_version: moved.version,
          });
          return viewOf(id);
        });
        run.reopened.push({ opportunity, period, key: `${id}:${period}` });
      } catch (error) {
        const failure = error as { code?: unknown; message?: unknown };
        run.failed.push({
          id,
          code: typeof failure.code === "string" ? failure.code : "ERROR",
          message: String(failure.message),
        });
      }
    }
    return run;
  };

  /** The contacts recorded on a row; the last one of an older version is known by its day alone. */
  const contactsOf = (row: Row): RecordedContact[] => {
    const log = JSON.parse(row.contact_log as string) as RecordedContact[];
    const last = textOrNull(row.last_contact_at);
    return last === null || log.some(({ at }) => at === last)
      ? log
      : [{ at: last, source: null }, ...log];
  };

  const keepContacts = (
    row: Row,
    log: readonly RecordedContact[]
  ): Opportunity => {
    opportunities.update(row.id as string, row.version as number, {
      contact_log: JSON.stringify(log),
      last_contact_at:
        log
          .map(({ at }) => at)
          .sort()
          .at(-1) ?? null,
    });
    return viewOf(row.id as string);
  };

  const recordContact: OpportunityService["opportunities"]["recordContact"] = (
    id,
    at,
    source
  ) => {
    const reader = readInput({ at, source }, texts, ["at", "source"]);
    const moment = reader.instant("at") ?? context.now();
    const by = reader.text("source", LIMITS.contactSource) || null;
    reader.done();
    const row = liveRow(id);
    const contact = {
      at: new Date(Date.parse(moment)).toISOString(),
      source: by,
    };
    const log = contactsOf(row);
    return log.some((one) => one.at === contact.at && one.source === by)
      ? viewOf(row.id as string)
      : keepContacts(row, [...log, contact]);
  };

  const takeBackContact: OpportunityService["opportunities"]["takeBackContact"] =
    (id, source) => {
      const reader = readInput({ source }, texts, ["source"]);
      const by = reader.text("source", LIMITS.contactSource, true);
      reader.done();
      const row = liveRow(id);
      const log = contactsOf(row);
      const index = log.findLastIndex((one) => one.source === by);
      return index === -1
        ? viewOf(row.id as string)
        : keepContacts(row, log.toSpliced(index, 1));
    };

  const remove: OpportunityService["opportunities"]["remove"] = (id, version) =>
    context.transaction(() => {
      const current = liveView(id);
      const lock = lockOf(version);
      const file = cases().files.get(current.fileId);
      opportunities.remove(current.id, lock);
      if (file !== null) cases().files.remove(file.id, file.version);
      return viewOf(current.id);
    });

  const restore: OpportunityService["opportunities"]["restore"] = (
    id,
    version
  ) =>
    context.transaction(() => {
      // The joined row reads the file's version and removal; the file is restored through its
      // owner's service (ORTAK §2).
      const [row] =
        typeof id === "string" && isId(id)
          ? selectRows("o.id = ? AND o.deleted_at IS NOT NULL", [id])
          : [];
      if (row === undefined) return refuse("notFound");
      opportunities.restore(id, lockOf(version));
      if (row.f_deleted_at !== null)
        cases().files.restore(row.file_id as string, row.f_version as number);
      return viewOf(id);
    });

  // --- Contacts -----------------------------------------------------------------------------

  const roleId = (opportunityId: string, contact: RecordRef): string =>
    fixedId(
      CONTACT_ROLE_TYPE,
      `${opportunityId}|${contact.type}|${contact.id}`
    );

  /**
   * A contact's role on an opportunity: the live one, else the removed one its derived id names.
   * One that came over in a merge (`moveSubject`) keeps the id it was made with.
   */
  const findRole = (
    opportunityId: string,
    contact: RecordRef
  ): Row | undefined =>
    roles.list({
      where: "opportunity_id = ? AND contact_type = ? AND contact_id = ?",
      params: [opportunityId, contact.type, contact.id],
    })[0] ?? roles.get(roleId(opportunityId, contact), { deleted: true });

  const contacts: OpportunityService["contacts"] = {
    save: (opportunityId, input) =>
      context.transaction(() => {
        const reader = readInput(input, texts, ["contact", "role", "note"]);
        if (!reader.has("contact"))
          reader.issue("contact", texts.invalid.required);
        const contact = reader.party("contact");
        const role = reader.code("role", true);
        const note = reader.text("note", LIMITS.note);
        reader.done();
        const owner = liveRow(opportunityId);
        const ref = contact as NonNullable<typeof contact>;
        const patch: Record<string, unknown> = {
          contact_name: ref.name,
          role,
          ...(note === undefined ? {} : { note }),
        };
        const existing = findRole(owner.id as string, ref);
        const id = (existing?.id ?? roleId(owner.id as string, ref)) as string;
        if (existing === undefined)
          return toContactRole(
            roles.insert({
              id,
              opportunity_id: owner.id,
              contact_type: ref.type,
              contact_id: ref.id,
              note: "",
              ...patch,
            })
          );
        const live =
          existing.deleted_at === null
            ? existing
            : roles.restore(id, existing.version as number);
        return toContactRole(roles.update(id, live.version as number, patch));
      }),

    list: (opportunityId): ContactRole[] => {
      const owner = liveRow(opportunityId);
      return roles
        .list({ where: "opportunity_id = ?", params: [owner.id as string] })
        .map(toContactRole);
    },

    remove: (opportunityId, contact) => {
      const reader = readInput({ contact }, texts, ["contact"]);
      const ref = reader.record("contact");
      if (ref === null || ref === undefined)
        reader.issue("contact", texts.invalid.required);
      reader.done();
      const owner = liveRow(opportunityId);
      const row = findRole(owner.id as string, ref as RecordRef);
      if (row?.deleted_at === null)
        roles.remove(row.id as string, row.version as number);
    },
  };

  // --- Board --------------------------------------------------------------------------------

  const board: OpportunityService["board"] = (type, query) => {
    const base = cases().files.board(type, query);
    const ids = base.columns.flatMap((column) =>
      column.cards.map((card) => card.id)
    );
    const rows =
      ids.length === 0
        ? []
        : opportunities.list({
            where: `file_id IN (${ids.map(() => "?").join(", ")})`,
            params: ids,
          });
    const byFile = new Map(rows.map((row) => [row.file_id as string, row]));
    const result: OpportunityBoard = {
      ...base,
      columns: base.columns.map((column) => {
        const cards = column.cards.flatMap((card) => {
          const row = byFile.get(card.id);
          return row === undefined
            ? []
            : [
                {
                  ...card,
                  opportunityId: row.id as string,
                  opportunityVersion: row.version as number,
                  source: row.source as string,
                  expectedAmount:
                    typeof row.expected_amount === "number"
                      ? row.expected_amount
                      : null,
                  currency: row.currency as string,
                  decisionDate: textOrNull(row.decision_date),
                  lastContactAt: textOrNull(row.last_contact_at),
                },
              ];
        });
        // A file of the type without an opportunity is not a card of this board.
        return {
          ...column,
          count: column.count - (column.cards.length - cards.length),
          cards,
        };
      }),
    };
    return result;
  };

  return {
    ...createSubjectMover(context),
    lostReasons,
    opportunities: {
      save,
      get,
      getByFile,
      list,
      move,
      markLost,
      win,
      defer,
      reopenDue,
      recordContact,
      takeBackContact,
      remove,
      restore,
    },
    contacts,
    board,
    reports: createReports(context, texts),
  };
};

export type { OpportunityServiceOptions };
export { createOpportunityService };

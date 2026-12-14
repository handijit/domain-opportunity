import type { Row } from "@handijitcom/data";
import { waitingOf } from "@handijitcom/domain-case-file";
import type { FileType, RecordRef } from "@handijitcom/domain-case-file";
import type {
  ContactRole,
  LostReason,
  Opportunity,
  OpportunityState,
} from "@handijitcom/domain-opportunity";

/**
 * An opportunity with its file's facts in one read: the module's row, the file's columns
 * (`f_…`), its type's code and the lost reason's. The file's columns are read, never written:
 * `@handijitcom/domain-case-file` owns them (ORTAK §2).
 */
const OPPORTUNITY_SELECT = `
SELECT o.*,
  f.title AS f_title, f.reference AS f_reference, f.party_type AS f_party_type,
  f.party_id AS f_party_id, f.party_name AS f_party_name, f.owner_user_id AS f_owner,
  f.state AS f_state, f.stage AS f_stage, f.stage_entered_at AS f_entered,
  f.opened_on AS f_opened_on, f.actual_date AS f_actual_date,
  f.converted_type AS f_converted_type, f.converted_id AS f_converted_id,
  f.converted_at AS f_converted_at, f.note AS f_note, f.version AS f_version,
  f.deleted_at AS f_deleted_at,
  t.code AS t_code, r.code AS r_code, r.label AS r_label
FROM opportunity_opportunity o
JOIN casefile_file f ON f.id = o.file_id
JOIN casefile_type t ON t.id = f.type_id
LEFT JOIN opportunity_lost_reason r ON r.id = o.lost_reason_id`;

const textOrNull = (value: unknown): string | null =>
  typeof value === "string" ? value : null;

/** A polymorphic reference of a row (`<role>_type`, `<role>_id`), or null. */
const refOf = (row: Row, role: string): RecordRef | null => {
  const type = row[`${role}_type`];
  const id = row[`${role}_id`];
  return typeof type === "string" && typeof id === "string"
    ? { type, id }
    : null;
};

/**
 * An opportunity as the service answers it, from one joined row. `types` are the file types
 * by code (their stages' labels and waiting thresholds); `now` and `timeZone` read the waiting
 * days as `@handijitcom/domain-case-file` does.
 */
const toOpportunity = (
  row: Row,
  types: ReadonlyMap<string, FileType>,
  now: string,
  timeZone: string
): Opportunity => {
  const typeCode = row.t_code as string;
  const type = types.get(typeCode);
  const stage = textOrNull(row.f_stage);
  const found = type?.stages.find((each) => each.key === stage);
  const state = row.f_state as OpportunityState;
  const convertedAt = textOrNull(row.f_converted_at);
  const deferred = textOrNull(row.deferred_period);
  const lostCode = textOrNull(row.r_code);
  return {
    id: row.id as string,
    version: row.version as number,
    fileId: row.file_id as string,
    typeCode,
    title: row.f_title as string,
    reference: row.f_reference as string,
    party:
      // The file keeps both halves of its party or neither (its own CHECK).
      typeof row.f_party_id === "string"
        ? {
            type: row.f_party_type as string,
            id: row.f_party_id,
            name: row.f_party_name as string,
          }
        : null,
    ownerUserId: textOrNull(row.f_owner),
    state,
    stage,
    stageLabel: found?.label ?? null,
    stageEnteredAt: row.f_entered as string,
    waiting: waitingOf({
      enteredAt: row.f_entered as string,
      now,
      timeZone,
      state,
      waitDays: found?.waitDays ?? type?.waitDays ?? null,
      alertDays: found?.alertDays ?? type?.alertDays ?? null,
    }),
    openedOn: row.f_opened_on as string,
    closedOn:
      state === "done" || state === "cancelled"
        ? textOrNull(row.f_actual_date)
        : null,
    source: row.source as string,
    origin: refOf(row, "origin"),
    location: refOf(row, "location"),
    object: refOf(row, "object"),
    expectedAmount:
      typeof row.expected_amount === "number" ? row.expected_amount : null,
    currency: row.currency as string,
    decisionDate: textOrNull(row.decision_date),
    lastContactAt: textOrNull(row.last_contact_at),
    deferral:
      deferred === null
        ? null
        : {
            period: deferred,
            periodStart: row.period_start as string,
            reopenDate: row.reopen_date as string,
            reopenStage: textOrNull(row.reopen_stage),
            reopened: row.reopened_period === deferred,
          },
    lostReason:
      lostCode === null
        ? null
        : { code: lostCode, label: row.r_label as string },
    lostNote: row.lost_note as string,
    // The file keeps its conversion only while it is done: a reopening clears it.
    won:
      convertedAt === null
        ? null
        : { target: refOf(row, "f_converted"), at: convertedAt },
    wonAmount: typeof row.won_amount === "number" ? row.won_amount : null,
    wonCurrency: textOrNull(row.won_currency),
    note: row.f_note as string,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    deletedAt: textOrNull(row.deleted_at),
  };
};

/** A lost reason row as the service answers it. */
const toLostReason = (row: Row): LostReason => ({
  id: row.id as string,
  version: row.version as number,
  code: row.code as string,
  label: row.label as string,
  sortOrder: row.sort_order as number,
  active: row.active === 1,
  createdAt: row.created_at as string,
  updatedAt: row.updated_at as string,
  deletedAt: textOrNull(row.deleted_at),
});

/** A contact role row as the service answers it. */
const toContactRole = (row: Row): ContactRole => ({
  id: row.id as string,
  version: row.version as number,
  opportunityId: row.opportunity_id as string,
  contact: {
    type: row.contact_type as string,
    id: row.contact_id as string,
    name: row.contact_name as string,
  },
  role: row.role as string,
  note: row.note as string,
  createdAt: row.created_at as string,
  updatedAt: row.updated_at as string,
});

export {
  OPPORTUNITY_SELECT,
  textOrNull,
  toContactRole,
  toLostReason,
  toOpportunity,
};

import { defineTable, schemaTable } from "@handijitcom/data";

const PREFIX = "opportunity_";

// The module's tables as `@handijitcom/data`'s table registry knows them (ORTAK §2): the class
// of each, its columns with their types and scales, the business keys and the fields folded
// into `search` (service engine document §4.2 `sales.opportunity`). The stages, the board's
// waiting days, the owner, the tasks and the attachments are the opportunity's
// `@handijitcom/domain-case-file` file's, referred to by foreign key (the dependency's
// direction); the record it came from, its location and its object are polymorphic references.

const lostReason = defineTable({
  name: "opportunity_lost_reason",
  prefix: PREFIX,
  class: "main",
  columns: {
    code: { type: "text", businessKey: true },
    label: { type: "text" },
    // The label's Turkish sort key (`sortKeyTr`, ORTAK §6): the list's order after `sort_order`.
    label_sort: { type: "text" },
    sort_order: { type: "integer" },
    active: { type: "boolean" },
  },
  search: ["code", "label"],
  description:
    "A lost reason of the company's list (`kayıp nedeni`: price, delivery time, chose another …): its code, label, place in the list and whether it is offered. The id is fixed by the code, so two computers that define the same reason keep one row.",
});

const opportunity = defineTable({
  name: "opportunity_opportunity",
  prefix: PREFIX,
  class: "main",
  columns: {
    file_id: { type: "id", references: "casefile_file" },
    source: { type: "text" },
    origin_type: { type: "text", nullable: true },
    origin_id: { type: "id", nullable: true },
    location_type: { type: "text", nullable: true },
    location_id: { type: "id", nullable: true },
    object_type: { type: "text", nullable: true },
    object_id: { type: "id", nullable: true },
    expected_amount: { type: "integer", nullable: true, scale: "kurus" },
    currency: { type: "text" },
    decision_date: { type: "date", nullable: true },
    last_contact_at: { type: "instant", nullable: true },
    deferred_period: { type: "text", nullable: true },
    period_start: { type: "date", nullable: true },
    reopen_date: { type: "date", nullable: true },
    reopen_stage: { type: "text", nullable: true },
    reopened_period: { type: "text", nullable: true },
    lost_reason_id: {
      type: "id",
      nullable: true,
      references: "opportunity_lost_reason",
    },
    lost_note: { type: "text" },
    won_amount: { type: "integer", nullable: true, scale: "kurus" },
    won_currency: { type: "text", nullable: true },
    file_version: { type: "integer" },
    contact_log: { type: "json" },
  },
  search: ["source"],
  description:
    "An opportunity (`fırsat`): its case file (one opportunity per file), source, the record it came from, location and object, the expected amount in the currency's minor unit, the decision day, the last contact, the deferral to an application period with its reopening day and the period it was reopened for (the timer's one-time key), the lost reason with a note, the won amount (`ciro`) with its currency while it is won, the file's version its last write left (so every write raises the opportunity's version), and the contacts recorded on it with what recorded each (`[{ at, source }]`), of which the last contact is the latest.",
});

const contactRole = defineTable({
  name: "opportunity_contact_role",
  prefix: PREFIX,
  class: "main",
  columns: {
    opportunity_id: { type: "id", references: "opportunity_opportunity" },
    contact_type: { type: "text" },
    contact_id: { type: "id" },
    contact_name: { type: "text" },
    role: { type: "text" },
    note: { type: "text" },
  },
  search: ["contact_name", "role"],
  description:
    "A contact's role on an opportunity (`muhatap`: decision maker, influencer, user …), with a display copy of the contact's name; one per opportunity and contact among live rows, its id fixed by the two, so two computers that add the same contact keep one row.",
});

/** The module's tables, in sync order (a row's references travel before it). */
const OPPORTUNITY_TABLES = Object.freeze({
  lostReason,
  opportunity,
  contactRole,
  /** `opportunity_schema`, the version `migrateOpportunitySchema` records (auxiliary). */
  schema: schemaTable(PREFIX),
});

export { OPPORTUNITY_TABLES };

/** The record type of an opportunity (ORTAK §2): `opportunity.opportunity`. */
const OPPORTUNITY_TYPE = "opportunity.opportunity";

/** The record type of a lost reason. */
const LOST_REASON_TYPE = "opportunity.lost_reason";

/** The record type of a contact's role on an opportunity. */
const CONTACT_ROLE_TYPE = "opportunity.contact_role";

/** A code of the engine's (a source, a lost reason, a contact role, a period), lower case. */
const CODE = /^[a-z0-9][a-z0-9_.-]{0,63}$/;

/**
 * The sources the service engine names (engine document §4.2 `sales.opportunity`): a request,
 * a service record (work order), an object's age, a contract's renewal and a field observation.
 * A source is any `CODE`; these are the engine's own list.
 */
const OPPORTUNITY_SOURCES = Object.freeze([
  "request",
  "work_order",
  "object_age",
  "contract_renewal",
  "field_observation",
] as const);

/** The days before an application period begins that a deferred opportunity reopens. */
const DEFAULT_REOPEN_LEAD_DAYS = 30;

/** The most lead days a deferral takes (ten years). */
const MAX_LEAD_DAYS = 3650;

/** The currency an opportunity's amount is in when none is named (ORTAK §4). */
const DEFAULT_CURRENCY = "TRY";

/** The largest expected amount, in the minor unit: JavaScript's safe integers. */
const MAX_AMOUNT = Number.MAX_SAFE_INTEGER;

/** A list's page, unless the call asks for another. */
const DEFAULT_LIMIT = 100;
/** The most rows one list call answers. */
const MAX_LIMIT = 500;
/** The most opportunities one `reopenDue` run takes up; the next run takes the rest. */
const DEFAULT_REOPEN_LIMIT = 500;

/** Text lengths, in characters. */
const LIMITS = Object.freeze({
  title: 300,
  reference: 100,
  partyName: 200,
  label: 120,
  note: 4000,
  reason: 300,
  userId: 128,
  search: 300,
  contactSource: 200,
} as const);

export {
  CODE,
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
  OPPORTUNITY_SOURCES,
  OPPORTUNITY_TYPE,
};

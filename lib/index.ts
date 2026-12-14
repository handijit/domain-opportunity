// The pure entry: the module's constants, texts, errors, input checks and the rules of the
// pipeline (reopening day, rates, totals per currency). It loads in every process (a page, a
// worker, Electron's main, the data process) and keeps no day or money rules of its own:
// `@handijitcom/data` gives its error class, ids and days, `@handijitcom/domain-case-file` the
// record types, `@handijitcom/decimal` the rates and totals, `@handijitcom/date` the day
// arithmetic and `@handijitcom/tr-codes` the currencies.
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
} from "./shared/constants";
export {
  isOpportunityError,
  OPPORTUNITY_REFUSAL_CODES,
  OpportunityError,
  opportunityError,
  reviveOpportunityError,
} from "./shared/errors";
export type { OpportunityErrorCode, OpportunityRefusal } from "./shared/errors";
export { ratePct2, reopenDateOf, totalsByCurrency } from "./shared/rules";
export {
  fillText,
  mergeOpportunityTexts,
  OPPORTUNITY_TEXTS,
} from "./shared/texts";
export type {
  OpportunityTextOverrides,
  OpportunityTexts,
} from "./shared/texts";
export { readInput } from "./shared/validation";
export type { InputReader } from "./shared/validation";
export type * from "./types/model";

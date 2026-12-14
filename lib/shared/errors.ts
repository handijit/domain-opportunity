import { isServiceError, ServiceError } from "@handijitcom/data";
import type {
  FieldIssue,
  ServiceErrorOptions,
  ServiceFailure,
} from "@handijitcom/data";

import { fillText } from "./texts";
import type { OpportunityTexts } from "./texts";

/**
 * Why an operation was refused, in the refusal codes every package shares (ORTAK §10):
 *
 * - `INVALID`: an input to correct (`fields` names each field and what to do), also a loss
 *   without its reason (`lostReasonRequired`).
 * - `NOT_FOUND`: the opportunity, a stage of its type, a stage of a state the type lacks
 *   (`noStage`) or an active lost reason (`lostReasonNotFound`) does not exist.
 * - `WRONG_STATUS`: the opportunity is won or lost and cannot be deferred (`wrongState`).
 *
 * `details.reason` names the refusal (`OpportunityRefusal`). The file's own refusals (a stage's
 * conditions, a reopening without its permission) come as `@handijitcom/domain-case-file`'s
 * `CaseFileError` or `@handijitcom/workflow`'s `WorkflowError`, a stale `version` as data's
 * `VERSION_CONFLICT`.
 */
type OpportunityErrorCode = "INVALID" | "NOT_FOUND" | "WRONG_STATUS";

/** The code of each refusal (`details.reason`). */
const OPPORTUNITY_REFUSAL_CODES = Object.freeze({
  invalid: "INVALID",
  lostReasonRequired: "INVALID",
  notFound: "NOT_FOUND",
  unknownStage: "NOT_FOUND",
  noStage: "NOT_FOUND",
  lostReasonNotFound: "NOT_FOUND",
  wrongState: "WRONG_STATUS",
} as const satisfies Record<
  keyof OpportunityTexts["errors"],
  OpportunityErrorCode
>);

/** The refusal behind an error, in its `details.reason`. */
type OpportunityRefusal = keyof typeof OPPORTUNITY_REFUSAL_CODES;

/**
 * A refusal with a sentence for the user (`message`, Turkish by default, from the program's
 * texts), a `code` (ORTAK §10), the fields to correct and `details.reason`:
 * `@handijitcom/data`'s `ServiceError`, so the data process's bridge carries it to a screen
 * whole. A programmer's mistake (a missing service option) is a `TypeError` instead.
 */
class OpportunityError extends ServiceError<OpportunityErrorCode> {
  constructor(
    message: string,
    code: OpportunityErrorCode,
    options: ServiceErrorOptions = {}
  ) {
    super(message, code, options);
    this.name = "OpportunityError";
  }
}

/** True for an `OpportunityError`, also one from another copy of this package or process. */
const isOpportunityError = (value: unknown): value is OpportunityError =>
  isServiceError(value, "OpportunityError");

/**
 * An `OpportunityError` for a refusal (`reason`, a sentence of `texts.errors`): its sentence with
 * the values filled in, the refusal's code, the fields to correct and `details.reason`.
 */
const opportunityError = (
  texts: OpportunityTexts,
  reason: OpportunityRefusal,
  values: Readonly<Record<string, string | number>> = {},
  fields: readonly FieldIssue[] = []
): OpportunityError =>
  new OpportunityError(
    fillText(texts.errors[reason], values),
    OPPORTUNITY_REFUSAL_CODES[reason],
    { fields: [...fields], details: { reason } }
  );

/** An `OpportunityError` rebuilt from a failure that crossed a process (data's client). */
const reviveOpportunityError = (failure: ServiceFailure): OpportunityError =>
  new OpportunityError(failure.message, failure.code as OpportunityErrorCode, {
    fields: failure.fields,
    details: failure.details,
  });

export {
  isOpportunityError,
  OPPORTUNITY_REFUSAL_CODES,
  OpportunityError,
  opportunityError,
  reviveOpportunityError,
};
export type { OpportunityErrorCode, OpportunityRefusal };

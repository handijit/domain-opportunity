import { isCalendarDate, isId, isInstant } from "@handijitcom/data";
import type { FieldIssue } from "@handijitcom/data";
import { RECORD_TYPE } from "@handijitcom/domain-case-file";
import type { PartyRef, RecordRef } from "@handijitcom/domain-case-file";
import { isCurrencyCode } from "@handijitcom/tr-codes";

import { CODE, LIMITS } from "./constants";
import { opportunityError } from "./errors";
import { fillText } from "./texts";
import type { OpportunityTexts } from "./texts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Reads one call's input field by field, gathering every problem: `done()` throws them at once as
 * an `OpportunityError` (`INVALID`) with each field's sentence. A field the call does not
 * know is refused, so a typo never passes silently. `undefined` counts as left out; `null`
 * clears a field that may be empty.
 */
type InputReader = {
  has: (field: string) => boolean;
  /** Trimmed text; `required` refuses an empty one. */
  text: (field: string, max: number, required?: boolean) => string | undefined;
  /** An engine's code (`CODE`). */
  code: (field: string, required?: boolean) => string | undefined;
  date: (field: string, required?: boolean) => string | null | undefined;
  instant: (field: string) => string | undefined;
  id: (field: string) => string | undefined;
  user: (field: string) => string | null | undefined;
  record: (field: string) => RecordRef | null | undefined;
  party: (field: string) => PartyRef | undefined;
  integer: (field: string, min: number, max: number) => number | undefined;
  /** A whole number that `null` clears. */
  nullableInteger: (
    field: string,
    min: number,
    max: number
  ) => number | null | undefined;
  boolean: (field: string) => boolean | undefined;
  currency: (field: string) => string | undefined;
  /** One of `values`. */
  oneOf: <T extends string>(
    field: string,
    values: readonly T[],
    message: string
  ) => T | undefined;
  issue: (field: string, message: string) => void;
  done: () => void;
};

const readInput = (
  input: unknown,
  texts: OpportunityTexts,
  known: readonly string[]
): InputReader => {
  const t = texts.invalid;
  const body = isRecord(input) ? input : {};
  const issues: FieldIssue[] = [];
  const issue = (field: string, message: string): void => {
    if (!issues.some((each) => each.field === field))
      issues.push({ field, message });
  };
  if (input !== undefined && input !== null && !isRecord(input))
    issue("input", t.required);
  for (const key of Object.keys(body))
    if (!known.includes(key) && body[key] !== undefined)
      issue(key, t.unknownField);
  const has = (field: string): boolean => body[field] !== undefined;

  const text = (
    field: string,
    max: number,
    required = false
  ): string | undefined => {
    const value = body[field];
    if (value === undefined) {
      if (required) issue(field, t.required);
      return undefined;
    }
    if (typeof value !== "string") {
      issue(field, t.required);
      return undefined;
    }
    const trimmed = value.trim();
    if (trimmed.length > max) issue(field, fillText(t.tooLong, { max }));
    else if (required && trimmed === "") issue(field, t.required);
    return trimmed;
  };

  const record = (field: string): RecordRef | null | undefined => {
    const value = body[field];
    if (value === undefined || value === null) return value;
    if (
      !isRecord(value) ||
      typeof value.type !== "string" ||
      !RECORD_TYPE.test(value.type)
    ) {
      issue(field, t.recordType);
      return undefined;
    }
    if (!isId(value.id)) {
      issue(field, t.id);
      return undefined;
    }
    return { type: value.type, id: value.id };
  };

  const integer = (
    field: string,
    min: number,
    max: number
  ): number | undefined => {
    const value = body[field];
    if (value === undefined) return undefined;
    if (
      !Number.isSafeInteger(value) ||
      (value as number) < min ||
      (value as number) > max
    ) {
      issue(field, t.number);
      return undefined;
    }
    return value as number;
  };

  return {
    has,
    text,
    code: (field, required = false) => {
      const value = body[field];
      if (value === undefined) {
        if (required) issue(field, t.required);
        return undefined;
      }
      if (typeof value !== "string" || !CODE.test(value)) {
        issue(field, t.code);
        return undefined;
      }
      return value;
    },
    date: (field, required = false) => {
      const value = body[field];
      if (value === undefined || (value === null && !required)) {
        if (value === undefined && required) issue(field, t.required);
        return value as null | undefined;
      }
      if (!isCalendarDate(value)) {
        issue(field, t.date);
        return undefined;
      }
      return value;
    },
    instant: (field) => {
      const value = body[field];
      if (value === undefined) return undefined;
      if (!isInstant(value)) {
        issue(field, t.instant);
        return undefined;
      }
      return value;
    },
    id: (field) => {
      const value = body[field];
      if (value === undefined) return undefined;
      if (!isId(value)) {
        issue(field, t.id);
        return undefined;
      }
      return value;
    },
    user: (field) => {
      const value = body[field];
      if (value === undefined || value === null) return value;
      if (
        typeof value !== "string" ||
        value.trim() === "" ||
        value.length > LIMITS.userId
      ) {
        issue(field, t.user);
        return undefined;
      }
      return value;
    },
    record,
    party: (field) => {
      const value = body[field];
      if (value === null) {
        issue(field, t.required);
        return undefined;
      }
      const ref = record(field);
      if (ref === undefined || ref === null) return undefined;
      const name = (value as Record<string, unknown>).name;
      if (typeof name !== "string" || name.trim().length > LIMITS.partyName) {
        issue(`${field}.name`, fillText(t.tooLong, { max: LIMITS.partyName }));
        return undefined;
      }
      return { ...ref, name: name.trim() };
    },
    integer,
    nullableInteger: (field, min, max) =>
      body[field] === null ? null : integer(field, min, max),
    boolean: (field) => {
      const value = body[field];
      if (value === undefined) return undefined;
      if (typeof value !== "boolean") {
        issue(field, t.boolean);
        return undefined;
      }
      return value;
    },
    currency: (field) => {
      const value = body[field];
      if (value === undefined) return undefined;
      if (typeof value !== "string" || !isCurrencyCode(value)) {
        issue(field, t.currency);
        return undefined;
      }
      return value;
    },
    oneOf: <T extends string>(
      field: string,
      values: readonly T[],
      message: string
    ): T | undefined => {
      const value = body[field];
      if (value === undefined) return undefined;
      if (!(values as readonly unknown[]).includes(value)) {
        issue(field, message);
        return undefined;
      }
      return value as T;
    },
    issue,
    done: () => {
      if (issues.length > 0)
        throw opportunityError(texts, "invalid", {}, issues);
    },
  };
};

export type { InputReader };
export { readInput };

# @handijitcom/domain-opportunity

> Formerly `@handijit/domain-opportunity` 0.1.0 (unpublished); see [Migrating](#migrating-from-handijitdomain-opportunity).

[![npm version](https://img.shields.io/npm/v/@handijitcom/domain-opportunity.svg)](https://www.npmjs.com/package/@handijitcom/domain-opportunity)
[![license](https://img.shields.io/npm/l/@handijitcom/domain-opportunity.svg)](./LICENSE)

The sales pipeline of Han Dijit's desktop programs (the service engine's `sales` module), on
`@handijitcom/data`'s contract layer. An **opportunity** is kept as a
`@handijitcom/domain-case-file` file: its stages, owner, waiting days, board, tasks and
attachments are the file's. This module keeps what the pipeline adds to it.

- **Pipeline fields.** A source (the engine's: a request, a service record, an object's age, a
  contract renewal, a field observation), the record it came from, a location and an object, an
  expected amount in the currency's minor unit, a decision day and the last contact.
- **Lost and won.** Losing asks for an active reason from the company's list (and a note); a win
  closes the file with a link to the record it became and keeps the won amount (`ciro`).
- **Deferral.** An opportunity deferred to an application period waits in an on-hold stage;
  `reopenDue` (the engine's timer) takes it back to an open stage once per period, with a key for
  the owner's task.
- **Contact roles**, one per contact (decision maker, influencer, user …).
- **The board** is the file type's stage board with the opportunity's facts on each card.
- **Reports** for R14: conversion (counts, win and conversion rates, won and expected amounts
  per currency) by source, owner and type, and the lost reasons of a period.
- **One transaction per step**, nested in the caller's: the opportunity's row and its file's step
  (through the case file service) go together or not at all. **Refusals in ORTAK §10's codes**
  with the refusal in `details.reason`. No encrypted field (ORTAK §9).

## Table of contents

- [Requirements](#requirements)
- [Installation](#installation)
- [Quick start](#quick-start)
- [Tables](#tables)
- [API reference](#api-reference)
- [Semantics](#semantics)
- [Errors](#errors)
- [Merged cards](#merged-cards)
- [Contributing](#contributing)
- [Releasing](#releasing)
- [Migrating from @handijit/domain-opportunity](#migrating-from-handijitdomain-opportunity)
- [License](#license)

## Requirements

- Node.js 24 or later (`node:sqlite`), or Electron's utility process, for the `/sqlite` entry.
- The peers `@handijitcom/data` ^2.1, `@handijitcom/domain-case-file` ^1.0 (with its own peers:
  `@handijitcom/workflow`, `@handijitcom/access`), `@handijitcom/date` ^1.0,
  `@handijitcom/decimal` ^1.0, `@handijitcom/tr` ^1.1 and `@handijitcom/tr-codes` ^1.0.

## Installation

```sh
npm install @handijitcom/domain-opportunity @handijitcom/domain-case-file @handijitcom/data \
  @handijitcom/workflow @handijitcom/access @handijitcom/date @handijitcom/decimal \
  @handijitcom/tr @handijitcom/tr-codes
```

## Quick start

An opportunity from a call, deferred to spring, reopened by the timer and lost for price.

```ts
import { DatabaseSync } from "node:sqlite";

import { mergePermissions } from "@handijitcom/access";
import { createDataContext, migrateDataTables } from "@handijitcom/data/sqlite";
import {
  CASE_FILE_PERMISSIONS,
  CASE_FILE_TYPE,
  CASE_FILE_WORKFLOW,
} from "@handijitcom/domain-case-file";
import {
  createCaseFileService,
  migrateCaseFileSchema,
} from "@handijitcom/domain-case-file/sqlite";
import { WORKFLOW_PERMISSIONS } from "@handijitcom/workflow";
import {
  createWorkflowService,
  migrateWorkflowSchema,
} from "@handijitcom/workflow/sqlite";
import { createPermissionTable } from "@handijitcom/workflow/testing";
import {
  createOpportunityService,
  migrateOpportunitySchema,
} from "@handijitcom/domain-opportunity/sqlite";

const db = new DatabaseSync(":memory:");
migrateDataTables(db);
migrateWorkflowSchema(db);
migrateCaseFileSchema(db);
migrateOpportunitySchema(db);
const data = createDataContext(db, { actor: () => "ayse" });

const cases = createCaseFileService(data, { workflow: () => workflow });
const workflow = createWorkflowService(data, {
  workflows: [CASE_FILE_WORKFLOW],
  subjects: { [CASE_FILE_TYPE]: cases.subject },
  // In a program: the check over @handijitcom/access's store.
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
  expectedAmount: 12_500_000, // 125 000,00 TL
  decisionDate: "2026-12-01",
});

sales.opportunities.defer(opportunity.id, {
  period: "2027-ilkbahar",
  periodStart: "2027-04-01",
}); // reopens 30 days before: 2027-03-02

sales.opportunities.reopenDue({ today: "2027-03-02" });
// reopened: [{ opportunity (in "teklif"), key: "<id>:2027-ilkbahar" }] — the task's key

sales.opportunities.markLost(opportunity.id, {
  reason: "price",
  note: "Rakip ucuz",
});
sales.reports.conversion({ from: "2026-01-01", to: "2027-12-31" });
// rows: [{ key: { source: "request" }, total: 1, lost: 1, winRatePct2: 0, … }]
```

## Tables

| Table                      | Class | What                                                                                                                                                                                                                                                                                                                        |
| -------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `opportunity_lost_reason`  | main  | A lost reason of the company's list: code (unique among live rows; the id is fixed by it), label (`label_sort`, Turkish order), place in the list and whether it is offered.                                                                                                                                                |
| `opportunity_opportunity`  | main  | One per case file (`file_id` → `casefile_file`): source, origin, location and object (polymorphic references), expected amount and currency, decision day, last contact, the deferral (period, its first day, the reopening day and stage, the period reopened for), the lost reason and note, the won amount and currency. |
| `opportunity_contact_role` | main  | A contact's role on an opportunity, one per opportunity and contact (the id is fixed by the two), with a display copy of the contact's name.                                                                                                                                                                                |

`OPPORTUNITY_MODULE` (`name: "opportunity"`, `layer: "domain"`, one step, `after: ["casefile"]`)
joins an engine's migration chain after the case file module.

## API reference

### Pure (`@handijitcom/domain-opportunity`)

| Export                                                                                                              | What                                                                                 |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `reopenDateOf(periodStart, leadDays)`                                                                               | The day a deferral reopens.                                                          |
| `ratePct2(part, whole)`, `totalsByCurrency(amounts)`                                                                | A report's rate (`Pct2`, rounded once; null on an empty group) and per-currency sum. |
| `readInput(input, texts, known)`                                                                                    | The input reader the service checks every call with.                                 |
| `OPPORTUNITY_TEXTS`, `mergeOpportunityTexts`, `fillText`                                                            | The Turkish texts, a program's words over them, the `{name}` filler.                 |
| `OpportunityError`, `opportunityError`, `isOpportunityError`, `reviveOpportunityError`, `OPPORTUNITY_REFUSAL_CODES` | The refusal class and its codes.                                                     |
| `OPPORTUNITY_SOURCES`, `CODE`, `LIMITS`, `DEFAULT_REOPEN_LEAD_DAYS`, `OPPORTUNITY_TYPE`, `LOST_REASON_TYPE`, …      | The lists and limits.                                                                |

### SQLite (`@handijitcom/domain-opportunity/sqlite`)

| Export                                                                                                                                                           | What                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `migrateOpportunitySchema(db)`, `opportunitySchemaVersion(db)`, `OPPORTUNITY_MODULE`, `OPPORTUNITY_SCHEMA_SQL`, `OPPORTUNITY_SCHEMA_STEPS`, `OPPORTUNITY_TABLES` | The tables, one step.                                                                                                           |
| `createOpportunityService(data, options)`                                                                                                                        | The service: `caseFiles` (required; the case file service or a function), `timeZone`, `reopenLeadDays`, `reopenStage`, `texts`. |

The service's methods:

- `lostReasons`: `define(code, { label, sortOrder, active })`, `list({ includeInactive })`, `remove(code)`.
- `opportunities`: `save(input)`, `get(id)`, `getByFile(fileId)`, `list(query)`,
  `move(id, stage, { version, reason, lostReason, revisitDate })`,
  `markLost(id, { reason, note, stage, version })`,
  `win(id, { target, stage, version, copyAttachments, amount, currency })`,
  `defer(id, { period, periodStart, leadDays, reopenDate, stage, reopenStage, version })`,
  `reopenDue({ today, limit })`, `recordContact(id, at, source)`, `takeBackContact(id, source)`, `remove(id, version)`, `restore(id, version)`.
- `contacts`: `save(opportunityId, { contact, role, note })`, `list(opportunityId)`, `remove(opportunityId, contact)`.
- `board(type, query)`: the case file board, a card per opportunity with its source, amount,
  decision day and last contact.
- `reports`: `conversion({ from, to, by, type })` (`by` from `source`, `owner`, `type`; default
  `["source"]`), `lost({ from, to, type })`.

## Semantics

- **Versions.** Every write through this package raises the opportunity's `version` (its
  optimistic lock, ORTAK §3): its own fields, the file's (title, number, party, owner, note), a
  move, a loss, a win and a deferral. A stale one is data's `VERSION_CONFLICT`.
- **A loss** enters the asked or first cancelled stage with an active reason; a move into a
  cancelled stage asks for one too. Leaving the cancelled state clears it.
- **A win** closes the file through `files.convert` (the asked or first done stage, the record
  it became, its attachments copied when asked). The won amount is `amount` (the accepted
  quote's) or the expected amount; it is cleared when the opportunity leaves the done state.
- **A deferral** moves the opportunity to the asked or first on-hold stage with the reopening day
  (`periodStart` minus `leadDays`, default the service's 30, or a day of the user's) as the file's
  revisit day. `reopenDue` moves the due ones to the deferral's, the service's or the type's first
  open stage, once per period; one it cannot move is listed in `failed`. A deferral still waiting
  is given up when the opportunity leaves its on-hold stages by hand.
- **Reports.** Conversion counts the opportunities opened in the period; the lost report the
  ones lost in it (one lost outside this package has no reason). Groups are the largest first,
  then in Turkish order.
- **Order.** The lost reasons by `sortOrder`, then the label in Turkish order (`sortKeyTr`); a
  list by the newest, the decision day, the amount, the last contact or the reopening day, empty
  ones last. Search folds Turkish letters over the file's title, number, party and note and the
  source.

## Errors

| Code           | `details.reason`                                            |
| -------------- | ----------------------------------------------------------- |
| `INVALID`      | `invalid` (`fields` names each), `lostReasonRequired`       |
| `NOT_FOUND`    | `notFound`, `unknownStage`, `noStage`, `lostReasonNotFound` |
| `WRONG_STATUS` | `wrongState` (a won or lost opportunity cannot be deferred) |

The file's own refusals come as `@handijitcom/domain-case-file`'s `CaseFileError` (a stage's
conditions, a file linked already) or `@handijitcom/workflow`'s `WorkflowError` (the reopen
permission, a reason the flow asks for); a stale `version` as data's `VERSION_CONFLICT`.

## Merged cards

When two cards become one, `moveSubject(type, fromId, toId, reason?)` moves contact roles and the
opportunities' origins and objects. Call it from domain-party's hooks, inside the merge's
transaction; a merge refused later takes everything back.

```ts
const party = createPartyStore(data, {
  onContactMerge: (from, to) => {
    service.moveSubject("party.contact", from, to);
  },
  onAccountMerge: (from, to) => {
    service.moveSubject("party.account", from, to);
  },
});
```

It answers `{ moved, merged }`; each moved row is journaled and keeps its version. A person with a
role on one opportunity on both cards keeps the kept card's; the other role and its note are added
to its note (`merged` counts them).

## Contributing

`npm run verify` runs lint, the architecture rules, the type check, the tests
(**76 tests, 100 % coverage** of statements, branches, functions and lines), the build, the build
checks, the size budgets, publint, attw and the smoke test of the packed tarball.

## Releasing

A push to `master` with a new `version` runs `.github/workflows/publish.yml`: verify, publish
with provenance, tag and release.

## Migrating from @handijit/domain-opportunity

| 0.1.0                                                                                                                                 | 1.0.0                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `@handijit/*` peers                                                                                                                   | `@handijitcom/*`; the day arithmetic from `@handijitcom/date`                        |
| Error codes `INVALID_INPUT`, `NOT_FOUND`, `UNKNOWN_STAGE`, `WRONG_STATE`, `NO_STAGE`, `LOST_REASON_REQUIRED`, `LOST_REASON_NOT_FOUND` | ORTAK §10 codes with `details.reason` (see [Errors](#errors)); texts keyed by reason |
| The applicant funnel's fields: `campaign`, `interest`, `decisionMaker`, `meetingDate`                                                 | Removed (not in the engines' scope); the decision maker is a contact role            |
| Conversion by `campaign`                                                                                                              | Removed; by `source`, `owner`, `type`                                                |
| Lost reasons in binary label order                                                                                                    | Turkish order (`label_sort`)                                                         |
| `remove` / `restore` with a version that is not a whole number                                                                        | `INVALID` on `version`                                                               |
| `OPPORTUNITY_SCHEMA_V1_SQL`                                                                                                           | `OPPORTUNITY_SCHEMA_SQL`, `OPPORTUNITY_SCHEMA_STEPS`, `OPPORTUNITY_MODULE`           |

## License

[MIT](./LICENSE)

# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.1.1] - 2026-12-26

### Fixed

- A contact that is taken back gives `lastContactAt` its earlier moment again, or none:
  `takeBackContact(id, source)` takes back what `recordContact(id, at, source)` recorded last under
  that name. The last contact is then the latest one left, so one recorded since stays. The contacts
  are kept on the opportunity (`contact_log`, schema step 2); the last contact of an existing
  opportunity stays as it is and counts as one of them.

## [1.1.0] - 2026-12-22

### Added

- `moveSubject(type, fromId, toId, reason?)`: when two cards become one, moves contact roles and
  the opportunities' origins and objects inside the merge's transaction (`SubjectMover`,
  `SubjectMove`). A person with a role on one opportunity on both cards keeps the kept card's; the
  other role and its note are added to its note (`merged` counts them).

### Fixed

- A contact role is found by its own contact, so one that moved to another card is still the one a
  later save changes.

## [1.0.0] - 2026-12-14

First release under the `@handijitcom` scope: previously `@handijit/domain-opportunity` 0.1.0,
unpublished and used by no program, rebuilt for the service engine's `sales` module (wave 2).
The two entries are the same (`@handijitcom/domain-opportunity`, `/sqlite`). The archive build
(on shims to the current peers, both on the same `@handijitcom/domain-case-file` 1.0) and this
one were run side by side on 5,000 random calls of the pure rules and the input reader and 60
random SQLite worlds (3,594 service calls); with the stripped fields left out they answer the
same, except for the deliberate changes below.

### Changed

- **Renamed** to `@handijitcom/domain-opportunity` on `@handijitcom/data` 2.1,
  `domain-case-file` 1.0, `date` 1, `decimal` 1, `tr` 1.1 and `tr-codes` 1.
- Refusals use ORTAK §10's codes with `details.reason` (`OPPORTUNITY_REFUSAL_CODES`); the texts'
  `errors` are keyed by reason. A loss without its reason names the field (`reason`, or
  `lostReason` on a move).
- The lost reasons are listed by `sortOrder`, then the label in Turkish order (`label_sort`,
  `sortKeyTr`); the reports' groups of equal size in Turkish order (`compareTr`).
- One schema step (`OPPORTUNITY_SCHEMA_SQL`, `OPPORTUNITY_MODULE` after `casefile`).
- `OPPORTUNITY_SOURCES` names the service engine's sources (request, service record, object's
  age, contract renewal, field observation); a source is still any code.
- A restore reads the file's version through the joined row and restores it through the case
  file service; no statement of its own touches `casefile_file`.

### Removed

- The applicant funnel (service engine document Ek A: başvuru dökümleri): `campaign`,
  `interest`, `decisionMaker` and `meetingDate` (the decision maker is a contact role), the
  campaign filter and the conversion report's `campaign` dimension.
- `program-tools`' contract gate (D10).

### Fixed

- `remove` and `restore` with a version that is not a whole number reached data's store; they
  are now an `INVALID` refusal on `version`.

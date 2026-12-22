// The data process's entry: the module's tables (one schema step, `OPPORTUNITY_MODULE` for an
// engine's migration chain) and the service over the host's data context and its
// `@handijitcom/domain-case-file` service. It loads where `node:sqlite` runs and reaches the pure
// entry by the package's published name.
export {
  migrateOpportunitySchema,
  OPPORTUNITY_MODULE,
  OPPORTUNITY_SCHEMA_SQL,
  OPPORTUNITY_SCHEMA_STEPS,
  OPPORTUNITY_SCHEMA_VERSION,
  opportunitySchemaVersion,
} from "./sqlite/schema";
export type { MigrateOpportunityOptions } from "./sqlite/schema";
export { createOpportunityService } from "./sqlite/service";
export type { OpportunityServiceOptions } from "./sqlite/service";
export type { SubjectMove, SubjectMover } from "./sqlite/subject-move";
export { OPPORTUNITY_TABLES } from "./sqlite/tables";

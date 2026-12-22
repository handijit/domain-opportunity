import type { DataContext } from "@handijitcom/data/sqlite";
import { createStore } from "@handijitcom/data/sqlite";
import { LIMITS } from "@handijitcom/domain-opportunity";
import { OPPORTUNITY_TABLES } from "./tables";

/** What a move did. */
type SubjectMove = {
  /** References moved to the record that stays. */
  readonly moved: number;
  /** Contact roles removed (soft delete): the other card had one on the same opportunity. */
  readonly merged: number;
};

/** The service's face for merged records. */
type SubjectMover = {
  /**
   * Moves everything this module keeps about one record to another, when the two became one. Call
   * it inside the merge: from domain-party's `onContactMerge` with `party.contact`, from
   * `onAccountMerge` with `party.account`. Each moved row is journaled and keeps its version, as
   * data's `mergeRecords` does.
   * Of two roles on one opportunity the one of the card that stays is kept,
   * the other's role and note are added to its note.
   */
  readonly moveSubject: (
    type: string,
    fromId: string,
    toId: string,
    reason?: string | null
  ) => SubjectMove;
};

/** Every `<role>_type` + `<role>_id` pair, from the tables' declarations. */
const REFERENCES = Object.values(OPPORTUNITY_TABLES).flatMap((table) =>
  Object.keys(table.columns).flatMap((column) => {
    const typeColumn = column.replace(/_id$/, "_type");
    return typeColumn !== column && typeColumn in table.columns
      ? [{ table: table.name, column, named: typeColumn }]
      : [];
  })
);

const createSubjectMover = (data: DataContext): SubjectMover => ({
  moveSubject: (type, fromId, toId, reason = null) =>
    data.transaction(() => {
      if (fromId === toId)
        throw new TypeError("moveSubject: a record cannot be moved to itself");
      const rewrite = (
        table: string,
        id: string,
        column: string,
        from: string,
        to: string
      ): void => {
        data.db
          .prepare(`UPDATE ${table} SET ${column} = ? WHERE id = ?`)
          .run(to, id);
        data.journal.append({
          table,
          rowId: id,
          op: "update",
          version: null,
          changes: { [column]: [from, to] },
          reason,
        });
      };
      const roles = createStore(data, OPPORTUNITY_TABLES.contactRole);
      const twins = data.db
        .prepare(
          `SELECT k.id AS kept, g.id AS gone FROM opportunity_contact_role g
           JOIN opportunity_contact_role k ON k.opportunity_id = g.opportunity_id
             AND k.contact_type = g.contact_type AND k.contact_id = ? AND k.deleted_at IS NULL
           WHERE g.contact_type = ? AND g.contact_id = ? AND g.deleted_at IS NULL`
        )
        .all(toId, type, fromId) as { kept: string; gone: string }[];
      for (const twin of twins) {
        const kept = roles.require(twin.kept);
        const gone = roles.require(twin.gone);
        const said = [gone.role === kept.role ? "" : gone.role, gone.note]
          .filter((part) => part !== "")
          .join(": ");
        const note = [kept.note, said].filter((part) => part !== "").join("\n");
        roles.update(
          twin.kept,
          kept.version as number,
          { note: note.slice(0, LIMITS.note) },
          { reason }
        );
        roles.remove(twin.gone, gone.version as number, { reason });
      }
      const merged = twins.length;
      let moved = 0;
      for (const { table, column, named } of REFERENCES) {
        const rows = data.db
          .prepare(
            `SELECT id FROM ${table} WHERE ${column} = ? AND ${named} = ?`
          )
          .all(fromId, type) as { id: string }[];
        for (const { id } of rows) rewrite(table, id, column, fromId, toId);
        moved += rows.length;
      }
      return { moved, merged };
    }),
});

export { createSubjectMover };
export type { SubjectMove, SubjectMover };

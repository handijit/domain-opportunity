import type { Row } from "@handijitcom/data";
import type { DataContext, SqlValue } from "@handijitcom/data/sqlite";
import { compareTr } from "@handijitcom/tr";
import {
  ratePct2,
  readInput,
  totalsByCurrency,
} from "@handijitcom/domain-opportunity";
import type {
  ConversionFigures,
  ConversionRow,
  CurrencyAmount,
  LostRow,
  OpportunityService,
  OpportunityTexts,
  ReportDimension,
} from "@handijitcom/domain-opportunity";

const DIMENSIONS: readonly ReportDimension[] = ["source", "owner", "type"];

/** The columns of the joined rows the reports read; the file's are read, never written. */
const REPORT_SELECT = `
SELECT o.id, o.source, o.expected_amount, o.currency, o.won_amount,
  o.won_currency, o.lost_reason_id,
  f.state, f.owner_user_id, t.code AS type_code, r.code AS reason_code, r.label AS reason_label
FROM opportunity_opportunity o
JOIN casefile_file f ON f.id = o.file_id
JOIN casefile_type t ON t.id = f.type_id
LEFT JOIN opportunity_lost_reason r ON r.id = o.lost_reason_id
WHERE o.deleted_at IS NULL AND f.deleted_at IS NULL`;

/** The value a row has in a dimension: an owner may be nobody (null). */
const valueOf = (row: Row, dimension: ReportDimension): string | null => {
  switch (dimension) {
    case "source":
      return row.source as string;
    case "owner":
      return typeof row.owner_user_id === "string" ? row.owner_user_id : null;
    case "type":
      return row.type_code as string;
  }
};

/** A row's expected amount with its currency, or none. */
const amountOf = (row: Row): CurrencyAmount[] =>
  typeof row.expected_amount === "number"
    ? [{ currency: row.currency as string, amount: row.expected_amount }]
    : [];

/**
 * A won row's amount (`ciro`): its won amount, else (closed as won outside this package) its
 * expected amount.
 */
const wonAmountOf = (row: Row): CurrencyAmount[] =>
  typeof row.won_amount === "number"
    ? [{ currency: row.won_currency as string, amount: row.won_amount }]
    : amountOf(row);

/** A lost reason's label for ordering; the ones without a reason come first. */
const labelOf = (reason: LostRow["reason"]): string => reason?.label ?? "";

/** The counts, rates and amounts of a group of rows. */
const figuresOf = (rows: readonly Row[]): ConversionFigures => {
  const count = (state: string): number =>
    rows.filter((row) => row.state === state).length;
  const won = count("done");
  const lost = count("cancelled");
  return {
    total: rows.length,
    open: count("open"),
    onHold: count("on_hold"),
    won,
    lost,
    winRatePct2: ratePct2(won, won + lost),
    conversionPct2: ratePct2(won, rows.length),
    wonAmounts: totalsByCurrency(
      rows.filter((row) => row.state === "done").flatMap(wonAmountOf)
    ),
    expectedAmounts: totalsByCurrency(rows.flatMap(amountOf)),
  };
};

/** Reads a report's period and type, refusing a period that ends before it begins. */
const periodOf = (
  reader: ReturnType<typeof readInput>,
  texts: OpportunityTexts
): { from: string; to: string; type: string | undefined } => {
  const from = reader.date("from", true);
  const to = reader.date("to", true);
  const type = reader.text("type", 64);
  if (typeof from === "string" && typeof to === "string" && to < from)
    reader.issue("to", texts.invalid.range);
  reader.done();
  return { from: from as string, to: to as string, type };
};

/** The conversion report and the lost reason report, over the joined rows. */
const createReports = (
  context: DataContext,
  texts: OpportunityTexts
): OpportunityService["reports"] => {
  const rowsOf = (where: string, params: readonly SqlValue[]): Row[] =>
    context.db
      .prepare(`${REPORT_SELECT} AND ${where} ORDER BY o.id`)
      .all(...params) as Row[];

  const typeWhere = (
    type: string | undefined,
    where: string[],
    params: SqlValue[]
  ): void => {
    if (type === undefined) return;
    where.push("t.code = ?");
    params.push(type);
  };

  return {
    conversion: (query) => {
      const reader = readInput(query, texts, ["from", "to", "by", "type"]);
      const asked = (query as { by?: unknown } | undefined)?.by;
      let by: readonly ReportDimension[] = ["source"];
      if (asked !== undefined) {
        if (
          !Array.isArray(asked) ||
          asked.some(
            (each) => !(DIMENSIONS as readonly unknown[]).includes(each)
          ) ||
          new Set(asked).size !== asked.length
        )
          reader.issue("by", texts.invalid.dimension);
        else by = asked as ReportDimension[];
      }
      const { from, to, type } = periodOf(reader, texts);
      const where = ["f.opened_on >= ?", "f.opened_on <= ?"];
      const params: SqlValue[] = [from, to];
      typeWhere(type, where, params);
      const rows = rowsOf(where.join(" AND "), params);
      const groups = new Map<string, Row[]>();
      for (const row of rows) {
        const key = JSON.stringify(by.map((each) => valueOf(row, each)));
        const group = groups.get(key) ?? [];
        group.push(row);
        groups.set(key, group);
      }
      const result: ConversionRow[] = [...groups.keys()]
        .sort(
          (a, b) =>
            (groups.get(b) as Row[]).length - (groups.get(a) as Row[]).length ||
            compareTr(a, b)
        )
        .map((key) => {
          const values = JSON.parse(key) as (string | null)[];
          return {
            key: Object.fromEntries(
              by.map((each, index) => [each, values[index] as string | null])
            ),
            ...figuresOf(groups.get(key) as Row[]),
          };
        });
      return { from, to, by, rows: result, totals: figuresOf(rows) };
    },

    lost: (query) => {
      const reader = readInput(query, texts, ["from", "to", "type"]);
      const { from, to, type } = periodOf(reader, texts);
      const where = [
        "f.state = 'cancelled'",
        "f.actual_date >= ?",
        "f.actual_date <= ?",
      ];
      const params: SqlValue[] = [from, to];
      typeWhere(type, where, params);
      const rows = rowsOf(where.join(" AND "), params);
      const groups = new Map<string, Row[]>();
      for (const row of rows) {
        const key = typeof row.reason_code === "string" ? row.reason_code : "";
        const group = groups.get(key) ?? [];
        group.push(row);
        groups.set(key, group);
      }
      const result: LostRow[] = [...groups.values()]
        .map((group) => {
          const first = group[0] as Row;
          return {
            reason:
              typeof first.reason_code === "string"
                ? {
                    code: first.reason_code,
                    label: first.reason_label as string,
                  }
                : null,
            count: group.length,
            sharePct2: ratePct2(group.length, rows.length) as number,
            amounts: totalsByCurrency(group.flatMap(amountOf)),
          };
        })
        .sort(
          (a, b) =>
            b.count - a.count || compareTr(labelOf(a.reason), labelOf(b.reason))
        );
      return { from, to, total: rows.length, rows: result };
    },
  };
};

export { createReports };

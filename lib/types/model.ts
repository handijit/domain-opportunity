import type {
  Board,
  BoardCard,
  BoardColumn,
  BoardQuery,
  CaseFileState,
  PartyRef,
  RecordRef,
  Waiting,
} from "@handijitcom/domain-case-file";

/**
 * An opportunity's place in its file's flow: `@handijitcom/domain-case-file`'s four states. Open
 * and on hold (deferred) opportunities are in the pipeline; `done` is won, `cancelled` lost.
 */
type OpportunityState = CaseFileState;

/** A lost reason of the company's list (`opportunity_lost_reason`). */
type LostReason = {
  id: string;
  version: number;
  /** `[a-z0-9][a-z0-9_.-]*`, at most 64 characters; fixes the id. */
  code: string;
  label: string;
  /** Its place in the list, smallest first. */
  sortOrder: number;
  /** An inactive reason stays on the opportunities lost with it but is not offered. */
  active: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

/** What `lostReasons.define(code, input)` takes; left-out fields keep their values. */
type LostReasonInput = {
  label: string;
  /** Default 0 (a new reason), else the reason's own. */
  sortOrder?: number;
  /** Default true. */
  active?: boolean;
};

/** The lost reason an opportunity was lost with, as the opportunity shows it. */
type LostReasonRef = { code: string; label: string };

/** An opportunity's deferral to an application period (`ertelenen fırsat`). */
type Deferral = {
  /** The period's key as the engine names it (`2027-ilkbahar`, `2027`). */
  period: string;
  /** The day the period begins, `YYYY-MM-DD`. */
  periodStart: string;
  /** The day `opportunities.reopenDue` takes the opportunity up again. */
  reopenDate: string;
  /** The open stage it returns to, or null (the type's first open stage). */
  reopenStage: string | null;
  /** True once `reopenDue` reopened it for this period (the timer's one-time key). */
  reopened: boolean;
};

/** An opportunity (`fırsat`): its file's facts and its own pipeline fields. */
type Opportunity = {
  id: string;
  /** The opportunity's optimistic lock (ORTAK §3): pass it back to change it. */
  version: number;
  /** Its `@handijitcom/domain-case-file` file (`casefile.file`): stages, tasks, attachments. */
  fileId: string;
  /** The file type's code. */
  typeCode: string;
  title: string;
  reference: string;
  /**
   * The account or contact it is with (`party.account`, `party.contact`); null only when the
   * file's party was cleared outside this package (an opportunity is saved with one).
   */
  party: PartyRef | null;
  /** The responsible user (`sorumlu`, `danışman`), or null. */
  ownerUserId: string | null;
  state: OpportunityState;
  stage: string | null;
  /** The stage's label in the file type, or null. */
  stageLabel: string | null;
  stageEnteredAt: string;
  /** Days in the stage and the card's colour (`bekleme rengi`). */
  waiting: Waiting;
  openedOn: string;
  /** The day it was won or lost, or null. */
  closedOn: string | null;
  /** Where it came from (`kaynak türü`, `kaynak`): a code the engine names. */
  source: string;
  /** The record it was made from (a request, a work order, a contract), or null. */
  origin: RecordRef | null;
  /** The location (`party.location`), or null. */
  location: RecordRef | null;
  /** The object it is about (`asset.object`), or null. */
  object: RecordRef | null;
  /** The expected amount in the currency's minor unit (kuruş), or null. */
  expectedAmount: number | null;
  currency: string;
  decisionDate: string | null;
  /** The last contact (`son temas`), an instant, or null. */
  lastContactAt: string | null;
  deferral: Deferral | null;
  /** The reason it was lost with, or null (open, won, or lost outside this package). */
  lostReason: LostReasonRef | null;
  lostNote: string;
  /** The win (`kazanma bağı`): the record it became, when it was won, or null. */
  won: { target: RecordRef | null; at: string } | null;
  /**
   * The won amount (`ciro`) in the minor unit of `wonCurrency` while it is won: `win`'s
   * `amount`, else the expected amount when it was won; null otherwise.
   */
  wonAmount: number | null;
  wonCurrency: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

/** A new opportunity (`id` left out) or a change to one (`id` and `version`). */
type OpportunityInput = {
  id?: string;
  version?: number;
  /** The file type's code; a new opportunity only. */
  type?: string;
  /** Default the party's name. */
  title?: string;
  reference?: string;
  /** Required on a new opportunity. */
  party?: PartyRef;
  ownerUserId?: string | null;
  note?: string;
  /** A new opportunity only: its open stage; default the type's first one. */
  stage?: string;
  /** A new opportunity only: default today in the company's time zone. */
  openedOn?: string;
  /** Required on a new opportunity: `[a-z0-9][a-z0-9_.-]*`, at most 64 characters. */
  source?: string;
  origin?: RecordRef | null;
  location?: RecordRef | null;
  object?: RecordRef | null;
  /** Kuruş, 0 or more; null clears it. */
  expectedAmount?: number | null;
  /** A `@handijitcom/tr-codes` currency; default `TRY`. */
  currency?: string;
  decisionDate?: string | null;
};

/** How `opportunities.list` orders its page. */
type OpportunitySort =
  "newest" | "decisionDate" | "expectedAmount" | "lastContact" | "reopenDate";

/** A list request: every filter narrows the page. */
type OpportunityQuery = {
  type?: string;
  state?: OpportunityState;
  stage?: string;
  source?: string;
  /** Only this user's; null: only the ones nobody owns. */
  ownerUserId?: string | null;
  party?: RecordRef;
  origin?: RecordRef;
  object?: RecordRef;
  /** Opened on or after / on or before (`dönem`). */
  openedFrom?: string;
  openedTo?: string;
  /** The decision day on or after / on or before (a passed decision day: `decisionTo`). */
  decisionFrom?: string;
  decisionTo?: string;
  /** The reopening day of a deferral on or after / on or before (the deferral calendar). */
  reopenFrom?: string;
  reopenTo?: string;
  /** Words to find in the title, the reference, the party, the note and the source. */
  search?: string;
  /** `only`: the bin. Default the ones in use. */
  deleted?: "exclude" | "only";
  /** Default `newest`; the others put empty values last. */
  sort?: OpportunitySort;
  /** 1–500, default 100. */
  limit?: number;
  offset?: number;
};

/** One page of opportunities. */
type OpportunityPage = { items: Opportunity[]; total: number };

/** A stage move (a board's drag). */
type OpportunityMoveOptions = {
  /** The opportunity's version the user saw. */
  version?: number;
  /** Why; the flow asks it of a reopening. */
  reason?: string;
  /** A lost reason's code: required to enter a `cancelled` stage. */
  lostReason?: string;
  /** The day an on-hold stage takes it up again; an on-hold stage needs one. */
  revisitDate?: string;
};

/** What `opportunities.markLost` takes. */
type MarkLostOptions = {
  /** A lost reason's code from the company's list, active. */
  reason: string;
  note?: string;
  /** The `cancelled` stage; default the type's first. */
  stage?: string;
  version?: number;
};

/** What `opportunities.win` takes. */
type WinOptions = {
  /** The record the opportunity became (a work order, an order), if any. */
  target?: RecordRef | null;
  /** The `done` stage; default the file type's conversion stage. */
  stage?: string;
  version?: number;
  /** Copies the file's attachments to `target`; default false. */
  copyAttachments?: boolean;
  /**
   * The won amount (`ciro`, the accepted quote's) in the currency's minor unit; default the
   * expected amount. The conversion report adds it up as the won amounts.
   */
  amount?: number;
  /** The won amount's currency, only with `amount`; default the opportunity's. */
  currency?: string;
};

/** What `opportunities.defer` takes. */
type DeferOptions = {
  /** The application period's key (`2027-ilkbahar`). */
  period: string;
  /** The day the period begins. */
  periodStart: string;
  /** Days before `periodStart` it is taken up again; default the service's (30). */
  leadDays?: number;
  /** A reopening day of the user's, in place of `periodStart - leadDays`. */
  reopenDate?: string;
  /** The `on_hold` stage it waits in; default the type's first. */
  stage?: string;
  /** The open stage it returns to; default the service's `reopenStage`, else the first open. */
  reopenStage?: string;
  version?: number;
};

/** One opportunity `reopenDue` took up again; the engine makes the owner's task with `key`. */
type ReopenedOpportunity = {
  opportunity: Opportunity;
  period: string;
  /** `<opportunity id>:<period>`: one per deferral, the task's idempotency key. */
  key: string;
};

/** What `reopenDue` did. */
type ReopenRun = {
  /** The day it ran for. */
  today: string;
  reopened: ReopenedOpportunity[];
  /** The ones it could not move (a stage taken out, a refusal), with the refusal. */
  failed: { id: string; code: string; message: string }[];
};

/** A contact's role on an opportunity (`muhatap`, `opportunity_contact_role`). */
type ContactRole = {
  id: string;
  version: number;
  opportunityId: string;
  /** The contact (`party.contact`) with a display copy of the name. */
  contact: PartyRef;
  /** The role's code the engine names (`decision_maker`, `influencer`, `user` …). */
  role: string;
  note: string;
  createdAt: string;
  updatedAt: string;
};

/** What `contacts.save` takes. */
type ContactRoleInput = {
  contact: PartyRef;
  role: string;
  note?: string;
};

/** A card on the opportunity board: the file's card and the opportunity's facts. */
type OpportunityCard = BoardCard & {
  opportunityId: string;
  opportunityVersion: number;
  source: string;
  expectedAmount: number | null;
  currency: string;
  decisionDate: string | null;
  lastContactAt: string | null;
};

/** A column of the opportunity board. */
type OpportunityColumn = Omit<BoardColumn, "cards"> & {
  cards: OpportunityCard[];
};

/** The opportunity board: a file type's stage board, its cards with the opportunity's facts. */
type OpportunityBoard = Omit<Board, "columns"> & {
  columns: OpportunityColumn[];
};

/** The dimensions a report breaks down by. */
type ReportDimension = "source" | "owner" | "type";

/** An amount per currency. */
type CurrencyAmount = { currency: string; amount: number };

/** A conversion report request. */
type ConversionQuery = {
  /** Opened on or after, `YYYY-MM-DD`. */
  from: string;
  /** Opened on or before. */
  to: string;
  /** The breakdown, in order; default `["source"]`, empty: one total row. */
  by?: readonly ReportDimension[];
  /** Only one file type. */
  type?: string;
};

/** The counts and rates of one group of opportunities. */
type ConversionFigures = {
  total: number;
  open: number;
  onHold: number;
  won: number;
  lost: number;
  /** Won over won and lost (`Pct2`: 1 = %0,01), or null before any is closed. */
  winRatePct2: number | null;
  /** Won over all (`Pct2`), or null when there is none. */
  conversionPct2: number | null;
  /**
   * The won amounts (`ciro`) of the won ones, per currency: each one's `wonAmount` (`win`'s
   * `amount`, else its expected amount when won); one closed outside this package counts its
   * expected amount.
   */
  wonAmounts: CurrencyAmount[];
  /** The expected amounts of every one in the group, per currency. */
  expectedAmounts: CurrencyAmount[];
};

/** One row of a conversion report: the group's key and its figures. */
type ConversionRow = ConversionFigures & {
  /** The group's values: a source code, an owner (null: nobody), a type code. */
  key: Partial<Record<ReportDimension, string | null>>;
};

/** The conversion report (`dönüşüm raporu`). */
type ConversionReport = {
  from: string;
  to: string;
  by: readonly ReportDimension[];
  /** The groups, the largest first. */
  rows: ConversionRow[];
  totals: ConversionFigures;
};

/** A lost reason report request: opportunities lost between two days. */
type LostQuery = { from: string; to: string; type?: string };

/** One reason of the lost reason report. */
type LostRow = {
  /** The reason, or null for the ones lost outside this package. */
  reason: LostReasonRef | null;
  count: number;
  /** Its share of every lost one (`Pct2`). */
  sharePct2: number;
  amounts: CurrencyAmount[];
};

/** The lost reason report (`kayıp analizi`). */
type LostReport = { from: string; to: string; total: number; rows: LostRow[] };

/** The service. */
type OpportunityService = {
  lostReasons: {
    /** Makes or changes the reason `code` (its id fixed by the code); a removed one returns. */
    define: (code: string, input: LostReasonInput) => LostReason;
    /** The reasons in list order; the inactive ones too with `includeInactive`. */
    list: (options?: { includeInactive?: boolean }) => LostReason[];
    remove: (code: string) => void;
  };
  opportunities: {
    save: (input: OpportunityInput) => Opportunity;
    get: (id: string) => Opportunity | null;
    /** The opportunity of a file, or null. */
    getByFile: (fileId: string) => Opportunity | null;
    list: (query?: OpportunityQuery) => OpportunityPage;
    move: (
      id: string,
      stage: string,
      options?: OpportunityMoveOptions
    ) => Opportunity;
    markLost: (id: string, options: MarkLostOptions) => Opportunity;
    win: (id: string, options?: WinOptions) => Opportunity;
    defer: (id: string, options: DeferOptions) => Opportunity;
    /** The timer: deferred ones whose reopening day has come back to an open stage, once. */
    reopenDue: (options?: { today?: string; limit?: number }) => ReopenRun;
    /**
     * Records a contact (`son temas`): the last contact is the latest one recorded. `source` names
     * what recorded it (an activity's id, a stage), so that `takeBackContact` finds it.
     */
    recordContact: (id: string, at?: string, source?: string) => Opportunity;
    /**
     * Takes back the contact `source` recorded last: the last contact is then the latest one left,
     * or null. A contact recorded since stays. Without one of that source nothing changes.
     */
    takeBackContact: (id: string, source: string) => Opportunity;
    remove: (id: string, version: number) => Opportunity;
    restore: (id: string, version: number) => Opportunity;
  };
  contacts: {
    /** Adds the contact with its role, or changes its role (one row per contact). */
    save: (opportunityId: string, input: ContactRoleInput) => ContactRole;
    list: (opportunityId: string) => ContactRole[];
    remove: (opportunityId: string, contact: RecordRef) => void;
  };
  /** The stage board of a file type with the opportunity's facts on each card. */
  board: (type: string, query?: BoardQuery) => OpportunityBoard;
  reports: {
    conversion: (query: ConversionQuery) => ConversionReport;
    lost: (query: LostQuery) => LostReport;
  };
};

export type {
  ContactRole,
  ContactRoleInput,
  ConversionFigures,
  ConversionQuery,
  ConversionReport,
  ConversionRow,
  CurrencyAmount,
  DeferOptions,
  Deferral,
  LostQuery,
  LostReason,
  LostReasonInput,
  LostReasonRef,
  LostReport,
  LostRow,
  MarkLostOptions,
  Opportunity,
  OpportunityBoard,
  OpportunityCard,
  OpportunityColumn,
  OpportunityInput,
  OpportunityMoveOptions,
  OpportunityPage,
  OpportunityQuery,
  OpportunityService,
  OpportunitySort,
  OpportunityState,
  ReopenedOpportunity,
  ReopenRun,
  ReportDimension,
  WinOptions,
};

// The module's Turkish words in one place: the refusals (one sentence each, keyed by the
// refusal's reason), the field messages and the states a refusal names. A program replaces any of
// them through the `texts` option; `{name}` marks a value filled in.

/** Every text a user may see from this package. */
type OpportunityTexts = {
  errors: {
    invalid: string;
    notFound: string;
    unknownStage: string;
    wrongState: string;
    noStage: string;
    lostReasonRequired: string;
    lostReasonNotFound: string;
  };
  invalid: {
    required: string;
    unknownField: string;
    tooLong: string;
    code: string;
    id: string;
    recordType: string;
    date: string;
    instant: string;
    number: string;
    boolean: string;
    user: string;
    currency: string;
    state: string;
    sort: string;
    dimension: string;
    range: string;
    typeChange: string;
    newOnly: string;
  };
  /** The four states as a refusal names them. */
  states: {
    open: string;
    on_hold: string;
    done: string;
    cancelled: string;
  };
};

/** Overrides of some texts: a program's own words over the defaults. */
type OpportunityTextOverrides = {
  [Group in keyof OpportunityTexts]?: Partial<OpportunityTexts[Group]>;
};

/** The package's Turkish texts. */
const OPPORTUNITY_TEXTS: OpportunityTexts = Object.freeze({
  errors: Object.freeze({
    invalid: "Bazı alanlar eksik ya da hatalı. İşaretli alanları düzeltin.",
    notFound: "Fırsat bulunamadı. Silinmiş olabilir.",
    unknownStage: "“{stage}” bu fırsat türünde uygun bir aşama değil.",
    wrongState: "Fırsat bu işlem için uygun durumda değil ({state}).",
    noStage:
      "Fırsat türünde “{state}” durumunda aşama yok. Aşamaları ayarlardan ekleyin.",
    lostReasonRequired: "Kayıp nedeni seçin.",
    lostReasonNotFound:
      "“{code}” kayıp nedenleri listesinde yok ya da kullanımda değil.",
  }),
  invalid: Object.freeze({
    required: "Bu alan zorunlu.",
    unknownField: "Bu alan burada kullanılamaz.",
    tooLong: "En çok {max} karakter olabilir.",
    code: "Küçük harf, rakam, nokta, alt çizgi ya da tireyle en çok 64 karakter girin.",
    id: "Geçerli bir kayıt kimliği değil.",
    recordType: "Geçerli bir kayıt türü değil.",
    date: "Tarihi YYYY-AA-GG biçiminde girin.",
    instant: "Geçerli bir an değil.",
    number: "Geçerli bir sayı girin.",
    boolean: "Evet ya da hayır seçin.",
    user: "Geçerli bir kullanıcı seçin.",
    currency: "Geçerli bir para birimi seçin.",
    state: "Geçerli bir durum seçin.",
    sort: "Geçerli bir sıralama seçin.",
    dimension: "Geçerli bir kırılım seçin (kaynak, sorumlu, tür).",
    range: "Bitiş tarihi başlangıçtan önce olamaz.",
    typeChange: "Fırsatın türü değiştirilemez.",
    newOnly: "Yalnız yeni fırsatta girilebilir.",
  }),
  states: Object.freeze({
    open: "açık",
    on_hold: "ertelendi",
    done: "kazanıldı",
    cancelled: "kaybedildi",
  }),
});

/** The texts with a program's overrides over them; unknown keys are ignored. */
const mergeOpportunityTexts = (
  overrides: OpportunityTextOverrides = {}
): OpportunityTexts => ({
  errors: { ...OPPORTUNITY_TEXTS.errors, ...overrides.errors },
  invalid: { ...OPPORTUNITY_TEXTS.invalid, ...overrides.invalid },
  states: { ...OPPORTUNITY_TEXTS.states, ...overrides.states },
});

/** A text with its `{name}` places filled; a place without an own value stays as it is. */
const fillText = (
  text: string,
  values: Readonly<Record<string, string | number>> = {}
): string =>
  text.replace(/\{([a-zA-Z]+)\}/g, (place, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : place
  );

export { fillText, mergeOpportunityTexts, OPPORTUNITY_TEXTS };
export type { OpportunityTextOverrides, OpportunityTexts };

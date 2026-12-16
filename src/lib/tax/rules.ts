/**
 * Tax rule data. This module holds only data (no logic, no imports) so the
 * same objects are seeded into the `tax_rules` table by scripts/gen-tax-seed.mjs.
 *
 * Money amounts are integer minor units (grosze, pence, kopiyky).
 * Rates are basis points (1 % = 100). Rules are never edited in place:
 * a change in law gets a new `version`, old versions stay for historical periods.
 *
 * Every value here was checked against the sources listed with the rule
 * on `lastVerified`. Combinations without a verified rule are NOT SUPPORTED.
 */

export type SupportStatus = 'full' | 'partial' | 'unsupported'

export interface RuleSource {
  title: string
  url: string
}

export interface TaxRuleDef {
  country: string
  contract: string
  taxYear: number
  /** inclusive ISO dates; the rule applies to pay dates in this range */
  effectiveFrom: string
  effectiveTo: string
  version: string
  status: SupportStatus
  calculator: 'pl_employment' | 'pl_mandate' | 'pl_specific_work' | 'uk_paye' | 'ua_employment' | 'ua_civil' | 'se_employment'
  parameters: Record<string, unknown>
  limitations: string[]
  sources: RuleSource[]
  sourcePublished?: string
  lastVerified: string
}

const PL_SOURCES: RuleSource[] = [
  { title: 'podatki.gov.pl — skala podatkowa (12% / 32%, kwota zmniejszająca 3 600 zł, próg 120 000 zł)', url: 'https://www.podatki.gov.pl/pit/limity/' },
  { title: 'podatki.gov.pl — koszty uzyskania przychodów ze stosunku pracy 2026 (250 / 300 zł)', url: 'https://www.podatki.gov.pl/pit/abc-pit/koszty-uzyskania-przychodow/' },
  { title: 'podatki.gov.pl — ulga dla młodych (limit 85 528 zł)', url: 'https://www.podatki.gov.pl/pit/bez-pit-dla-mlodych' },
  { title: 'ZUS — stopy procentowe składek na ubezpieczenia społeczne', url: 'https://www.zus.pl/baza-wiedzy/skladki-wskazniki-odsetki/skladki/stopy-procentowe-skladek-na-ubezpieczenia-spoleczne' },
  { title: 'ZUS — wysokość składki na ubezpieczenie zdrowotne (9%)', url: 'https://www.zus.pl/pracujacy/ubezpieczenie-zdrowotne-w-polsce/wyskosc-skladki-na-ubezpieczenie-zdrowotne' },
  { title: 'zielonalinia.gov.pl — minimalne wynagrodzenie 2026 (4 806 zł)', url: 'https://zielonalinia.gov.pl/wynagrodzenie-minimalne-w-2026-1/' },
]

const PL_2026_COMMON = {
  currency: 'PLN',
  pitRatesBp: [1200, 3200],
  pitThreshold: 12_000_000,
  monthlyTaxReduction: 30_000,
  pensionEmployeeBp: 976,
  disabilityEmployeeBp: 150,
  sicknessEmployeeBp: 245,
  healthBp: 900,
  pensionEmployerBp: 976,
  disabilityEmployerBp: 650,
  accidentEmployerBpDefault: 167,
  labourFundBp: 245,
  fgspBp: 10,
  pensionDisabilityAnnualCap: 28_260_000,
  youthReliefLimit: 8_552_800,
  minimumWage: 480_600,
}


const SE_SOURCES: RuleSource[] = [
  { title: 'Skatteverket — Teknisk beskrivning för skattetabeller 2026 (SKV 433, utgåva 36)', url: 'https://skatteverket.se/download/18.1522bf3f19aea8075ba55c/1766385913260/teknisk-beskrivning-skv-433-2026-utgava-36.pdf' },
  { title: 'Skatteverket — Bilaga 3, exempel till SKV 433 (2026)', url: 'https://www.skatteverket.se/download/18.1522bf3f19aea8075ba55f/1765284831853/bilaga-3-exempel-till-skv-433-2026.pdf' },
  { title: 'Skatteverket — Belopp och procent 2026 (prisbasbelopp 59 200 kr, skiktgräns 643 000 kr, arbetsgivaravgifter)', url: 'https://www.skatteverket.se/privat/skatter/beloppochprocent/2026.4.1522bf3f19aea8075ba89.html' },
  { title: 'Skatteverket — Skattetabeller 2026 (tabell 29–42)', url: 'https://www.skatteverket.se/foretag/arbetsgivare/arbetsgivaravgifterochskatteavdrag/skattetabeller' },
]

/** Sweden 2026, tables in öre; coefficients exactly as in SKV 433 (2026). */
const SE_2026 = {
  currency: 'SEK',
  prisbasbelopp: 5_920_000,
  inkomstbasbelopp: 8_340_000,
  /** monthly table brackets: 100 kr steps up to 20 000 kr, 200 kr steps up to 80 000 kr, then a percentage */
  tableStep1Max: 2_000_000,
  tableStepMax: 8_000_000,
  stateThreshold: 64_300_000,
  stateMinExcess: 20_000,
  stateRateBp: 2000,
  feesBp: 116,
  pensionRateBp: 700,
  pensionCapIbbPermille: 8070,
  earnedReductionFloor: 4_000_000,
  earnedReductionRateBp: 75,
  earnedReductionMax: 150_000,
  publicServiceRateBp: 100,
  publicServiceMax: 118_400,
  defaultTable: 32,
  minTable: 29,
  maxTable: 42,
  employerBp: 3142,
}

/** Sweden 2027 (SKV 433 utgåva 37): new basbelopp, skiktgräns and public service cap; formulas unchanged. */
const SE_2027 = {
  ...SE_2026,
  prisbasbelopp: 5_960_000,
  inkomstbasbelopp: 8_660_000,
  stateThreshold: 66_030_000,
  publicServiceMax: 122_900,
}

const SE_SOURCES_2027: RuleSource[] = [
  { title: 'Skatteverket — Teknisk beskrivning för skattetabeller 2027 (SKV 433, utgåva 37)', url: 'https://www.skatteverket.se/download/18.57256371a2661eba5b44a/1797273848289/teknisk-beskrivning-skv-433-2027-utgava-37.pdf' },
  { title: 'Skatteverket — Skattetabeller 2027 (tabell 29–42, SKVFS 2026:19)', url: 'https://www.skatteverket.se/foretag/arbetsgivare/arbetsgivaravgifterochskatteavdrag/skattetabeller.4.96cca41179bad4b1aa8a46.html' },
  { title: 'Skatteverket — Arbetsgivaravgifter (31,42%; födda 2004–2008: 20,81% t.o.m. 30 september 2027)', url: 'https://www.skatteverket.se/foretag/arbetsgivare/arbetsgivaravgifterochskatteavdrag/arbetsgivaravgifter.4.233f91f71260075abe8800020817.html' },
]

const SE_LIMITS_2027 = [
  'Колонка 1 податкової таблиці: зарплата, вік до 67 років на 1 січня 2027 (народжені 1960 і пізніше), податкове резидентство у Швеції.',
  'До 80 000 kr на місяць результат дорівнює офіційній таблиці; вище — відсоток таблиці, обчислений за тією ж формулою SKV 433.',
  'Вкажіть номер таблиці зі своєї A-skattsedel: він уже містить комунальний і регіональний податок, begravningsavgift і kyrkoavgift.',
  'Разові виплати (engångsbelopp), відпускні, sjuklön і jämkning не враховуються.',
]

const SE_LIMITS = [
  'Колонка 1 податкової таблиці: зарплата, вік до 66 років на 1 січня 2026, податкове резидентство у Швеції.',
  'До 80 000 kr на місяць результат дорівнює офіційній таблиці; вище — відсоток таблиці, обчислений за тією ж формулою SKV 433.',
  'Вкажіть номер таблиці зі своєї A-skattsedel: він уже містить комунальний і регіональний податок, begravningsavgift і kyrkoavgift.',
  'Разові виплати (engångsbelopp), відпускні, sjuklön і jämkning не враховуються.',
]

export const TAX_RULES: TaxRuleDef[] = [
  {
    country: 'PL',
    contract: 'employment',
    taxYear: 2026,
    effectiveFrom: '2026-01-01',
    effectiveTo: '2026-12-31',
    version: 'PL-UOP-2026.1',
    status: 'full',
    calculator: 'pl_employment',
    parameters: { ...PL_2026_COMMON, kupMonthly: 25_000, kupMonthlyRaised: 30_000 },
    limitations: [
      'Один роботодавець, податкове резидентство в Польщі.',
      'PPK, лікарняні, премії, натуральні виплати й аліменти не враховуються.',
      'Внесок на здоров’я рахується як 9% без зниження за ст. 83 (стосується лише окремих низьких доходів).',
      'Місяць, у якому перевищено ліміт ulgi dla młodych, рахується пропорційно.',
    ],
    sources: PL_SOURCES,
    sourcePublished: '2025-12-15',
    lastVerified: '2026-12-04',
  },
  {
    country: 'PL',
    contract: 'mandate',
    taxYear: 2026,
    effectiveFrom: '2026-01-01',
    effectiveTo: '2026-12-31',
    version: 'PL-UZ-2026.1',
    status: 'full',
    calculator: 'pl_mandate',
    parameters: { ...PL_2026_COMMON, kupRateBp: 2000 },
    limitations: [
      'Одна umowa zlecenie з усіма соціальними внесками (без збігу з іншим титулом страхування).',
      'Фіксований податок (ryczałt) для договорів до 200 zł не застосовується.',
      'Ставка внеску на випадок нещасного випадку роботодавця — 1,67% (стандартна).',
    ],
    sources: PL_SOURCES,
    sourcePublished: '2025-12-15',
    lastVerified: '2026-12-04',
  },
  {
    country: 'PL',
    contract: 'specific_work',
    taxYear: 2026,
    effectiveFrom: '2026-01-01',
    effectiveTo: '2026-12-31',
    version: 'PL-UOD-2026.1',
    status: 'full',
    calculator: 'pl_specific_work',
    parameters: { currency: 'PLN', pitRateBp: 1200, kupRateBp: 2000, kupCopyrightRateBp: 5000 },
    limitations: [
      'Договір не з власним роботодавцем (інакше це оподатковується як трудовий дохід).',
      'Фіксований податок (ryczałt) для договорів до 200 zł не застосовується.',
      'Ліміт 50% KUP (120 000 zł на рік) не перевіряється.',
    ],
    sources: PL_SOURCES,
    sourcePublished: '2025-12-15',
    lastVerified: '2026-12-04',
  },
  {
    country: 'GB',
    contract: 'paye',
    taxYear: 2026,
    effectiveFrom: '2026-04-06',
    effectiveTo: '2027-04-05',
    version: 'GB-PAYE-2026/27.1',
    status: 'partial',
    calculator: 'uk_paye',
    parameters: {
      currency: 'GBP',
      personalAllowanceAnnual: 1_257_000,
      bandsRuk: [
        { upTo: 3_770_000, rateBp: 2000 },
        { upTo: 12_514_000, rateBp: 4000 },
        { upTo: null, rateBp: 4500 },
      ],
      bandsScotland: [
        { upTo: 396_700, rateBp: 1900 },
        { upTo: 1_695_600, rateBp: 2000 },
        { upTo: 3_109_200, rateBp: 2100 },
        { upTo: 6_243_000, rateBp: 4200 },
        { upTo: 12_514_000, rateBp: 4500 },
        { upTo: null, rateBp: 4800 },
      ],
      nicPrimaryThresholdMonthly: 104_800,
      nicUpperEarningsLimitMonthly: 418_900,
      nicMainRateBp: 800,
      nicUpperRateBp: 200,
      nicSecondaryThresholdMonthly: 41_700,
      nicEmployerRateBp: 1500,
    },
    limitations: [
      'Тільки податковий код 1257L і категорія NI A, розрахунок «Month 1» (без накопичення з початку року).',
      'Межі податкових смуг поділено на 12; таблиці HMRC можуть відрізнятися на кілька пенсів.',
      'Student loan, пенсійні внески, зменшення personal allowance понад £100 000 не враховуються.',
    ],
    sources: [{ title: 'GOV.UK — Rates and thresholds for employers 2026 to 2027', url: 'https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027' }],
    lastVerified: '2026-12-04',
  },
  {
    country: 'UA',
    contract: 'employment',
    taxYear: 2026,
    effectiveFrom: '2026-01-01',
    effectiveTo: '2026-12-31',
    version: 'UA-EMP-2026.1',
    status: 'full',
    calculator: 'ua_employment',
    parameters: {
      currency: 'UAH',
      pdfoBp: 1800,
      militaryLevyBp: 500,
      pspAmount: 166_400,
      pspIncomeLimit: 466_000,
      esvEmployerBp: 2200,
      esvMaxBase: 17_294_000,
      minimumWage: 864_700,
    },
    limitations: [
      'Тільки базова податкова соціальна пільга (100%); підвищені пільги не враховуються.',
      'Мінімальна база ЄСВ для неповного місяця й ставка 8,41% для осіб з інвалідністю не враховуються.',
    ],
    sources: [
      { title: 'ДПС у Рівненській області — податкові зміни 2026, ключові показники (PDF)', url: 'https://rv.tax.gov.ua/data/material/000/840/976506/Podatkov_Zm_ni_2026_klyuchov_pokazniki_1_.pdf' },
      { title: 'Дебет-Кредит — оподаткування зарплати у 2026 році (ПДФО 18%, ВЗ 5%, ЄСВ 22%, МЗП 8 647 грн, ПСП 1 664 грн)', url: 'https://news.dtkt.ua/labor/compensation/106132-usi-podatki-na-zarplatu-u-2026-roci-pravila-rozraxunku-pdfo-vz-ta-jesv-na-praktichnix-prikladax-vid-redakciyi' },
    ],
    lastVerified: '2026-12-04',
  },
  {
    country: 'UA',
    contract: 'civil',
    taxYear: 2026,
    effectiveFrom: '2026-01-01',
    effectiveTo: '2026-12-31',
    version: 'UA-CPH-2026.1',
    status: 'full',
    calculator: 'ua_civil',
    parameters: { currency: 'UAH', pdfoBp: 1800, militaryLevyBp: 500, esvEmployerBp: 2200, esvMaxBase: 17_294_000 },
    limitations: ['Замовник — юрособа або ФОП, який утримує податки (податковий агент).'],
    sources: [
      { title: 'Дебет-Кредит — оподаткування виплат у 2026 році (ПДФО 18%, ВЗ 5%, ЄСВ 22%)', url: 'https://news.dtkt.ua/labor/compensation/106132-usi-podatki-na-zarplatu-u-2026-roci-pravila-rozraxunku-pdfo-vz-ta-jesv-na-praktichnix-prikladax-vid-redakciyi' },
    ],
    lastVerified: '2026-12-04',
  },
  {
    country: 'SE',
    contract: 'employment',
    taxYear: 2026,
    effectiveFrom: '2026-01-01',
    effectiveTo: '2026-03-31',
    version: 'SE-EMP-2026.1',
    status: 'full',
    calculator: 'se_employment',
    parameters: { ...SE_2026 },
    limitations: SE_LIMITS,
    sources: SE_SOURCES,
    sourcePublished: '2025-12-09',
    lastVerified: '2026-12-04',
  },
  {
    country: 'SE',
    contract: 'employment',
    taxYear: 2026,
    effectiveFrom: '2026-04-01',
    effectiveTo: '2026-12-31',
    version: 'SE-EMP-2026.2',
    status: 'full',
    calculator: 'se_employment',
    // from 1 April 2026: reduced employer contributions for people born 2003–2007, on pay up to 25 000 kr a month
    parameters: { ...SE_2026, youthEmployerBp: 2081, youthEmployerCap: 2_500_000, youthBorn: '2003–2007' },
    limitations: SE_LIMITS,
    sources: SE_SOURCES,
    sourcePublished: '2025-12-09',
    lastVerified: '2026-12-04',
  },
  {
    country: 'SE',
    contract: 'employment',
    taxYear: 2027,
    effectiveFrom: '2027-01-01',
    effectiveTo: '2027-09-30',
    version: 'SE-EMP-2027.1',
    status: 'full',
    calculator: 'se_employment',
    // the reduction for young employees continues until 30 September 2027, now for people born 2004–2008
    parameters: { ...SE_2027, youthEmployerBp: 2081, youthEmployerCap: 2_500_000, youthBorn: '2004–2008' },
    limitations: SE_LIMITS_2027,
    sources: SE_SOURCES_2027,
    sourcePublished: '2026-12-14',
    lastVerified: '2026-12-16',
  },
  {
    country: 'SE',
    contract: 'employment',
    taxYear: 2027,
    effectiveFrom: '2027-10-01',
    effectiveTo: '2027-12-31',
    version: 'SE-EMP-2027.2',
    status: 'full',
    calculator: 'se_employment',
    // from 1 October 2027 the full 31.42 % applies to everyone again
    parameters: { ...SE_2027 },
    limitations: SE_LIMITS_2027,
    sources: SE_SOURCES_2027,
    sourcePublished: '2026-12-14',
    lastVerified: '2026-12-16',
  },
]

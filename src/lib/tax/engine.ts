import { divRound } from '../money'
import { TAX_RULES, type SupportStatus, type TaxRuleDef } from './rules'

/**
 * Multi-country payroll tax engine.
 *
 * - Integer minor units everywhere (no floating point).
 * - Each call is one pay run (one 10th-to-9th period treated as one payroll month).
 * - Year-to-date values make annual thresholds and caps work (PIT 120 000 zł, ZUS 30× cap, youth relief).
 * - Unsupported combinations never get an invented result: the caller falls back to a
 *   clearly labelled manual percentage.
 */

export interface TaxParams {
  /** PL: under 26 (ulga dla młodych) */
  under26?: boolean
  /** PL: PIT-2 filed, monthly tax reduction applied by the payer */
  pit2?: boolean
  /** PL employment: raised KUP (commuting from another town) */
  kupRaised?: boolean
  /** PL mandate: student / pupil under 26 (no ZUS, no health) */
  student?: boolean
  /** PL mandate: voluntary sickness insurance */
  sickness?: boolean
  /** PL specific work: 50% KUP for copyright work */
  copyright?: boolean
  /** GB: Scottish taxpayer */
  scotland?: boolean
  /** UA employment: basic tax social benefit (ПСП) applied by the employer */
  uaPsp?: boolean
  /** SE: tax table number from the A-skattsedel (29–42) */
  seTable?: number
  /** SE: young employee with reduced employer contributions (born 2003–2007 in 2026, 2004–2008 in 2027, until 30 September 2027) */
  seYouth?: boolean
}

export interface YearToDate {
  /** gross paid earlier in the same tax year under the same contract */
  grossCents: number
  /** PL: base for pension/disability contributions already used (30× cap) */
  pensionBaseCents: number
  /** PL: tax base already taxed (for the 120 000 zł threshold) */
  taxBaseCents: number
  /** PL: revenue already exempt under the youth relief */
  exemptCents: number
}

export const EMPTY_YTD: YearToDate = { grossCents: 0, pensionBaseCents: 0, taxBaseCents: 0, exemptCents: 0 }

export type LineKind = 'income_tax' | 'social' | 'health' | 'other' | 'employer'

export interface TaxLine {
  key: string
  label: string
  kind: LineKind
  amountCents: number
}

export interface TaxResult {
  status: SupportStatus
  grossCents: number
  lines: TaxLine[]
  incomeTaxCents: number
  socialCents: number
  healthCents: number
  otherCents: number
  totalDeductionsCents: number
  netCents: number
  employerCents: number
  ruleVersion: string | null
  taxYear: number | null
  currency: string | null
  limitations: string[]
  /** why the result is not supported (when status = unsupported) */
  reason?: string
  /** values to carry into the next period's year-to-date */
  ytdDelta: YearToDate
}

export interface TaxContext {
  workCountry: string
  taxResidence: string
  contract: string
  /** pay date of the period, decides the tax year */
  payDate: string
  /** explicit tax year chosen by the user (null = from the pay date) */
  taxYear?: number | null
  params?: TaxParams
  ytd?: YearToDate
}

type Params = Record<string, unknown>
const n = (p: Params, k: string): number => {
  const v = p[k]
  if (typeof v !== 'number') throw new Error(`Tax rule parameter ${k} missing`)
  return v
}
const pct = (amount: number, bp: number) => divRound(amount * bp, 10_000)
/** round to whole currency units (PL tax base and advance are rounded to full złoty) */
const toWhole = (cents: number) => divRound(cents, 100) * 100

export function rulesFor(country: string, contract: string): TaxRuleDef[] {
  return TAX_RULES.filter((r) => r.country === country && r.contract === contract)
}

/** All tax years with a verified rule for this combination. */
export function availableYears(country: string, contract: string): number[] {
  return [...new Set(rulesFor(country, contract).map((r) => r.taxYear))].sort()
}

export function findRule(ctx: Pick<TaxContext, 'workCountry' | 'contract' | 'payDate' | 'taxYear'>): TaxRuleDef | undefined {
  const list = rulesFor(ctx.workCountry, ctx.contract)
  if (ctx.taxYear) {
    const inYear = list.filter((r) => r.taxYear === ctx.taxYear)
    return inYear.find((r) => r.effectiveFrom <= ctx.payDate && ctx.payDate <= r.effectiveTo) ?? inYear[inYear.length - 1]
  }
  return list.find((r) => r.effectiveFrom <= ctx.payDate && ctx.payDate <= r.effectiveTo)
}

/** Look up a rule by its exact version (used to recompute historical periods unchanged). */
export function ruleByVersion(version: string): TaxRuleDef | undefined {
  return TAX_RULES.find((r) => r.version === version)
}

/** Support status for a settings combination, with a human reason. */
export function supportFor(ctx: Pick<TaxContext, 'workCountry' | 'taxResidence' | 'contract' | 'payDate' | 'taxYear'>): {
  status: SupportStatus | 'manual'
  rule?: TaxRuleDef
  reason?: string
} {
  if (ctx.contract === 'manual') return { status: 'manual', reason: 'Ручна оцінка: відсоток, який ви вказали.' }
  if (ctx.taxResidence !== ctx.workCountry) {
    return { status: 'unsupported', reason: 'Перевірених правил для податкового нерезидента країни роботи немає.' }
  }
  const any = rulesFor(ctx.workCountry, ctx.contract)
  if (!any.length) return { status: 'unsupported', reason: 'Для цієї країни й типу договору перевірених правил ще немає.' }
  const rule = findRule(ctx)
  if (!rule) {
    const years = availableYears(ctx.workCountry, ctx.contract).join(', ')
    return { status: 'unsupported', reason: `Для цього податкового року правил ще немає (перевірені роки: ${years}).` }
  }
  return { status: rule.status, rule }
}

function result(rule: TaxRuleDef, gross: number, lines: TaxLine[], ytdDelta: YearToDate, extraLimits: string[] = []): TaxResult {
  const sum = (k: LineKind) => lines.filter((l) => l.kind === k).reduce((a, l) => a + l.amountCents, 0)
  const incomeTaxCents = sum('income_tax')
  const socialCents = sum('social')
  const healthCents = sum('health')
  const otherCents = sum('other')
  const totalDeductionsCents = incomeTaxCents + socialCents + healthCents + otherCents
  return {
    status: rule.status,
    grossCents: gross,
    lines,
    incomeTaxCents,
    socialCents,
    healthCents,
    otherCents,
    totalDeductionsCents,
    netCents: gross - totalDeductionsCents,
    employerCents: sum('employer'),
    ruleVersion: rule.version,
    taxYear: rule.taxYear,
    currency: (rule.parameters.currency as string) ?? null,
    limitations: [...rule.limitations, ...extraLimits],
    ytdDelta,
  }
}

function unsupported(gross: number, reason: string): TaxResult {
  return {
    status: 'unsupported',
    grossCents: gross,
    lines: [],
    incomeTaxCents: 0,
    socialCents: 0,
    healthCents: 0,
    otherCents: 0,
    totalDeductionsCents: 0,
    netCents: gross,
    employerCents: 0,
    ruleVersion: null,
    taxYear: null,
    currency: null,
    limitations: [],
    reason,
    ytdDelta: { ...EMPTY_YTD, grossCents: gross },
  }
}

// ---------------------------------------------------------------- Poland
function plSocial(p: Params, gross: number, ytd: YearToDate, withSickness: boolean) {
  const capLeft = Math.max(0, n(p, 'pensionDisabilityAnnualCap') - ytd.pensionBaseCents)
  const pensionBase = Math.min(gross, capLeft)
  const pension = pct(pensionBase, n(p, 'pensionEmployeeBp'))
  const disability = pct(pensionBase, n(p, 'disabilityEmployeeBp'))
  const sickness = withSickness ? pct(gross, n(p, 'sicknessEmployeeBp')) : 0
  return { pensionBase, pension, disability, sickness, total: pension + disability + sickness }
}

function plEmployer(p: Params, gross: number, pensionBase: number, includeFunds: boolean): TaxLine[] {
  const lines: TaxLine[] = [
    { key: 'er_pension', label: 'Emerytalne (роботодавець) 9,76%', kind: 'employer', amountCents: pct(pensionBase, n(p, 'pensionEmployerBp')) },
    { key: 'er_disability', label: 'Rentowe (роботодавець) 6,5%', kind: 'employer', amountCents: pct(pensionBase, n(p, 'disabilityEmployerBp')) },
    { key: 'er_accident', label: 'Wypadkowe 1,67%', kind: 'employer', amountCents: pct(gross, n(p, 'accidentEmployerBpDefault')) },
  ]
  if (includeFunds) {
    if (gross >= n(p, 'minimumWage')) {
      lines.push({ key: 'er_fp', label: 'Fundusz Pracy 2,45%', kind: 'employer', amountCents: pct(gross, n(p, 'labourFundBp')) })
    }
    lines.push({ key: 'er_fgsp', label: 'FGŚP 0,1%', kind: 'employer', amountCents: pct(gross, n(p, 'fgspBp')) })
  }
  return lines
}

/** Youth relief: the part of this period's revenue that is still exempt. */
function plYouthExempt(p: Params, gross: number, ytd: YearToDate, under26: boolean) {
  if (!under26) return 0
  return Math.min(gross, Math.max(0, n(p, 'youthReliefLimit') - ytd.exemptCents))
}

/** Advance with the 12 % / 32 % scale over the year-to-date tax base. */
function plScaleTax(p: Params, base: number, ytdBase: number, reduction: number) {
  const [low, high] = p.pitRatesBp as number[]
  const threshold = n(p, 'pitThreshold')
  const lowPart = Math.max(0, Math.min(base, threshold - ytdBase))
  const highPart = base - lowPart
  return Math.max(0, toWhole(pct(lowPart, low) + pct(highPart, high) - reduction))
}

function plEmployment(rule: TaxRuleDef, gross: number, ytd: YearToDate, params: TaxParams): TaxResult {
  const p = rule.parameters
  const s = plSocial(p, gross, ytd, true)
  const health = pct(gross - s.total, n(p, 'healthBp'))
  const exempt = plYouthExempt(p, gross, ytd, !!params.under26)
  const taxable = gross - exempt
  const kup = taxable > 0 ? (params.kupRaised ? n(p, 'kupMonthlyRaised') : n(p, 'kupMonthly')) : 0
  // social contributions attributable to the taxable part of revenue
  const socialTaxable = gross > 0 ? divRound(s.total * taxable, gross) : 0
  const base = Math.max(0, toWhole(taxable - socialTaxable - kup))
  const reduction = params.pit2 && taxable > 0 ? n(p, 'monthlyTaxReduction') : 0
  const tax = taxable > 0 ? plScaleTax(p, base, ytd.taxBaseCents, reduction) : 0
  const lines: TaxLine[] = [
    { key: 'pension', label: 'Emerytalne 9,76%', kind: 'social', amountCents: s.pension },
    { key: 'disability', label: 'Rentowe 1,5%', kind: 'social', amountCents: s.disability },
    { key: 'sickness', label: 'Chorobowe 2,45%', kind: 'social', amountCents: s.sickness },
    { key: 'health', label: 'Składka zdrowotna 9%', kind: 'health', amountCents: health },
    { key: 'pit', label: exempt > 0 && taxable === 0 ? 'Zaliczka PIT (ulga dla młodych — 0)' : 'Zaliczka na PIT', kind: 'income_tax', amountCents: tax },
    ...plEmployer(p, gross, s.pensionBase, true),
  ]
  return result(rule, gross, lines, { grossCents: gross, pensionBaseCents: s.pensionBase, taxBaseCents: base, exemptCents: exempt })
}

function plMandate(rule: TaxRuleDef, gross: number, ytd: YearToDate, params: TaxParams): TaxResult {
  const p = rule.parameters
  const studentExempt = !!params.student && !!params.under26
  const s = studentExempt ? { pensionBase: 0, pension: 0, disability: 0, sickness: 0, total: 0 } : plSocial(p, gross, ytd, !!params.sickness)
  const health = studentExempt ? 0 : pct(gross - s.total, n(p, 'healthBp'))
  const exempt = plYouthExempt(p, gross, ytd, !!params.under26)
  const taxable = gross - exempt
  const socialTaxable = gross > 0 ? divRound(s.total * taxable, gross) : 0
  const kup = pct(taxable - socialTaxable, n(p, 'kupRateBp'))
  const base = Math.max(0, toWhole(taxable - socialTaxable - kup))
  const reduction = params.pit2 && taxable > 0 ? n(p, 'monthlyTaxReduction') : 0
  const [low] = p.pitRatesBp as number[]
  const tax = taxable > 0 ? Math.max(0, toWhole(pct(base, low) - reduction)) : 0
  const lines: TaxLine[] = []
  if (!studentExempt) {
    lines.push(
      { key: 'pension', label: 'Emerytalne 9,76%', kind: 'social', amountCents: s.pension },
      { key: 'disability', label: 'Rentowe 1,5%', kind: 'social', amountCents: s.disability },
    )
    if (params.sickness) lines.push({ key: 'sickness', label: 'Chorobowe 2,45% (добровільне)', kind: 'social', amountCents: s.sickness })
    lines.push({ key: 'health', label: 'Składka zdrowotna 9%', kind: 'health', amountCents: health })
  }
  lines.push({ key: 'pit', label: 'Zaliczka na PIT 12%', kind: 'income_tax', amountCents: tax })
  if (!studentExempt) lines.push(...plEmployer(p, gross, s.pensionBase, true))
  return result(rule, gross, lines, { grossCents: gross, pensionBaseCents: s.pensionBase, taxBaseCents: base, exemptCents: exempt })
}

function plSpecificWork(rule: TaxRuleDef, gross: number, _ytd: YearToDate, params: TaxParams): TaxResult {
  const p = rule.parameters
  const kup = pct(gross, params.copyright ? n(p, 'kupCopyrightRateBp') : n(p, 'kupRateBp'))
  const base = Math.max(0, toWhole(gross - kup))
  const tax = toWhole(pct(base, n(p, 'pitRateBp')))
  return result(rule, gross, [{ key: 'pit', label: 'Zaliczka na PIT 12%', kind: 'income_tax', amountCents: tax }], {
    grossCents: gross,
    pensionBaseCents: 0,
    taxBaseCents: base,
    exemptCents: 0,
  })
}

// ---------------------------------------------------------------- United Kingdom
function ukPaye(rule: TaxRuleDef, gross: number, _ytd: YearToDate, params: TaxParams): TaxResult {
  const p = rule.parameters
  const allowance = divRound(n(p, 'personalAllowanceAnnual'), 12)
  const bands = (params.scotland ? p.bandsScotland : p.bandsRuk) as Array<{ upTo: number | null; rateBp: number }>
  let taxable = Math.max(0, gross - allowance)
  let lower = 0
  let tax = 0
  for (const b of bands) {
    const upper = b.upTo === null ? Infinity : divRound(b.upTo, 12)
    const slice = Math.max(0, Math.min(taxable, upper - lower))
    tax += pct(slice, b.rateBp)
    taxable -= slice
    lower = upper
    if (taxable <= 0) break
  }
  const pt = n(p, 'nicPrimaryThresholdMonthly')
  const uel = n(p, 'nicUpperEarningsLimitMonthly')
  const nic = pct(Math.max(0, Math.min(gross, uel) - pt), n(p, 'nicMainRateBp')) + pct(Math.max(0, gross - uel), n(p, 'nicUpperRateBp'))
  const employer = pct(Math.max(0, gross - n(p, 'nicSecondaryThresholdMonthly')), n(p, 'nicEmployerRateBp'))
  return result(
    rule,
    gross,
    [
      { key: 'income_tax', label: params.scotland ? 'Income Tax (Scotland)' : 'Income Tax', kind: 'income_tax', amountCents: tax },
      { key: 'nic', label: 'National Insurance (Class 1, A)', kind: 'social', amountCents: nic },
      { key: 'er_nic', label: 'Employer NIC 15%', kind: 'employer', amountCents: employer },
    ],
    { ...EMPTY_YTD, grossCents: gross },
  )
}

// ---------------------------------------------------------------- Ukraine
function uaEmployment(rule: TaxRuleDef, gross: number, _ytd: YearToDate, params: TaxParams): TaxResult {
  const p = rule.parameters
  const psp = params.uaPsp && gross > 0 && gross <= n(p, 'pspIncomeLimit') ? Math.min(gross, n(p, 'pspAmount')) : 0
  const pdfo = pct(gross - psp, n(p, 'pdfoBp'))
  const vz = pct(gross, n(p, 'militaryLevyBp'))
  const esv = pct(Math.min(gross, n(p, 'esvMaxBase')), n(p, 'esvEmployerBp'))
  return result(
    rule,
    gross,
    [
      { key: 'pdfo', label: psp ? 'ПДФО 18% (з ПСП)' : 'ПДФО 18%', kind: 'income_tax', amountCents: pdfo },
      { key: 'vz', label: 'Військовий збір 5%', kind: 'other', amountCents: vz },
      { key: 'er_esv', label: 'ЄСВ 22% (роботодавець)', kind: 'employer', amountCents: esv },
    ],
    { ...EMPTY_YTD, grossCents: gross },
  )
}

function uaCivil(rule: TaxRuleDef, gross: number): TaxResult {
  const p = rule.parameters
  return result(
    rule,
    gross,
    [
      { key: 'pdfo', label: 'ПДФО 18%', kind: 'income_tax', amountCents: pct(gross, n(p, 'pdfoBp')) },
      { key: 'vz', label: 'Військовий збір 5%', kind: 'other', amountCents: pct(gross, n(p, 'militaryLevyBp')) },
      { key: 'er_esv', label: 'ЄСВ 22% (замовник)', kind: 'employer', amountCents: pct(Math.min(gross, n(p, 'esvMaxBase')), n(p, 'esvEmployerBp')) },
    ],
    { ...EMPTY_YTD, grossCents: gross },
  )
}


// ---------------------------------------------------------------- Sweden
/**
 * Preliminary tax for monthly salary, column 1 of the general tables, exactly as
 * described in Skatteverket SKV 433 (2026). Everything is in öre; the formula works
 * on annual amounts and the monthly withholding is annual tax / 12 rounded down.
 */
const KR = 100
const floorKr = (ore: number) => Math.floor(ore / KR) * KR
const floorHundredKr = (ore: number) => Math.floor(ore / (100 * KR)) * 100 * KR

/** Annual tax for an annual income `a` (öre, already a whole hundred kronor). */
export function seAnnualTax(p: Params, a: number, tableNo: number) {
  const pbb = n(p, 'prisbasbelopp')
  const at = (permille: number) => (pbb * permille) / 1000
  // grundavdrag, in tenths of an öre to keep 20 % / 10 % exact; rounded up to a whole hundred kronor
  let ga10: number
  if (a <= at(990)) ga10 = (pbb * 423) / 100
  else if (a <= at(2720)) ga10 = (pbb * 423) / 100 + (a - at(990)) * 2
  else if (a <= at(3110)) ga10 = (pbb * 77) / 10
  else if (a <= at(7880)) ga10 = (pbb * 77) / 10 - (a - at(3110))
  else ga10 = (pbb * 293) / 100
  let ga = Math.ceil(ga10 / (10 * 100 * KR)) * 100 * KR
  ga = Math.min(ga, a)
  const bfi = Math.max(0, a - ga)

  const totalBp = tableNo * 100
  const feesBp = n(p, 'feesBp')
  const kiBp = totalBp - feesBp
  const municipal = floorKr(Math.floor((bfi * kiBp) / 10_000))
  const fees = floorKr(Math.floor((bfi * feesBp) / 10_000))
  const over = bfi - n(p, 'stateThreshold')
  const state = over >= n(p, 'stateMinExcess') ? floorKr(Math.floor((over * n(p, 'stateRateBp')) / 10_000)) : 0

  // allmän pensionsavgift: 7 %, base capped at 8.07 IBB, nearest hundred kronor (…50 rounds down)
  const pensionBase = Math.min(a, Math.floor((n(p, 'inkomstbasbelopp') * n(p, 'pensionCapIbbPermille')) / 1000))
  const minBase = Math.ceil(at(423) / KR) * KR
  const rawPension = a < minBase ? 0 : Math.floor((pensionBase * n(p, 'pensionRateBp')) / 10_000)
  const hundred = 100 * KR
  const pension = Math.floor(rawPension / hundred) * hundred + (rawPension % hundred > hundred / 2 ? hundred : 0)
  const pensionCredit = Math.min(pension, municipal + state)

  // jobbskatteavdrag (under 66): öre × 10 000 to keep 0.3874 / 0.251 exact, then × KI, rounded down to kronor
  const ai = a
  let base4: number
  if (ai <= at(910)) base4 = ai * 10_000
  else if (ai <= at(3240)) base4 = at(910) * 10_000 + (ai - at(910)) * 3874
  else if (ai <= at(8080)) base4 = at(1813) * 10_000 + (ai - at(3240)) * 2510
  else base4 = at(3027) * 10_000
  const jsaBase = Math.max(0, base4 - ga * 10_000)
  const jsa = Math.floor((jsaBase * kiBp) / (10_000 * 10_000 * KR)) * KR
  const municipalLeft = Math.max(0, municipal - Math.max(0, pensionCredit - state))
  const jsaUsed = Math.min(jsa, municipalLeft)

  // skattereduktion för förvärvsinkomst: 0.75 % of (BFI − 40 000), max 1 500 kr, against municipal tax
  const er = Math.min(n(p, 'earnedReductionMax'), floorKr(Math.floor((Math.max(0, bfi - n(p, 'earnedReductionFloor')) * n(p, 'earnedReductionRateBp')) / 10_000)))
  const erUsed = Math.min(er, municipalLeft - jsaUsed)
  const publicService = Math.min(n(p, 'publicServiceMax'), floorKr(Math.floor((bfi * n(p, 'publicServiceRateBp')) / 10_000)))

  const total = municipal + state + pension + publicService + fees - pensionCredit - jsaUsed - erUsed
  return { ga, bfi, municipal, state, pension, pensionCredit, jsa: jsaUsed, earnedReduction: erUsed, publicService, fees, total }
}

/** Monthly withholding for a monthly gross (öre). */
export function seMonthlyWithholding(p: Params, gross: number, tableNo: number) {
  const step1Max = n(p, 'tableStep1Max')
  const stepMax = n(p, 'tableStepMax')
  const kr = Math.ceil(gross / KR) * KR
  if (kr <= stepMax) {
    const step = kr <= step1Max ? 100 * KR : 200 * KR
    const upper = Math.ceil(kr / step) * step
    const annual = seAnnualTax(p, upper * 12, tableNo)
    return { annual, monthly: floorKr(Math.floor(annual.total / 12)), percent: null as number | null }
  }
  const yearly = floorHundredKr(gross * 12)
  const annual = seAnnualTax(p, yearly, tableNo)
  const percent = Math.round((annual.total * 100) / yearly)
  return { annual, monthly: floorKr(Math.floor((gross * percent) / 100)), percent }
}

function seEmployment(rule: TaxRuleDef, gross: number, _ytd: YearToDate, params: TaxParams): TaxResult {
  const p = rule.parameters
  const raw = Number(params.seTable)
  const tableNo = Number.isInteger(raw) && raw >= n(p, 'minTable') && raw <= n(p, 'maxTable') ? raw : n(p, 'defaultTable')
  const { annual, monthly, percent } = seMonthlyWithholding(p, gross, tableNo)
  const m = (v: number) => floorKr(Math.floor(v / 12))
  const pension = m(annual.pension)
  const fees = m(annual.fees)
  const ps = m(annual.publicService)
  const incomeTax = Math.max(0, monthly - pension - fees - ps)

  const youthBp = p.youthEmployerBp as number | undefined
  const employerBp = n(p, 'employerBp')
  let employer: number
  let employerLabel = 'Arbetsgivaravgifter 31,42%'
  if (params.seYouth && youthBp) {
    const cap = n(p, 'youthEmployerCap')
    employer = pct(Math.min(gross, cap), youthBp) + pct(Math.max(0, gross - cap), employerBp)
    employerLabel = `Arbetsgivaravgifter 20,81% до 25 000 kr (народжені ${String(p.youthBorn ?? '2003–2007')})`
  } else employer = pct(gross, employerBp)

  const extra = [`Податкова таблиця ${tableNo}${params.seTable ? '' : ' (за замовчуванням, вкажіть свою)'}, колонка 1${percent !== null ? `, ${percent}% від суми` : ''}.`]
  return result(
    rule,
    gross,
    [
      { key: 'income_tax', label: 'Kommunal- och statlig skatt (після jobbskatteavdrag і skattereduktioner)', kind: 'income_tax', amountCents: incomeTax },
      { key: 'pension', label: 'Allmän pensionsavgift 7% (повністю компенсується зменшенням податку)', kind: 'social', amountCents: pension },
      { key: 'fees', label: 'Begravningsavgift / kyrkoavgift', kind: 'other', amountCents: fees },
      { key: 'public_service', label: 'Public service-avgift', kind: 'other', amountCents: ps },
      { key: 'er_fees', label: employerLabel, kind: 'employer', amountCents: employer },
    ],
    { ...EMPTY_YTD, grossCents: gross },
    extra,
  )
}

const CALCULATORS: Record<TaxRuleDef['calculator'], (rule: TaxRuleDef, gross: number, ytd: YearToDate, params: TaxParams) => TaxResult> = {
  pl_employment: plEmployment,
  pl_mandate: plMandate,
  pl_specific_work: plSpecificWork,
  uk_paye: ukPaye,
  ua_employment: uaEmployment,
  ua_civil: uaCivil,
  se_employment: seEmployment,
}

/** Run a specific rule (e.g. the version stored on a historical period). */
export function calculateWithRule(rule: TaxRuleDef, grossCents: number, params: TaxParams = {}, ytd: YearToDate = EMPTY_YTD): TaxResult {
  if (grossCents < 0) throw new Error('Gross cannot be negative')
  return CALCULATORS[rule.calculator](rule, grossCents, ytd, params)
}

/** Gross → net for the current settings. */
export function calculateTax(ctx: TaxContext, grossCents: number): TaxResult {
  const support = supportFor(ctx)
  if (support.status === 'manual') return unsupported(grossCents, support.reason ?? '')
  if (!support.rule) return unsupported(grossCents, support.reason ?? 'Не підтримується')
  return calculateWithRule(support.rule, grossCents, ctx.params, ctx.ytd)
}

/**
 * Net → gross: smallest gross (in minor units) whose net is at least the target.
 * Works for any supported rule because net never decreases when gross grows.
 */
export function grossForNet(ctx: TaxContext, netCents: number): TaxResult {
  const first = calculateTax(ctx, netCents)
  if (first.status === 'unsupported') return first
  let lo = netCents
  let hi = Math.max(netCents * 2, 100)
  while (calculateTax(ctx, hi).netCents < netCents) hi *= 2
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (calculateTax(ctx, mid).netCents >= netCents) hi = mid
    else lo = mid + 1
  }
  return calculateTax(ctx, lo)
}

/** Manual estimate: one percentage of gross, clearly not an official calculation. */
export function manualEstimate(grossCents: number, percentBp: number): { taxCents: number; netCents: number } {
  const taxCents = pct(grossCents, percentBp)
  return { taxCents, netCents: grossCents - taxCents }
}

export function addYtd(a: YearToDate, b: YearToDate): YearToDate {
  return {
    grossCents: a.grossCents + b.grossCents,
    pensionBaseCents: a.pensionBaseCents + b.pensionBaseCents,
    taxBaseCents: a.taxBaseCents + b.taxBaseCents,
    exemptCents: a.exemptCents + b.exemptCents,
  }
}

export const STATUS_LABEL: Record<SupportStatus | 'manual', string> = {
  full: 'Повністю підтримується',
  partial: 'Частково підтримується',
  unsupported: 'Не підтримується',
  manual: 'Ручна оцінка',
}

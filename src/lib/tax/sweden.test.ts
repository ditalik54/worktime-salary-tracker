import { describe, expect, it } from 'vitest'
import { calculateTax, findRule, grossForNet, seAnnualTax, seMonthlyWithholding } from './engine'
import { TAX_RULES } from './rules'

const rule = TAX_RULES.find((r) => r.version === 'SE-EMP-2026.1')!
const p = rule.parameters
const kr = (v: number) => v * 100

// Skatteverket, "Skatteavdrag för månadslön 2026" (SKVFS 2025:20), column 1
const OFFICIAL: Record<number, Array<[number, number]>> = {
  29: [[5000, 412], [12000, 1425], [18000, 2563], [22000, 3415], [30000, 5177], [41000, 7689], [55000, 11749], [62000, 15172], [75000, 21542]],
  32: [[5000, 412], [15000, 2155], [25000, 4484], [30000, 5703], [35000, 6922], [40000, 8151], [45000, 9751], [50000, 11351], [55000, 12951], [60000, 15544], [70000, 20744], [80000, 25944]],
  36: [[5000, 412], [12000, 1747], [18000, 3161], [22000, 4223], [30000, 6404], [41000, 9514], [55000, 14554], [62000, 18467], [75000, 25747]],
}
// first percentage row above 80 000 kr
const PERCENT: Record<number, number> = { 29: 30, 32: 32, 36: 36 }

describe('Sweden 2026, monthly withholding = official tax tables', () => {
  for (const [table, rows] of Object.entries(OFFICIAL)) {
    it(`table ${table}, column 1`, () => {
      for (const [salary, tax] of rows) expect([salary, seMonthlyWithholding(p, kr(salary), Number(table)).monthly]).toEqual([salary, kr(tax)])
    })
    it(`table ${table}: ${PERCENT[Number(table)]} % just above 80 000 kr`, () => {
      expect(seMonthlyWithholding(p, kr(80_100), Number(table)).percent).toBe(PERCENT[Number(table)])
    })
  }

  it('a salary inside a bracket uses the bracket of the table (29 801–30 000 kr)', () => {
    expect(seMonthlyWithholding(p, kr(29_850.5), 32).monthly).toBe(kr(5703))
  })

  it('SKV 433 bilaga 3, example 1: 18 000 kr, table 34', () => {
    const a = seAnnualTax(p, kr(216_000), 34)
    expect(a.ga).toBe(kr(42_400))
    expect(a.bfi).toBe(kr(173_600))
    expect(a.municipal).toBe(kr(57_010))
    expect(a.pension).toBe(kr(15_100))
    expect(a.jsa).toBe(kr(23_316))
    expect(a.earnedReduction).toBe(kr(1_002))
    expect(a.publicService).toBe(kr(1_184))
    expect(a.fees).toBe(kr(2_013))
    expect(a.total).toBe(kr(35_889))
    expect(seMonthlyWithholding(p, kr(18_000), 34).monthly).toBe(kr(2_990))
  })

  it('SKV 433 bilaga 3, example 2: 2 600 kr, pension credit limited to municipal tax', () => {
    const a = seAnnualTax(p, kr(31_200), 34)
    expect(a.ga).toBe(kr(25_100))
    expect(a.municipal).toBe(kr(2_003))
    expect(a.pension).toBe(kr(2_200))
    expect(a.pensionCredit).toBe(kr(2_003))
    expect(a.jsa).toBe(0)
    expect(seMonthlyWithholding(p, kr(2_600), 34).monthly).toBe(kr(194))
  })

  it('SKV 433 bilaga 3, example 3: 85 000 kr, state tax and 35 %', () => {
    const a = seAnnualTax(p, kr(1_020_000), 34)
    expect(a.state).toBe(kr(71_920))
    expect(a.municipal).toBe(kr(329_253))
    expect(a.pension).toBe(kr(47_100))
    expect(a.jsa).toBe(kr(53_134))
    expect(a.total).toBe(kr(359_353))
    const m = seMonthlyWithholding(p, kr(85_000), 34)
    expect(m.percent).toBe(35)
    expect(m.monthly).toBe(kr(29_750))
  })
})

describe('Sweden in the engine', () => {
  const ctx = { workCountry: 'SE', taxResidence: 'SE', contract: 'employment', payDate: '2026-05-25' }

  it('is fully supported, with the April rule from 1 April 2026', () => {
    expect(findRule({ ...ctx, payDate: '2026-02-25' })?.version).toBe('SE-EMP-2026.1')
    expect(findRule(ctx)?.version).toBe('SE-EMP-2026.2')
    expect(findRule({ ...ctx, payDate: '2026-12-25' })?.version).toBe('SE-EMP-2026.2')
  })

  it('net = gross − table tax; employer contributions are separate', () => {
    const r = calculateTax({ ...ctx, params: { seTable: 32 } }, kr(30_000))
    expect(r.status).toBe('full')
    expect(r.totalDeductionsCents).toBe(kr(5_703))
    expect(r.netCents).toBe(kr(24_297))
    expect(r.employerCents).toBe(kr(9_426)) // 31.42 %
    expect(r.lines.reduce((s, l) => s + (l.kind === 'employer' ? 0 : l.amountCents), 0)).toBe(kr(5_703))
    expect(r.lines.every((l) => l.amountCents >= 0)).toBe(true)
  })

  it('born 2003–2007: 20.81 % up to 25 000 kr only from April 2026', () => {
    const params = { seTable: 32, seYouth: true }
    expect(calculateTax({ ...ctx, params }, kr(30_000)).employerCents).toBe(kr(5_202.5) + kr(1_571))
    expect(calculateTax({ ...ctx, payDate: '2026-03-25', params }, kr(30_000)).employerCents).toBe(kr(9_426))
  })

  it('without a table number the default table 32 is used and said so', () => {
    const r = calculateTax(ctx, kr(30_000))
    expect(r.totalDeductionsCents).toBe(kr(5_703))
    expect(r.limitations.some((l) => l.includes('за замовчуванням'))).toBe(true)
  })

  it('net → gross finds a salary that gives the wanted net', () => {
    const r = grossForNet({ ...ctx, params: { seTable: 32 } }, kr(24_297))
    expect(r.netCents).toBeGreaterThanOrEqual(kr(24_297))
    // the tables move in 100/200 kr steps, so several salaries give almost the same net
    expect(Math.abs(r.grossCents - kr(30_000))).toBeLessThanOrEqual(kr(200))
  })

  it('a different tax residence is not supported', () => {
    expect(calculateTax({ ...ctx, taxResidence: 'PL' }, kr(30_000)).status).toBe('unsupported')
  })
})

// Skatteverket, "Skatteavdrag för månadslön 2027" (SKVFS 2026:19), column 1
const rule27 = TAX_RULES.find((r) => r.version === 'SE-EMP-2027.1')!
const OFFICIAL_2027: Record<number, Array<[number, number]>> = {
  29: [[5000, 412], [12000, 1420], [18000, 2557], [22000, 3409], [30000, 5171], [41000, 7665], [55000, 11725], [62000, 14858], [75000, 21228]],
  32: [[5000, 412], [15000, 2153], [25000, 4477], [30000, 5696], [35000, 6915], [40000, 8132], [45000, 9724], [50000, 11324], [55000, 12924], [60000, 15227], [70000, 20427], [80000, 25627]],
  36: [[5000, 412], [12000, 1741], [18000, 3153], [22000, 4215], [30000, 6396], [41000, 9482], [55000, 14522], [62000, 18145], [75000, 25426]],
}
const PERCENT_2027: Record<number, number> = { 29: 30, 32: 32, 36: 35 }

describe('Sweden 2027, monthly withholding = official tax tables', () => {
  for (const [table, rows] of Object.entries(OFFICIAL_2027)) {
    it(`table ${table}, column 1`, () => {
      for (const [salary, tax] of rows) expect([salary, seMonthlyWithholding(rule27.parameters, kr(salary), Number(table)).monthly]).toEqual([salary, kr(tax)])
    })
    it(`table ${table}: ${PERCENT_2027[Number(table)]} % just above 80 000 kr`, () => {
      expect(seMonthlyWithholding(rule27.parameters, kr(80_100), Number(table)).percent).toBe(PERCENT_2027[Number(table)])
    })
  }

  it('pays in 2027 use the 2027 rules; the youth reduction ends after September', () => {
    const ctx = { workCountry: 'SE', taxResidence: 'SE', contract: 'employment', payDate: '2027-01-25' }
    expect(findRule(ctx)?.version).toBe('SE-EMP-2027.1')
    expect(findRule({ ...ctx, payDate: '2027-10-25' })?.version).toBe('SE-EMP-2027.2')
    const params = { seTable: 32, seYouth: true }
    const jan = calculateTax({ ...ctx, params }, kr(30_000))
    expect(jan.totalDeductionsCents).toBe(kr(5_696))
    expect(jan.employerCents).toBe(kr(5_202.5) + kr(1_571))
    expect(jan.lines.some((l) => l.label.includes('2004–2008'))).toBe(true)
    expect(calculateTax({ ...ctx, payDate: '2027-10-25', params }, kr(30_000)).employerCents).toBe(kr(9_426))
  })
})

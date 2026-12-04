import { describe, expect, it } from 'vitest'
import { calculateTax, calculateWithRule, grossForNet, supportFor, ruleByVersion, EMPTY_YTD, addYtd, type TaxContext } from './engine'
import { TAX_RULES } from './rules'

const pl = (contract: string, params = {}): TaxContext => ({ workCountry: 'PL', taxResidence: 'PL', contract, payDate: '2026-05-25', params })
const line = (r: ReturnType<typeof calculateTax>, key: string) => r.lines.find((l) => l.key === key)?.amountCents

describe('Poland — umowa o pracę 2026', () => {
  it('minimum wage 4 806 zł with PIT-2: net 3 605,85 zł (gov.pl: "około 3606 zł netto")', () => {
    const r = calculateTax(pl('employment', { pit2: true }), 480_600)
    expect(r.status).toBe('full')
    expect(line(r, 'pension')).toBe(46_907)
    expect(line(r, 'disability')).toBe(7_209)
    expect(line(r, 'sickness')).toBe(11_775)
    expect(r.socialCents).toBe(65_891)
    expect(r.healthCents).toBe(37_324)
    expect(r.incomeTaxCents).toBe(16_800)
    expect(r.netCents).toBe(360_585)
    expect(r.ruleVersion).toBe('PL-UOP-2026.1')
  })

  it('employer contributions are shown but never reduce net', () => {
    const r = calculateTax(pl('employment', { pit2: true }), 480_600)
    expect(r.employerCents).toBeGreaterThan(0)
    expect(r.netCents).toBe(r.grossCents - r.totalDeductionsCents)
    expect(r.totalDeductionsCents).toBe(r.socialCents + r.healthCents + r.incomeTaxCents + r.otherCents)
    // FP is due from the minimum wage on
    expect(r.lines.some((l) => l.key === 'er_fp')).toBe(true)
    expect(calculateTax(pl('employment'), 300_000).lines.some((l) => l.key === 'er_fp')).toBe(false)
  })

  it('without PIT-2 the advance is 300 zł higher', () => {
    const a = calculateTax(pl('employment', { pit2: true }), 800_000)
    const b = calculateTax(pl('employment'), 800_000)
    expect(b.incomeTaxCents - a.incomeTaxCents).toBe(30_000)
  })

  it('raised KUP (300 zł) lowers the tax base by 50 zł', () => {
    const a = calculateTax(pl('employment', { pit2: true }), 800_000)
    const b = calculateTax(pl('employment', { pit2: true, kupRaised: true }), 800_000)
    expect(a.incomeTaxCents - b.incomeTaxCents).toBe(600)
  })

  it('32% applies above 120 000 zł of year-to-date tax base', () => {
    const ctx = { ...pl('employment', { pit2: true }), ytd: { ...EMPTY_YTD, taxBaseCents: 12_000_000 } }
    const r = calculateTax(ctx, 1_000_000)
    const base = 1_000_000 - r.socialCents - 25_000
    expect(r.incomeTaxCents).toBe(Math.round((Math.round(base / 100) * 100 * 0.32 - 30_000) / 100) * 100)
  })

  it('pension and disability stop at the 282 600 zł cap', () => {
    const ctx = { ...pl('employment'), ytd: { ...EMPTY_YTD, pensionBaseCents: 28_260_000 } }
    const r = calculateTax(ctx, 2_000_000)
    expect(line(r, 'pension')).toBe(0)
    expect(line(r, 'disability')).toBe(0)
    expect(line(r, 'sickness')).toBe(49_000)
  })

  it('youth relief: no PIT under 26 within the 85 528 zł limit, ZUS still paid', () => {
    const r = calculateTax(pl('employment', { under26: true, pit2: true }), 600_000)
    expect(r.incomeTaxCents).toBe(0)
    expect(r.socialCents).toBeGreaterThan(0)
    const over = calculateTax({ ...pl('employment', { under26: true }), ytd: { ...EMPTY_YTD, exemptCents: 8_552_800 } }, 600_000)
    expect(over.incomeTaxCents).toBeGreaterThan(0)
  })
})

describe('Poland — umowa zlecenie / o dzieło 2026', () => {
  it('zlecenie 3 000 zł, no sickness, no PIT-2', () => {
    const r = calculateTax(pl('mandate'), 300_000)
    expect(r.socialCents).toBe(29_280 + 4_500) // 9,76% + 1,5%
    expect(r.healthCents).toBe(Math.round((300_000 - 33_780) * 0.09))
    const kup = Math.round((300_000 - 33_780) * 0.2)
    const base = Math.round((300_000 - 33_780 - kup) / 100) * 100
    expect(r.incomeTaxCents).toBe(Math.round((base * 0.12) / 100) * 100)
  })
  it('student under 26 on zlecenie: no ZUS, no health, no PIT', () => {
    const r = calculateTax(pl('mandate', { student: true, under26: true }), 300_000)
    expect(r.totalDeductionsCents).toBe(0)
    expect(r.netCents).toBe(300_000)
  })
  it('dzieło 1 000 zł: 20% KUP, 12% of 800 = 96 zł', () => {
    const r = calculateTax(pl('specific_work'), 100_000)
    expect(r.incomeTaxCents).toBe(9_600)
    expect(r.netCents).toBe(90_400)
    expect(calculateTax(pl('specific_work', { copyright: true }), 100_000).incomeTaxCents).toBe(6_000)
  })
})

describe('United Kingdom — PAYE 2026/27 (partial)', () => {
  const uk = (params = {}): TaxContext => ({ workCountry: 'GB', taxResidence: 'GB', contract: 'paye', payDate: '2026-06-25', params })
  it('£3 000 a month, England: tax £390.50, NI £156.16', () => {
    const r = calculateTax(uk(), 300_000)
    expect(r.status).toBe('partial')
    expect(r.incomeTaxCents).toBe(39_050)
    expect(r.socialCents).toBe(15_616)
    expect(r.netCents).toBe(300_000 - 39_050 - 15_616)
    expect(r.employerCents).toBe(Math.round((300_000 - 41_700) * 0.15))
  })
  it('pay date before 6 April 2026 has no verified rule', () => {
    expect(supportFor({ workCountry: 'GB', taxResidence: 'GB', contract: 'paye', payDate: '2026-03-25' }).status).toBe('unsupported')
  })
})

describe('Ukraine 2026', () => {
  const ua = (contract: string, params = {}): TaxContext => ({ workCountry: 'UA', taxResidence: 'UA', contract, payDate: '2026-05-25', params })
  it('salary 30 000 грн: ПДФО 5 400, ВЗ 1 500, net 23 100, ЄСВ 6 600 (DTKT example 1)', () => {
    const r = calculateTax(ua('employment'), 3_000_000)
    expect(r.incomeTaxCents).toBe(540_000)
    expect(r.otherCents).toBe(150_000)
    expect(r.netCents).toBe(2_310_000)
    expect(r.employerCents).toBe(660_000)
  })
  it('ПСП 1 664 грн reduces the ПДФО base when salary ≤ 4 660 грн', () => {
    const r = calculateTax(ua('employment', { uaPsp: true }), 466_000)
    expect(r.incomeTaxCents).toBe(Math.round((466_000 - 166_400) * 0.18))
    const over = calculateTax(ua('employment', { uaPsp: true }), 466_100)
    expect(over.incomeTaxCents).toBe(Math.round(466_100 * 0.18))
  })
  it('ЄСВ base is capped at 20 minimum wages', () => {
    expect(calculateTax(ua('civil'), 30_000_000).employerCents).toBe(Math.round(17_294_000 * 0.22))
  })
})

describe('support statuses', () => {
  it('unsupported combinations never get an invented result', () => {
    for (const ctx of [
      { workCountry: 'DE', taxResidence: 'DE', contract: 'employment', payDate: '2026-05-25' },
      { workCountry: 'PL', taxResidence: 'PL', contract: 'b2b', payDate: '2026-05-25' },
      { workCountry: 'PL', taxResidence: 'UA', contract: 'employment', payDate: '2026-05-25' },
      { workCountry: 'PL', taxResidence: 'PL', contract: 'employment', payDate: '2027-01-25' },
    ]) {
      const r = calculateTax(ctx, 500_000)
      expect(r.status).toBe('unsupported')
      expect(r.lines).toHaveLength(0)
      expect(r.reason).toBeTruthy()
    }
  })
  it('manual contract is reported as manual', () => {
    expect(supportFor({ workCountry: 'PL', taxResidence: 'PL', contract: 'manual', payDate: '2026-05-25' }).status).toBe('manual')
  })
  it('explicit tax year selects that year', () => {
    expect(supportFor({ workCountry: 'PL', taxResidence: 'PL', contract: 'employment', payDate: '2027-01-25', taxYear: 2026 }).rule?.version).toBe('PL-UOP-2026.1')
  })
})

describe('net → gross', () => {
  it('finds the gross that yields the requested net', () => {
    const ctx = pl('employment', { pit2: true })
    const r = grossForNet(ctx, 360_585)
    expect(r.netCents).toBeGreaterThanOrEqual(360_585)
    expect(calculateTax(ctx, r.grossCents - 1).netCents).toBeLessThan(360_585)
  })
})

describe('historical rule versions', () => {
  it('every rule has a unique version, sources and a verification date', () => {
    const versions = TAX_RULES.map((r) => r.version)
    expect(new Set(versions).size).toBe(versions.length)
    for (const r of TAX_RULES) {
      expect(r.sources.length).toBeGreaterThan(0)
      expect(r.lastVerified).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(r.effectiveFrom <= r.effectiveTo).toBe(true)
    }
  })
  it('a stored version recomputes identically', () => {
    const rule = ruleByVersion('PL-UOP-2026.1')!
    expect(calculateWithRule(rule, 480_600, { pit2: true }).netCents).toBe(360_585)
  })
  it('year-to-date accumulates', () => {
    const a = calculateTax(pl('employment'), 500_000).ytdDelta
    expect(addYtd(a, a).grossCents).toBe(1_000_000)
  })
})

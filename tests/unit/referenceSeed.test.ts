import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { COUNTRIES, CURRENCIES } from '../../src/lib/geo'
import { TAX_RULES } from '../../src/lib/tax/rules'

const dir = resolve(process.cwd(), 'supabase/migrations')
// every reference-data migration together (later ones add rule versions, earlier ones are never edited)
const seed = readdirSync(dir)
  .filter((f) => f.endsWith('_reference_data.sql') || f.includes('_reference_data_'))
  .sort()
  .map((f) => readFileSync(resolve(dir, f), 'utf8'))
  .join('\n')

describe('database reference seed matches the app configuration', () => {
  it('every country, currency and rule version is in the generated migration', () => {
    for (const c of COUNTRIES) expect(seed).toContain(`('${c.code}', '${c.nameUk.replaceAll("'", "''")}'`)
    for (const c of CURRENCIES) expect(seed).toContain(`('${c.code}', `)
    for (const r of TAX_RULES) {
      expect(seed).toContain(`'${r.version}'`)
      expect(seed).toContain(JSON.stringify(r.parameters).replaceAll("'", "''"))
    }
  })
  it('the required countries are all present with current currencies', () => {
    const required = 'UA PL DE CZ SK AT CH GB NO SE DK RO BG HU FR IT ES PT NL BE IE GR HR SI RS AL BA ME MK XK MD IS EE LV LT FI LU MT CY TR GE AM AZ BY RU AD MC SM VA LI'.split(' ')
    const codes = new Set(COUNTRIES.map((c) => c.code))
    for (const code of required) expect(codes.has(code)).toBe(true)
    const required$ = 'EUR PLN GBP CHF CZK DKK SEK NOK HUF RON ISK ALL BAM MKD RSD MDL UAH RUB BYN GEL AMD AZN TRY'.split(' ')
    const cur = new Set(CURRENCIES.filter((c) => !c.historical).map((c) => c.code))
    for (const c of required$) expect(cur.has(c)).toBe(true)
    for (const c of COUNTRIES) expect(cur.has(c.currency)).toBe(true)
    expect(COUNTRIES.find((c) => c.code === 'BG')?.currency).toBe('EUR')
    for (const c of ['AD', 'MC', 'SM', 'VA', 'ME', 'XK']) expect(COUNTRIES.find((x) => x.code === c)?.currency).toBe('EUR')
  })
})

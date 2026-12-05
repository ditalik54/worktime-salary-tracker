import { COUNTRIES, type CountryDef } from './countries'
import { CURRENCIES, type CurrencyDef } from './currencies'

export { COUNTRIES, CURRENCIES }
export type { CountryDef, CurrencyDef }

const byCountry = new Map(COUNTRIES.map((c) => [c.code, c]))
const byCurrency = new Map(CURRENCIES.map((c) => [c.code, c]))

export function getCountry(code: string | null | undefined): CountryDef | undefined {
  return code ? byCountry.get(code) : undefined
}

export function getCurrency(code: string | null | undefined): CurrencyDef | undefined {
  return code ? byCurrency.get(code) : undefined
}

/** Default (current official) currency for a country; PLN if the country is unknown. */
export function defaultCurrencyFor(countryCode: string): string {
  return byCountry.get(countryCode)?.currency ?? 'PLN'
}

/** ISO 4217 minor unit, 2 for unknown codes. */
export function minorUnits(currency: string): number {
  return byCurrency.get(currency)?.minor ?? 2
}

/** Flag emoji from regional-indicator letters (works for XK on most platforms as well). */
export function flagEmoji(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return ''
  return String.fromCodePoint(...[...code].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65))
}

/** Currency symbol as rendered by Intl (narrow form), e.g. PLN -> "zł". */
export function currencySymbol(code: string): string {
  try {
    const part = new Intl.NumberFormat('uk-UA', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0)
      .find((p) => p.type === 'currency')
    return part?.value ?? code
  } catch {
    return code
  }
}

/** Countries whose taxes the app calculates; only these are offered in the selectors. */
export const SUPPORTED_COUNTRY_CODES = ['SE', 'PL', 'UA', 'GB'] as const

/** Countries sorted by Ukrainian name, for selectors. */
export const COUNTRIES_SORTED = [...COUNTRIES].sort((a, b) => a.nameUk.localeCompare(b.nameUk, 'uk'))
/** Current currencies first (sorted by code), historical last. */
export const CURRENCIES_SORTED = [...CURRENCIES].sort((a, b) => Number(!!a.historical) - Number(!!b.historical) || a.code.localeCompare(b.code))

/** Supported countries for selectors, plus `keep` (a value already saved) so it still shows. */
export function selectableCountries(...keep: (string | null | undefined)[]): CountryDef[] {
  const allowed = new Set<string>([...SUPPORTED_COUNTRY_CODES, ...keep.filter((k): k is string => !!k)])
  return COUNTRIES_SORTED.filter((c) => allowed.has(c.code))
}

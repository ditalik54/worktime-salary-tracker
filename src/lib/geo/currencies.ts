/**
 * Currencies used in European countries (ISO 4217, list A.1 as of 2026).
 * `minor` is the ISO 4217 minor unit (number of decimal places).
 * BGN is kept only as a historical currency: Bulgaria adopted the euro on 1 January 2026
 * (ECB press release, 1 January 2026).
 */
export interface CurrencyDef {
  code: string
  nameUk: string
  nameEn: string
  minor: number
  historical?: boolean
  validTo?: string
}

export const CURRENCIES: CurrencyDef[] = [
  { code: 'EUR', nameUk: 'Євро', nameEn: 'Euro', minor: 2 },
  { code: 'PLN', nameUk: 'Польський злотий', nameEn: 'Polish złoty', minor: 2 },
  { code: 'UAH', nameUk: 'Українська гривня', nameEn: 'Ukrainian hryvnia', minor: 2 },
  { code: 'GBP', nameUk: 'Британський фунт', nameEn: 'Pound sterling', minor: 2 },
  { code: 'CHF', nameUk: 'Швейцарський франк', nameEn: 'Swiss franc', minor: 2 },
  { code: 'CZK', nameUk: 'Чеська крона', nameEn: 'Czech koruna', minor: 2 },
  { code: 'DKK', nameUk: 'Данська крона', nameEn: 'Danish krone', minor: 2 },
  { code: 'SEK', nameUk: 'Шведська крона', nameEn: 'Swedish krona', minor: 2 },
  { code: 'NOK', nameUk: 'Норвезька крона', nameEn: 'Norwegian krone', minor: 2 },
  { code: 'HUF', nameUk: 'Угорський форинт', nameEn: 'Hungarian forint', minor: 2 },
  { code: 'RON', nameUk: 'Румунський лей', nameEn: 'Romanian leu', minor: 2 },
  { code: 'ISK', nameUk: 'Ісландська крона', nameEn: 'Icelandic króna', minor: 0 },
  { code: 'ALL', nameUk: 'Албанський лек', nameEn: 'Albanian lek', minor: 2 },
  { code: 'BAM', nameUk: 'Конвертована марка Боснії і Герцеговини', nameEn: 'Convertible mark', minor: 2 },
  { code: 'MKD', nameUk: 'Македонський денар', nameEn: 'Macedonian denar', minor: 2 },
  { code: 'RSD', nameUk: 'Сербський динар', nameEn: 'Serbian dinar', minor: 2 },
  { code: 'MDL', nameUk: 'Молдовський лей', nameEn: 'Moldovan leu', minor: 2 },
  { code: 'RUB', nameUk: 'Російський рубль', nameEn: 'Russian ruble', minor: 2 },
  { code: 'BYN', nameUk: 'Білоруський рубль', nameEn: 'Belarusian ruble', minor: 2 },
  { code: 'GEL', nameUk: 'Грузинський ларі', nameEn: 'Georgian lari', minor: 2 },
  { code: 'AMD', nameUk: 'Вірменський драм', nameEn: 'Armenian dram', minor: 2 },
  { code: 'AZN', nameUk: 'Азербайджанський манат', nameEn: 'Azerbaijani manat', minor: 2 },
  { code: 'TRY', nameUk: 'Турецька ліра', nameEn: 'Turkish lira', minor: 2 },
  { code: 'BGN', nameUk: 'Болгарський лев (до 31.12.2025)', nameEn: 'Bulgarian lev (historical)', minor: 2, historical: true, validTo: '2025-12-31' },
]

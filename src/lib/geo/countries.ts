/**
 * European countries (geographic Europe and transcontinental states), ISO 3166-1 alpha-2.
 * Kosovo uses the user-assigned code XK (no ISO 3166-1 code exists).
 * `currency` is the current official currency (ISO 4217).
 */
export interface CountryDef {
  code: string
  nameUk: string
  nameEn: string
  currency: string
  eu?: boolean
}

export const COUNTRIES: CountryDef[] = [
  { code: 'AL', nameUk: 'Албанія', nameEn: 'Albania', currency: 'ALL' },
  { code: 'AD', nameUk: 'Андорра', nameEn: 'Andorra', currency: 'EUR' },
  { code: 'AM', nameUk: 'Вірменія', nameEn: 'Armenia', currency: 'AMD' },
  { code: 'AT', nameUk: 'Австрія', nameEn: 'Austria', currency: 'EUR', eu: true },
  { code: 'AZ', nameUk: 'Азербайджан', nameEn: 'Azerbaijan', currency: 'AZN' },
  { code: 'BY', nameUk: 'Білорусь', nameEn: 'Belarus', currency: 'BYN' },
  { code: 'BE', nameUk: 'Бельгія', nameEn: 'Belgium', currency: 'EUR', eu: true },
  { code: 'BA', nameUk: 'Боснія і Герцеговина', nameEn: 'Bosnia and Herzegovina', currency: 'BAM' },
  { code: 'BG', nameUk: 'Болгарія', nameEn: 'Bulgaria', currency: 'EUR', eu: true },
  { code: 'HR', nameUk: 'Хорватія', nameEn: 'Croatia', currency: 'EUR', eu: true },
  { code: 'CY', nameUk: 'Кіпр', nameEn: 'Cyprus', currency: 'EUR', eu: true },
  { code: 'CZ', nameUk: 'Чехія', nameEn: 'Czechia', currency: 'CZK', eu: true },
  { code: 'DK', nameUk: 'Данія', nameEn: 'Denmark', currency: 'DKK', eu: true },
  { code: 'EE', nameUk: 'Естонія', nameEn: 'Estonia', currency: 'EUR', eu: true },
  { code: 'FI', nameUk: 'Фінляндія', nameEn: 'Finland', currency: 'EUR', eu: true },
  { code: 'FR', nameUk: 'Франція', nameEn: 'France', currency: 'EUR', eu: true },
  { code: 'GE', nameUk: 'Грузія', nameEn: 'Georgia', currency: 'GEL' },
  { code: 'DE', nameUk: 'Німеччина', nameEn: 'Germany', currency: 'EUR', eu: true },
  { code: 'GR', nameUk: 'Греція', nameEn: 'Greece', currency: 'EUR', eu: true },
  { code: 'HU', nameUk: 'Угорщина', nameEn: 'Hungary', currency: 'HUF', eu: true },
  { code: 'IS', nameUk: 'Ісландія', nameEn: 'Iceland', currency: 'ISK' },
  { code: 'IE', nameUk: 'Ірландія', nameEn: 'Ireland', currency: 'EUR', eu: true },
  { code: 'IT', nameUk: 'Італія', nameEn: 'Italy', currency: 'EUR', eu: true },
  { code: 'XK', nameUk: 'Косово', nameEn: 'Kosovo', currency: 'EUR' },
  { code: 'LV', nameUk: 'Латвія', nameEn: 'Latvia', currency: 'EUR', eu: true },
  { code: 'LI', nameUk: 'Ліхтенштейн', nameEn: 'Liechtenstein', currency: 'CHF' },
  { code: 'LT', nameUk: 'Литва', nameEn: 'Lithuania', currency: 'EUR', eu: true },
  { code: 'LU', nameUk: 'Люксембург', nameEn: 'Luxembourg', currency: 'EUR', eu: true },
  { code: 'MT', nameUk: 'Мальта', nameEn: 'Malta', currency: 'EUR', eu: true },
  { code: 'MD', nameUk: 'Молдова', nameEn: 'Moldova', currency: 'MDL' },
  { code: 'MC', nameUk: 'Монако', nameEn: 'Monaco', currency: 'EUR' },
  { code: 'ME', nameUk: 'Чорногорія', nameEn: 'Montenegro', currency: 'EUR' },
  { code: 'NL', nameUk: 'Нідерланди', nameEn: 'Netherlands', currency: 'EUR', eu: true },
  { code: 'MK', nameUk: 'Північна Македонія', nameEn: 'North Macedonia', currency: 'MKD' },
  { code: 'NO', nameUk: 'Норвегія', nameEn: 'Norway', currency: 'NOK' },
  { code: 'PL', nameUk: 'Польща', nameEn: 'Poland', currency: 'PLN', eu: true },
  { code: 'PT', nameUk: 'Португалія', nameEn: 'Portugal', currency: 'EUR', eu: true },
  { code: 'RO', nameUk: 'Румунія', nameEn: 'Romania', currency: 'RON', eu: true },
  { code: 'RU', nameUk: 'Росія', nameEn: 'Russia', currency: 'RUB' },
  { code: 'SM', nameUk: 'Сан-Марино', nameEn: 'San Marino', currency: 'EUR' },
  { code: 'RS', nameUk: 'Сербія', nameEn: 'Serbia', currency: 'RSD' },
  { code: 'SK', nameUk: 'Словаччина', nameEn: 'Slovakia', currency: 'EUR', eu: true },
  { code: 'SI', nameUk: 'Словенія', nameEn: 'Slovenia', currency: 'EUR', eu: true },
  { code: 'ES', nameUk: 'Іспанія', nameEn: 'Spain', currency: 'EUR', eu: true },
  { code: 'SE', nameUk: 'Швеція', nameEn: 'Sweden', currency: 'SEK', eu: true },
  { code: 'CH', nameUk: 'Швейцарія', nameEn: 'Switzerland', currency: 'CHF' },
  { code: 'TR', nameUk: 'Туреччина', nameEn: 'Türkiye', currency: 'TRY' },
  { code: 'UA', nameUk: 'Україна', nameEn: 'Ukraine', currency: 'UAH' },
  { code: 'GB', nameUk: 'Велика Британія', nameEn: 'United Kingdom', currency: 'GBP' },
  { code: 'VA', nameUk: 'Ватикан', nameEn: 'Vatican City', currency: 'EUR' },
]

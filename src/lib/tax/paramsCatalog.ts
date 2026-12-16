import type { TaxParams } from './engine'

export interface ParamDef {
  key: keyof TaxParams
  label: string
  hint?: string
  /** a whole-number choice (rendered as a select); booleans otherwise */
  choices?: { min: number; max: number; fallback: number }
}

/** Personal tax parameters that the selected country/contract legislation needs. */
const CATALOG: Record<string, ParamDef[]> = {
  'PL|employment': [
    { key: 'pit2', label: 'Подано PIT-2', hint: 'Роботодавець щомісяця зменшує аванс податку на 300 zł' },
    { key: 'kupRaised', label: 'Підвищені витрати (KUP) 300 zł', hint: 'Якщо ви живете в іншому місті, ніж робота' },
    { key: 'under26', label: 'Мені менше 26 років', hint: 'Ulga dla młodych: без PIT до 85 528 zł доходу на рік' },
  ],
  'PL|mandate': [
    { key: 'under26', label: 'Мені менше 26 років', hint: 'Ulga dla młodych: без PIT до 85 528 zł на рік' },
    { key: 'student', label: 'Студент / учень (до 26 років)', hint: 'Без внесків ZUS і внеску на здоров’я' },
    { key: 'sickness', label: 'Добровільне страхування на хворобу (chorobowe)' },
    { key: 'pit2', label: 'Подано PIT-2 замовнику', hint: 'Зменшення авансу податку на 300 zł' },
  ],
  'PL|specific_work': [{ key: 'copyright', label: 'Передача авторських прав', hint: '50% витрат (KUP) замість 20%' }],
  'GB|paye': [{ key: 'scotland', label: 'Scottish taxpayer', hint: 'Шотландські ставки Income Tax' }],
  'SE|employment': [
    {
      key: 'seTable',
      label: 'Податкова таблиця (skattetabell)',
      hint: 'Номер з вашої A-skattsedel або на сайті Skatteverket: комунальний + регіональний податок, begravningsavgift і kyrkoavgift, округлено',
      choices: { min: 29, max: 42, fallback: 32 },
    },
    { key: 'seYouth', label: 'Молодий працівник: народжений(а) у 2003–2007 (2026) або 2004–2008 (2027)', hint: 'З 1 квітня 2026 до 30 вересня 2027 роботодавець платить 20,81% замість 31,42% із зарплати до 25 000 kr' },
  ],
  'UA|employment': [{ key: 'uaPsp', label: 'Податкова соціальна пільга (ПСП)', hint: 'Якщо подано заяву і зарплата не більше 4 660 грн' }],
}

export function paramsFor(country: string, contract: string): ParamDef[] {
  return CATALOG[`${country}|${contract}`] ?? []
}

/** Keep only parameters that apply to the selected country/contract. */
export function cleanParams(
  country: string,
  contract: string,
  params: Record<string, boolean | number | undefined>,
): Record<string, boolean | number> {
  const out: Record<string, boolean | number> = {}
  for (const d of paramsFor(country, contract)) {
    const v = params[d.key]
    if (d.choices) {
      const num = Number(v)
      out[d.key] = Number.isInteger(num) && num >= d.choices.min && num <= d.choices.max ? num : d.choices.fallback
    } else if (v === true) out[d.key] = true
  }
  return out
}

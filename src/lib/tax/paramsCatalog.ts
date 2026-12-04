import type { TaxParams } from './engine'

export interface ParamDef {
  key: keyof TaxParams
  label: string
  hint?: string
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
  'UA|employment': [{ key: 'uaPsp', label: 'Податкова соціальна пільга (ПСП)', hint: 'Якщо подано заяву і зарплата не більше 4 660 грн' }],
}

export function paramsFor(country: string, contract: string): ParamDef[] {
  return CATALOG[`${country}|${contract}`] ?? []
}

/** Keep only parameters that apply to the selected country/contract. */
export function cleanParams(country: string, contract: string, params: Record<string, boolean | undefined>): Record<string, boolean> {
  const keys = new Set(paramsFor(country, contract).map((p) => p.key as string))
  return Object.fromEntries(Object.entries(params).filter(([k, v]) => keys.has(k) && v === true)) as Record<string, boolean>
}

/** Employment / contract types offered per work country. Only some have verified rules (see rules.ts). */
export interface ContractDef {
  code: string
  label: string
  hint?: string
}

export const MANUAL_CONTRACT: ContractDef = {
  code: 'manual',
  label: 'Ручна оцінка (власний %)',
  hint: 'Ви самі вказуєте відсоток утримань. Це не офіційний податковий розрахунок.',
}

const BY_COUNTRY: Record<string, ContractDef[]> = {
  PL: [
    { code: 'employment', label: 'Umowa o pracę (трудовий договір)' },
    { code: 'mandate', label: 'Umowa zlecenie' },
    { code: 'specific_work', label: 'Umowa o dzieło' },
    { code: 'b2b', label: 'B2B (власна діяльність)' },
  ],
  GB: [
    { code: 'paye', label: 'PAYE employment (найм)' },
    { code: 'self_employed', label: 'Self-employed' },
  ],
  UA: [
    { code: 'employment', label: 'Трудовий договір' },
    { code: 'civil', label: 'Цивільно-правовий договір (ЦПХ)' },
    { code: 'fop', label: 'ФОП' },
  ],
  SE: [
    { code: 'employment', label: 'Anställning (найм, A-skatt)' },
    { code: 'self_employed', label: 'Enskild firma (F-skatt)' },
  ],
  DE: [
    { code: 'employment', label: 'Arbeitsvertrag (найм)' },
    { code: 'self_employed', label: 'Selbstständig' },
  ],
  CZ: [
    { code: 'employment', label: 'Pracovní smlouva (найм)' },
    { code: 'dpp', label: 'DPP' },
    { code: 'dpc', label: 'DPČ' },
    { code: 'self_employed', label: 'OSVČ (самозайнятість)' },
  ],
}

const GENERIC: ContractDef[] = [
  { code: 'employment', label: 'Найм (трудовий договір)' },
  { code: 'self_employed', label: 'Самозайнятість' },
]

/** Contract options for a work country; manual estimate is always available. */
export function contractsFor(country: string): ContractDef[] {
  return [...(BY_COUNTRY[country] ?? GENERIC), MANUAL_CONTRACT]
}

export function contractLabel(country: string, code: string): string {
  return contractsFor(country).find((c) => c.code === code)?.label ?? code
}

import { saveTextFile } from './download'
/** RFC 4180 CSV with a UTF-8 BOM so Excel opens Ukrainian text correctly. */
export type CsvValue = string | number | null | undefined

export function escapeCsv(value: CsvValue, delimiter = ';'): string {
  if (value === null || value === undefined) return ''
  let s = String(value)
  // Protect against CSV/formula injection in spreadsheet apps
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}`
  if (s.includes(delimiter) || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

export function toCsv(headers: string[], rows: CsvValue[][], delimiter = ';'): string {
  const lines = [headers, ...rows].map((r) => r.map((v) => escapeCsv(v, delimiter)).join(delimiter))
  return '﻿' + lines.join('\r\n') + '\r\n'
}

export function downloadCsv(filename: string, csv: string): void {
  void saveTextFile(filename, csv, 'text/csv;charset=utf-8')
}

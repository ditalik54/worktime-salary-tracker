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
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

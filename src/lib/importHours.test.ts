import { describe, expect, it } from 'vitest'
import { normName, parseHoursText, resolveObjectNames } from './importHours'

// text recognised (OCR) from the real phone screenshot
const OCR = `12:07 SM + » Rall EE
< TlopuHM MM +:
10.11.26. 11 Tim 7430 Lagmanen 230
11.11.26. 11 tim 7430 Lagmanen
12.11.26. 11 Tim 7430 Lagmanen
16.11.26. 10 Tim 7430 Lagmanen
26.11.26. 14 Tim 7430 Lagmanen
28.11.26. 8 Tim 7422 Magnusvagen
30.11.26. 10 Tim 7430 Lagmanen
1.12.26. 12 Tim 7430 Lagmanen
4.12.26. 11 tim 7430 Lagmanen
4 T Aav 15+ 4`

describe('parseHoursText', () => {
  it('reads the phone note: date, hours, object; ignores other lines', () => {
    const rows = parseHoursText(OCR, '2026-12-05')
    expect(rows).toHaveLength(9)
    expect(rows[0]).toMatchObject({ date: '2026-11-10', hours: 11, object: '7430 Lagmanen 230' })
    expect(rows[5]).toMatchObject({ date: '2026-11-28', hours: 8, object: '7422 Magnusvagen' })
    expect(rows[7]).toMatchObject({ date: '2026-12-01', hours: 12, object: '7430 Lagmanen' })
    expect(rows.every((r) => !r.error)).toBe(true)
  })
  it('other spellings: no year, decimals, Ukrainian unit, no object, bad values', () => {
    const rows = parseHoursText('05.12 7,5 год Склад\n6.12.2026 8\n31.02.26 8 tim X\n7.12.26 30 tim X', '2026-12-05')
    expect(rows.map((r) => [r.date, r.hours, r.object, !!r.error])).toEqual([
      ['2026-12-05', 7.5, 'Склад', false],
      ['2026-12-06', 8, '', false],
      [null, 8, 'X', true],
      ['2026-12-07', 30, 'X', true],
    ])
  })
})

describe('resolveObjectNames', () => {
  const objects = [{ id: 'm', name: 'Mineral' }, { id: 'g', name: '7422 Magnusvägen' }]
  it('matches existing objects ignoring case and ä/a, merges longer spellings into the short one', () => {
    const r = resolveObjectNames(['7430 Lagmanen 230', '7430 Lagmanen', '7422 Magnusvagen', 'mineral'], objects)
    expect(r.get('7430 Lagmanen 230')).toEqual({ kind: 'new', name: '7430 Lagmanen' })
    expect(r.get('7430 Lagmanen')).toEqual({ kind: 'new', name: '7430 Lagmanen' })
    expect(r.get('7422 Magnusvagen')).toEqual({ kind: 'existing', id: 'g' })
    expect(r.get('mineral')).toEqual({ kind: 'existing', id: 'm' })
  })
  it('same site number = same object', () => {
    expect(resolveObjectNames(['7422 Magnus'], objects).get('7422 Magnus')).toEqual({ kind: 'existing', id: 'g' })
    expect(normName('Magnusvägen!')).toBe('magnusvagen')
  })
})

describe('parseHoursText: notes with month names and time ranges', () => {
  // real OCR output of a notes screenshot, misreadings included ("З" for 3, "no" for "по", "13,6 ro")
  const ocr = `0000 ot Ne
< [GE
Листопад 2026
2 листопода з 13:30 no 01:30 = 12 год
З листопода 3 13:30 no 01:30 = 12 год
7 листопада 3 07:00 no 15:00 = 8 год
23 листопода з 12:00 no 01:30 = 13,6 ro
24 листопода з 08:00 no 01:00 = 17 год
25 листопада 08:30 no 01:00 = 16,5 год
26 листопада 08:00 по 21:30 = 13,5ron
2715
= Фо g`
  const rows = parseHoursText(ocr, '2026-12-13')
  it('reads every dated line and ignores the rest', () => {
    expect(rows.map((r) => r.date)).toEqual(['2026-11-02', '2026-11-03', '2026-11-07', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'])
    expect(rows.every((r) => !r.error)).toBe(true)
  })
  it('counts hours from the time range, overnight included', () => {
    expect(rows.map((r) => r.hours)).toEqual([12, 12, 8, 13.5, 17, 16.5, 13.5])
  })
  it('has no object for these lines', () => {
    expect(rows.every((r) => r.object === '')).toBe(true)
  })
  it('uses the header year and the written hours when there are no times', () => {
    const r = parseHoursText('Грудень 2025\n5 грудня = 8 год Склад', '2026-12-13')
    expect(r).toEqual([expect.objectContaining({ date: '2025-12-05', hours: 8, object: 'Склад' })])
  })
  it('does not mistake July for November', () => {
    expect(parseHoursText('3 липня з 08:00 по 16:00', '2026-12-13')[0].date).toBe('2026-07-03')
  })
})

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

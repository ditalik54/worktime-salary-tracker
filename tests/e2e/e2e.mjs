// Browser end-to-end run against a running build connected to a LOCAL Supabase stack.
// Usage: see README → "Tests". Requires `npm i -D playwright` (not installed by default).
import { mkdirSync } from "node:fs"
import { chromium } from 'playwright'
mkdirSync("tests/e2e/shots", { recursive: true })
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:4173'
const out = (m) => console.log(m)
const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'uk-UA', timezoneId: 'Europe/Warsaw' })
// the expected figures use the verified 2026 rules: keep "today" inside a period paid in 2026
const FIXED_NOW = new Date(process.env.E2E_TODAY ?? '2026-12-05T12:00:00+01:00')
await ctx.clock.setFixedTime(FIXED_NOW)
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))

const email = `e2e-${Date.now()}@example.com`
const pass = 'very-secure-pass-1'

// unauthenticated -> login
await page.goto(BASE + '/statistics')
await page.getByRole('heading', { name: 'Вхід' }).waitFor()
out('ok - protected route redirects to login')

// register
await page.getByRole('link', { name: 'Зареєструватися' }).click()
await page.getByLabel("Ім'я").fill('Віталій Коваль')
await page.getByLabel('Email').fill(email)
await page.getByLabel(/^Пароль/).fill(pass)
await page.getByLabel('Повторіть пароль').fill(pass)
await page.getByRole('button', { name: 'Створити акаунт' }).click()
await page.getByRole('heading', { name: 'Вітаю, Віталій' }).waitFor()
out('ok - registration signs in and shows dashboard')

// settings: rate 30, tax 12
await page.goto(BASE + '/settings')
await page.getByLabel('Ставка за годину').fill('30')
await page.locator('form').filter({ has: page.getByLabel('Ставка за годину') }).getByRole('button', { name: 'Зберегти', exact: true }).click()
await page.getByText('Налаштування збережено').waitFor()
await page.getByLabel('Ручна оцінка утримань').fill('12')
await page.locator('form').filter({ has: page.getByLabel('Ручна оцінка утримань') }).getByRole('button', { name: 'Зберегти', exact: true }).click()
await page.getByText('Податкові налаштування збережено').waitFor()
out('ok - settings saved (rate 30, manual estimate 12%)')

// add entries via quick add (creating objects inline)
const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` })
await page.goto(BASE + '/')
// the date field is a calendar: open it, move to the month, click the day
async function pickDay(dlg, iso) {
  const label = `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`
  await dlg.getByLabel('Дата').click()
  const cal = dlg.getByRole('dialog', { name: 'Календар' })
  for (let i = 0; i < 36; i++) {
    const day = cal.getByRole('button', { name: new RegExp('^' + label.replace(/\./g, '\\.')) })
    if (await day.count()) return day.click()
    const cur = await dlg.getByLabel('Дата').innerText()
    const [d, m, y] = cur.trim().split('.')
    await cal.getByRole('button', { name: `${y}-${m}-${d}` > iso || i > 18 ? 'Попередній місяць' : 'Наступний місяць' }).click()
  }
  throw new Error('day not found ' + iso)
}
async function addEntry(date, objName, hours, newObj = false) {
  await page.getByRole('button', { name: 'Додати години' }).first().click()
  const dlg = page.getByRole('dialog').first()
  await pickDay(dlg, date)
  if (newObj) {
    await dlg.getByRole('button', { name: "Новий об'єкт" }).click()
    await dlg.getByPlaceholder("Назва об'єкта").fill(objName)
    await dlg.getByRole('button', { name: 'Створити' }).click()
    await page.getByText(`Об'єкт «${objName}» створено`).waitFor()
  } else {
    await dlg.getByLabel(/^Об'єкт/).selectOption({ label: objName })
  }
  await dlg.getByLabel(/^Години/).fill(hours)
  await dlg.getByRole('button', { name: 'Зберегти', exact: true }).click()
  try { await dlg.waitFor({ state: 'detached', timeout: 8000 }) } catch (e) { await page.screenshot({ path: 'tests/e2e/shots/debug.png' }); throw e }
}
// three days of the current period (one entry per day)
const shift = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const dom = Number(today.slice(8, 10))
const [day2, day3] = dom === 10 || dom === 11 ? [shift(today, 1), shift(today, 2)] : [shift(today, -1), shift(today, -2)]
await addEntry(today, 'ЖК Сонячний', '8', true)
await addEntry(day2, 'Склад Mokotów', '4', true)
await addEntry(day3, 'ЖК Сонячний', '7.5')
out('ok - three entries added (two objects, decimal hours)')
{
  await page.getByRole('button', { name: 'Додати години' }).first().click()
  const dlg = page.getByRole('dialog').first()
  // the same day on the same object: blocked, with a way to edit that entry
  await dlg.getByLabel(/^Об'єкт/).selectOption({ label: 'ЖК Сонячний' })
  await dlg.getByText(/вже записано 8 год/).waitFor()
  const disabled = await dlg.getByRole('button', { name: 'Зберегти', exact: true }).isDisabled()
  out(`${disabled ? 'ok' : 'FAIL'} - a second entry on the same day and object is blocked (existing entry shown)`)
  // another object on the same day is allowed
  await dlg.getByLabel(/^Об'єкт/).selectOption({ label: 'Склад Mokotów' })
  await dlg.getByText(/Цього дня вже: 8 год/).waitFor()
  const enabled = await dlg.getByRole('button', { name: 'Зберегти', exact: true }).isEnabled()
  out(`${enabled ? 'ok' : 'FAIL'} - another object on the same day is allowed`)
  // the calendar marks the recorded days; picking one with the same object opens it for editing
  await dlg.getByLabel('Дата').click()
  const markedDays = await dlg.locator('[data-marked]').count()
  await dlg.getByRole('dialog', { name: 'Календар' }).getByRole('button', { name: /записано: 4 год/ }).click()
  const hrs = await dlg.getByLabel(/^Години/).inputValue()
  const title = await dlg.getByRole('heading').first().innerText()
  out(`${markedDays >= 2 && hrs === '4' && /Редагувати/.test(title) ? 'ok' : 'FAIL'} - calendar marks days with hours (${markedDays}); picking one edits it (${hrs} h, «${title}»)`)
  await dlg.getByRole('button', { name: 'Скасувати' }).click()
}
await page.getByText('19,5 год').first().waitFor()
const gross = await page.getByText('585,00 zł').count()
const net = await page.getByText('514,80 zł').count()
out(`${gross && net ? 'ok' : 'FAIL'} - dashboard shows 19.5h, gross 585,00 zł, net 514,80 zł`)

// persistence: reload
await page.reload()
await page.getByText('19,5 год').first().waitFor()
out('ok - data survives reload')

// work time page shows daily total
await page.goto(BASE + '/time')
await page.getByText('Разом за день').first().waitFor()
{
  const m = await page.getByLabel('Період', { exact: true }).inputValue()
  out(`${m === '' && (await page.getByText('19,5 год').count()) ? 'ok' : 'FAIL'} - Work Time shows all periods by default (19.5h in total)`)
}

// payments: advance then mark paid
await page.goto(BASE + '/payments')
await page.locator('main button[aria-expanded]').first().click()
await page.getByRole('button', { name: 'Аванс' }).click()
let dlg = page.getByRole('dialog')
await dlg.getByLabel('Сума').fill('200')
await dlg.getByRole('button', { name: 'Зберегти' }).click()
await page.getByText('Виплату збережено').waitFor()
await page.getByText('Частково виплачено').filter({ visible: true }).first().waitFor()
out('ok - advance recorded -> partially paid')
await page.getByRole('button', { name: /Позначити виплаченим/ }).click()
dlg = page.getByRole('dialog')
await dlg.getByRole('button', { name: 'Зберегти' }).click()
await page.getByText('Виплачено', { exact: true }).filter({ visible: true }).first().waitFor()
out('ok - mark as paid -> paid')

// logout / login
await page.goto(BASE + '/settings')
await page.getByRole('button', { name: 'Вийти з акаунта' }).click()
await page.getByRole('heading', { name: 'Вхід' }).waitFor()
await page.getByLabel('Email').fill(email)
await page.getByLabel(/^Пароль/).fill(pass)
await page.getByRole('button', { name: 'Увійти' }).click()
await page.getByRole('heading', { name: 'Налаштування' }).waitFor()
await page.goto(BASE + '/')
await page.getByText('19,5 год').first().waitFor()
out('ok - data present after logout and login')

// ---- countries, currencies, tax engine
await page.goto(BASE + '/settings')
const taxForm = page.locator('form').filter({ has: page.getByRole('combobox', { name: 'Країна роботи' }) })
async function pickCountry(label, query) {
  await taxForm.getByRole('combobox', { name: label }).click()
  await page.getByRole('textbox', { name: `${label}: пошук` }).fill(query)
  await page.keyboard.press('Enter')
}
await pickCountry('Країна роботи', 'Укра')
const curText = await taxForm.getByRole('combobox', { name: 'Валюта розрахунку' }).innerText()
out(`${curText.includes('UAH') ? 'ok' : 'FAIL'} - work country Ukraine selects UAH automatically (${curText.replace(/\s+/g, ' ')})`)
const uaContracts = await taxForm.getByLabel('Тип договору').locator('option').allInnerTexts()
out(`${uaContracts.some((t) => t.includes('ФОП')) && uaContracts.some((t) => t.includes('Трудовий')) ? 'ok' : 'FAIL'} - contract types follow the country (${uaContracts.length} options for UA)`)
const residenceText = await taxForm.getByRole('combobox', { name: 'Податкове резидентство' }).innerText()
out(`${residenceText.includes('Україна') ? 'ok' : 'FAIL'} - tax residence follows the work country when it was the same`)
await taxForm.getByLabel('Тип договору').selectOption('employment')
await pickCountry('Податкове резидентство', 'Pol')
await page.getByText('Перевірених правил для податкового нерезидента').waitFor()
out('ok - different tax residence -> not supported, no invented result')
await pickCountry('Податкове резидентство', 'Укра')
// manual currency choice survives a country change
await taxForm.getByRole('combobox', { name: 'Валюта розрахунку' }).click()
await page.getByRole('textbox', { name: 'Валюта розрахунку: пошук' }).fill('EUR')
await page.keyboard.press('Enter')
await pickCountry('Країна роботи', 'Польща')
const cur2 = await taxForm.getByRole('combobox', { name: 'Валюта розрахунку' }).innerText()
out(`${cur2.includes('EUR') ? 'ok' : 'FAIL'} - manually chosen currency is kept when the country changes`)
await taxForm.getByRole('button', { name: /Повернути валюту країни/ }).click()
const cur3 = await taxForm.getByRole('combobox', { name: 'Валюта розрахунку' }).innerText()
out(`${cur3.includes('PLN') ? 'ok' : 'FAIL'} - reset to the country currency (PLN)`)
await taxForm.getByLabel('Тип договору').selectOption('employment')
await taxForm.getByLabel('Подано PIT-2').check()
await page.getByText('PL-UOP-2026.1').first().waitFor()
out('ok - Poland / umowa o pracę: fully supported, rule PL-UOP-2026.1')
await taxForm.getByRole('button', { name: 'Зберегти', exact: true }).click()
await page.getByText('Податкові налаштування збережено').waitFor()
await page.reload()
const after = await page.locator('form').filter({ has: page.getByRole('combobox', { name: 'Країна роботи' }) }).getByRole('combobox', { name: 'Країна роботи' }).innerText()
out(`${after.includes('Польща') ? 'ok' : 'FAIL'} - tax settings persist after reload`)

// Poland: sick leave with an amount per day, added to the period payout
await page.goto(BASE + '/time')
await page.getByRole('button', { name: 'Лікарняний' }).click()
{
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('З дати').fill('2026-12-01')
  await dlg.getByLabel('По дату (включно)').fill('2026-12-03')
  await dlg.getByLabel('Сума за один день').fill('200')
  await dlg.getByText(/3 дні/).first().waitFor()
  await dlg.getByRole('button', { name: 'Записати' }).click()
  await page.getByText('Лікарняний записано: 3 дні').waitFor()
  await page.getByText(/3 дні × 200,00/).first().waitFor()
  out('ok - sick leave: 3 days × 200 zł recorded and listed')
  await page.goto(BASE + '/salary')
  await page.getByRole('heading', { name: 'Підсумок періоду' }).waitFor()
  const sickRow = await page.getByText(/Лікарняні \(3 дні\)/).first().waitFor({ timeout: 5000 }).then(() => 1, () => 0)
  out(`${sickRow ? 'ok' : 'FAIL'} - sick leave shows in the period summary`)
  await page.goto(BASE + '/time')
  await page.getByRole('button', { name: 'Видалити лікарняний' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Видалити' }).click()
  await page.getByText('Лікарняний видалено').waitFor()
  out('ok - sick leave deleted')
  // a change made on another device (second tab) -> popup "Є нові дані" within a few seconds
  await page.waitForTimeout(2500)
  const other = await ctx.newPage()
  await other.goto(BASE + '/time')
  await other.getByRole('button', { name: 'Лікарняний' }).click()
  await other.getByRole('dialog').getByLabel('З дати').fill('2026-12-02')
  await other.getByRole('dialog').getByLabel('По дату (включно)').fill('2026-12-02')
  await other.getByRole('dialog').getByLabel('Сума за один день').fill('111')
  await other.getByRole('dialog').getByRole('button', { name: 'Записати' }).click()
  await other.getByText('Лікарняний записано').waitFor()
  const t0 = Date.now()
  await page.getByText('Є нові дані').waitFor({ timeout: 8000 })
  out(`ok - another device's change shows the refresh popup (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
  const ownPopup = await other.getByText('Є нові дані').isVisible()
  out(`${ownPopup ? 'FAIL' : 'ok'} - no popup on the device that made the change`)
  await page.getByRole('button', { name: 'Оновити', exact: true }).click()
  await page.getByText('Дані оновлено').waitFor()
  await page.getByText(/1 день × 111,00/).first().waitFor()
  out('ok - popup refresh loads the new data')
  await other.close()
  await page.getByRole('button', { name: 'Видалити лікарняний' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Видалити' }).click()
  await page.getByText('Лікарняний видалено').waitFor()
}

await page.goto(BASE + '/')
await page.getByText('Податки і внески').first().waitFor()
await page.getByText('Повністю підтримується').first().waitFor()
await page.getByRole('button', { name: 'Детальна розбивка' }).first().click()
await page.getByText('Emerytalne 9,76%').first().waitFor()
await page.getByText('Внески роботодавця (не зменшують нетто)').first().waitFor()
out('ok - dashboard shows gross / tax & contributions / net with an expandable breakdown')

await page.goto(BASE + '/salary')
const calc = page.locator('div.shadow-card').filter({ has: page.getByRole('heading', { name: 'Податковий калькулятор' }) })
await calc.getByLabel('Період').selectOption('monthly')
await calc.getByLabel('Сума брутто').fill('4806')
await calc.getByText('3 605,85 zł').first().waitFor()
out('ok - calculator: 4 806 zł gross -> 3 605,85 zł net (PL 2026, PIT-2)')
await calc.getByRole('radio', { name: 'Нетто → брутто' }).click()
await calc.getByLabel('Бажане нетто').fill('3605.85')
const grossBack = await calc.getByText(/4[\s\u00a0\u202f]80[56],\d\d[\s\u00a0\u202f]zł/).count()
out(`${grossBack ? 'ok' : 'FAIL'} - net -> gross finds ~4 806 zł`)

await page.goto(BASE + '/payments')
await page.locator('main button[aria-expanded]').first().click()
await page.getByText('Збережені розрахунки').first().waitFor()
const histCount = await page.getByText(/PL-UOP-2026\.1 · PL\/employment/).count()
out(`${histCount ? 'ok' : 'FAIL'} - payment history shows saved calculations with the rule version`)

// Sweden: table number, full support, official table result
await page.goto(BASE + '/settings')
{
  const tf = page.locator('form').filter({ has: page.getByRole('combobox', { name: 'Країна роботи' }) })
  await tf.getByRole('combobox', { name: 'Країна роботи' }).click()
  await page.getByRole('textbox', { name: 'Країна роботи: пошук' }).fill('Швец')
  await page.keyboard.press('Enter')
  const seCur = await tf.getByRole('combobox', { name: 'Валюта розрахунку' }).innerText()
  out(`${seCur.includes('SEK') ? 'ok' : 'FAIL'} - Sweden selects SEK`)
  await tf.getByLabel('Тип договору').selectOption('employment')
  await tf.getByLabel('Податкова таблиця (skattetabell)').selectOption('32')
  await page.getByText('SE-EMP-2026.2').first().waitFor()
  out('ok - Sweden / anställning: fully supported, rule SE-EMP-2026.2')
  await tf.getByRole('button', { name: 'Зберегти', exact: true }).click()
  await page.getByText('Податкові налаштування збережено').waitFor()
  await page.goto(BASE + '/salary')
  await page.getByRole('heading', { name: 'Історія розрахунків' }).waitFor()
  await page.waitForTimeout(1500)
  {
    const rows = page.locator('table').last().locator('tbody tr')
    const texts = await rows.allInnerTexts()
    const moved = texts.length >= 1 && texts.every((t) => !t.includes('zł')) && texts.every((t) => t.includes('kr'))
    out(`${moved ? 'ok' : 'FAIL'} - country/currency change moves every period, closed ones too, to Sweden/SEK (${texts.length} periods)`)
  }
  const c = page.locator('div.shadow-card').filter({ has: page.getByRole('heading', { name: 'Податковий калькулятор' }) })
  await c.getByRole('radio', { name: 'Брутто → нетто' }).click()
  await c.getByLabel('Період').selectOption('monthly')
  await c.getByLabel('Сума брутто').fill('30000')
  await c.getByText(/24[\s  ]297/).first().waitFor()
  out('ok - calculator: 30 000 kr, table 32 -> 24 297 kr net (Skatteverket table: 5 703 kr)')
}

// black hours, period summary, Swedish holiday pay, period report
await page.goto(BASE + '/salary')
await page.getByLabel('Додаткові години за період').first().fill('5')
{
  const sum = page.locator('div.shadow-card').filter({ has: page.getByRole('heading', { name: 'Підсумок періоду' }) })
  const txt = await sum.innerText()
  const ok = /Перегляд: як буде з 5 год/.test(txt) && /Офіційні години \(без додаткових\)\s*14,5 год/.test(txt)
  out(`${ok ? 'ok' : 'FAIL'} - typing black hours previews the amounts before saving (19,5 h worked - 5 = 14,5 official)`)
}
await page.getByRole('button', { name: 'Зберегти години' }).first().click()
await page.getByText('Додаткові години збережено').waitFor()
{
  const sum = page.locator('div.shadow-card').filter({ has: page.getByRole('heading', { name: 'Підсумок періоду' }) })
  await page.waitForTimeout(500)
  const txt = await sum.innerText()
  out(`${!/Перегляд:/.test(txt) && /Офіційні години \(без додаткових\)\s*14,5 год/.test(txt) ? 'ok' : 'FAIL'} - saved: black hours taken out of the official hours`)
}
await page.getByText('Додаткові: податок 30%').first().waitFor()
await page.getByText('Додаткові: відпускні 13% (від суми після податку)').first().waitFor()
await page.getByText('Фактично отримано за період').first().waitFor()
out('ok - black hours saved; Sweden: 30 % tax, then 13 % holiday pay on the rest')
{
  const card = page.locator('div.shadow-card').filter({ has: page.getByRole('heading', { name: 'Підсумок періоду' }) })
  const opts = await card.getByLabel('Період').locator('option').allInnerTexts()
  out(`${opts.length >= 1 && opts.some((o) => o.includes('поточний')) ? 'ok' : 'FAIL'} - summary has a period picker (${opts.length} periods)`)
}
{
  const report = page.getByLabel('Текст звіту')
  const txt = await report.inputValue()
  const lines = txt.split('\n')
  const good = /^\d\d\.\d\d\.\d\d–\d\d\.\d\d\.\d\d$/.test(lines[0]) && lines.slice(1, -1).every((l) => l.startsWith('Tim ')) && lines.length >= 4 && lines.at(-1) === 'Total — 19,5' && !/чорн/i.test(txt)
  out(`${good ? 'ok' : 'FAIL'} - period report: one line per location and Total (${lines.length - 2} lines, ${lines.at(-1)})`)
  await report.fill(txt + '\nдодатковий рядок')
  await page.getByRole('button', { name: 'Зберегти зміни' }).click()
  await page.getByText('Звіт збережено').waitFor()
  await page.reload()
  const kept = await page.getByLabel('Текст звіту').inputValue()
  out(`${kept.includes('додатковий рядок') ? 'ok' : 'FAIL'} - edited report is saved and kept after reload`)
  await page.getByRole('button', { name: 'Повернути автоматичний' }).click()
  await page.getByText('Повернуто автоматичний звіт').waitFor()
  await page.getByText('Фонд відпускних 13%', { exact: true }).first().waitFor()
  out('ok - accumulated holiday pay card shown for Sweden')
}

// delete a period: blocked while it has payments (this test user recorded an advance and "paid")
await page.goto(BASE + '/salary')
{
  const btn = page.getByRole('button', { name: 'Видалити період' }).first()
  await btn.waitFor()
  out(`${(await btn.isDisabled()) ? 'ok' : 'FAIL'} - a period with payments cannot be deleted from the UI`)
}

// mobile: country selector
await page.setViewportSize({ width: 390, height: 844 })
await page.goto(BASE + '/settings')
await page.getByRole('combobox', { name: 'Країна роботи' }).click()
await page.getByRole('textbox', { name: 'Країна роботи: пошук' }).fill('')
await page.waitForTimeout(200)
{
  const names = (await page.getByRole('listbox', { name: 'Країна роботи' }).getByRole('option').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '))
  const only4 = names.length === 4 && ['Швеція', 'Польща', 'Україна', 'Велика Британія'].every((n) => names.some((x) => x.includes(n)))
  out(`${only4 ? 'ok' : 'FAIL'} - only the countries with tax calculation are offered (${names.length})`)
}
await page.screenshot({ path: 'tests/e2e/shots/mobile-390-country-search.png' })
const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
out(`${ov > 0 ? 'FAIL' : 'ok'} - country search fits a 390 px screen`)
await page.keyboard.press('Escape')
await page.setViewportSize({ width: 1440, height: 900 })

// period rule changed: every period follows it, payments stay
async function payRows() {
  await page.goto(BASE + '/payments')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(400)
  const heads = page.locator('button').filter({ hasText: /^.*Виплата \d/ })
  const n = await heads.count()
  for (let i = 0; i < n; i++) await heads.nth(i).click()
  await page.waitForTimeout(200)
  return page.getByRole('button', { name: 'Редагувати виплату' }).count()
}
async function setStartDay(day) {
  await page.goto(BASE + '/settings')
  await page.getByLabel('Початок періоду (день місяця)').selectOption(String(day))
  await page.locator('form').filter({ has: page.getByLabel('Початок періоду (день місяця)') }).getByRole('button', { name: 'Зберегти', exact: true }).click()
  await page.getByText('Налаштування збережено').waitFor()
  await page.waitForTimeout(800)
  await page.goto(BASE + '/')
  await page.waitForLoadState('networkidle')
  return page.getByLabel('Період на панелі').evaluate((el) => el.selectedOptions[0].text)
}
{
  const before = await payRows()
  const t = new Date(FIXED_NOW)
  const ym = (y, m) => `${String(m).padStart(2, '0')}.${y}`
  const first = await setStartDay(1)
  const expFirst = `01.${ym(t.getFullYear(), t.getMonth() + 1)}`
  out(`${first.includes(expFirst) ? 'ok' : 'FAIL'} - start day 1: current period starts ${expFirst} (${first})`)
  const mid = await payRows()
  const back = await setStartDay(10)
  const p0 = t.getDate() >= 10 ? [t.getFullYear(), t.getMonth() + 1] : t.getMonth() === 0 ? [t.getFullYear() - 1, 12] : [t.getFullYear(), t.getMonth()]
  const expBack = `10.${ym(p0[0], p0[1])}`
  out(`${back.includes(expBack) ? 'ok' : 'FAIL'} - start day back to 10: current period starts ${expBack}`)
  const after = await payRows()
  out(`${before === mid && mid === after && before > 0 ? 'ok' : 'FAIL'} - payments survive both rebuilds (${before}/${mid}/${after})`)
}

// black hours from the dashboard (pop-up)
{
  await page.goto(BASE + '/')
  await page.getByRole('button', { name: /Додаткові години: 5 год|Вписати додаткові години/ }).click()
  const dlg = page.getByRole('dialog').first()
  await dlg.getByLabel('Додаткові години за період').fill('6')
  const preview = await dlg.getByText(/Перегляд: як буде з 6 год/).count()
  await dlg.getByRole('button', { name: 'Зберегти години' }).click()
  await page.getByText('Додаткові години збережено').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Додаткові години: 6 год' }).waitFor()
  out(`${preview ? 'ok' : 'FAIL'} - black hours can be entered from the dashboard pop-up, with the live preview`)
  const three = (await page.getByText('Зарплата на руки', { exact: true }).count()) && (await page.getByText('Додаткові години до виплати').count()) && (await page.getByText('Фонд відпускних', { exact: true }).count())
  out(`${three ? 'ok' : 'FAIL'} - Sweden: take-home salary, black hours payment and holiday fund shown separately on the dashboard`)
  await page.goto(BASE + '/salary')
  await page.getByText('Фонд відпускних 13%', { exact: true }).first().waitFor()
  await page.waitForTimeout(300)
  const hist = await page.locator('li p', { hasText: /^\+/ }).count()
  out(`${hist >= 1 ? 'ok' : 'FAIL'} - holiday fund history lists the contributions (${hist})`)
  await page.getByRole('button', { name: 'Взяти з фонду' }).first().click()
  const wd = page.getByRole('dialog').first()
  await wd.getByLabel('Сума').fill('10')
  await wd.getByLabel('Коментар').fill('тест')
  const taxShown = await wd.getByText('На руки', { exact: true }).count()
  await wd.screenshot({ path: 'tests/e2e/shots/fund-withdraw.png' })
  out(`${taxShown ? 'ok' : 'FAIL'} - taking money from the fund shows the tax and the amount in hand`)
  await wd.getByRole('button', { name: 'Зберегти' }).click()
  await page.getByText(/Взято з фонду: 10,00/).waitFor()
  const outRow = await page.locator('li p', { hasText: /^−10,00/ }).count()
  out(`${outRow ? 'ok' : 'FAIL'} - money taken from the holiday fund is recorded and lowers the balance`)
  await page.getByText('Фонд відпускних 13%', { exact: true }).first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]').screenshot({ path: 'tests/e2e/shots/holiday-fund.png' }).catch(() => {})
}

// hours from a screenshot / pasted notes
{
  await page.goto(BASE + '/')
  await page.getByRole('button', { name: 'Зі скріншота' }).first().click()
  const dlg = page.getByRole('dialog').first()
  await dlg.getByLabel('Текст').fill(['12:07 header noise', `${today.slice(8, 10)}.${today.slice(5, 7)}.${today.slice(2, 4)}. 9 Tim ЖК Сонячний`, '01.10.26. 11 Tim 7430 Lagmanen 230', '02.10.26. 10 tim 7430 Lagmanen', '05.10.26. 8'].join('\n'))
  const rows = await dlg.locator('tbody tr').count()
  // a line without an object goes to the object used last, until another is picked
  const blocked = (await dlg.getByLabel(/Рядки без об'єкта/).inputValue()) !== '' && !(await dlg.getByRole('button', { name: 'Імпортувати' }).isDisabled())
  const offersExisting = (await dlg.getByLabel('Що зробити з «7430 Lagmanen»').locator('option').allInnerTexts()).some((t) => t.startsWith('Додати до:'))
  await dlg.getByLabel(/Рядки без об'єкта/).selectOption({ label: '7430 Lagmanen (новий)' })
  const newObj = await dlg.getByLabel("Назва нового об'єкта 7430 Lagmanen").inputValue()
  await dlg.getByRole('button', { name: 'Імпортувати' }).click()
  await page.getByText(/Імпортовано: додано 3, нових об'єктів 1/).waitFor()
  out(`${rows === 4 && blocked && offersExisting && newObj === '7430 Lagmanen' ? 'ok' : 'FAIL'} - import: 4 dated lines read, a line without an object goes to the last object (changeable), an unknown name can be added to an existing object, merges «7430 Lagmanen 230», skips the day already recorded`)
  await page.goto(BASE + '/time')
  await page.waitForLoadState('networkidle')
  const all = await page.getByText('7430 Lagmanen').count()
  out(`${all >= 3 ? 'ok' : 'FAIL'} - imported days appear in Work Time (${all})`)
}

// objects: search, created-date filter, delete with hours moved
{
  await page.goto(BASE + '/objects')
  await page.getByLabel('Пошук').fill('lagman')
  await page.waitForTimeout(200)
  const shown = await page.locator('h3').allInnerTexts()
  await page.getByLabel('Створено до').fill('2000-01-01')
  await page.waitForTimeout(200)
  const none = await page.getByText('Нічого не знайдено').count()
  await page.getByRole('button', { name: 'Скинути' }).click()
  out(`${shown.length === 1 && shown[0] === '7430 Lagmanen' && none ? 'ok' : 'FAIL'} - objects: search by name and created-date filter (${shown.join(', ')})`)
  const before = await page.getByText('Склад Mokotów').count()
  await page.getByRole('button', { name: 'Видалити Склад Mokotów' }).click()
  const dlg = page.getByRole('dialog').first()
  await dlg.getByLabel('Перенести на', { exact: true }).selectOption({ label: 'ЖК Сонячний' })
  await dlg.getByRole('button', { name: 'Перенести і видалити' }).click()
  await page.getByText(/перенесено на «ЖК Сонячний»/).waitFor()
  const after = await page.getByRole('heading', { name: 'Склад Mokotów' }).count()
  await page.goto(BASE + '/time')
  await page.waitForLoadState('networkidle')
  const moved = await page.getByText('Склад Mokotów').count()
  out(`${before && !after && !moved ? 'ok' : 'FAIL'} - object deleted, its hours moved to another object`)
}

// responsive sweep
const pages = ['/', '/time', '/objects', '/salary', '/statistics', '/payments', '/settings']
for (const theme of ['dark', 'light']) {
  await page.evaluate((t) => localStorage.setItem('wt-theme', t), theme)
  for (const w of [375, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 })
    for (const p of pages) {
      await page.goto(BASE + p)
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(250)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      if (overflow > 0) out(`FAIL - horizontal overflow ${overflow}px at ${w}px on ${p} (${theme})`)
      if (theme === 'dark' || p === '/') await page.screenshot({ path: `tests/e2e/shots/${theme}-${w}${p === '/' ? '-dashboard' : p.replace('/', '-')}.png`, fullPage: true })
    }
  }
}
out('done - responsive sweep')
out(errors.length ? `console errors:\n${[...new Set(errors)].join('\n')}` : 'ok - no console errors')
await browser.close()

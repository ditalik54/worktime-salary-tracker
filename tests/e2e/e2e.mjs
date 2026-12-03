// Browser end-to-end run against a running build connected to a LOCAL Supabase stack.
// Usage: see README → "Tests". Requires `npm i -D playwright` (not installed by default).
import { mkdirSync } from "node:fs"
import { chromium } from 'playwright'
mkdirSync("tests/e2e/shots", { recursive: true })
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:4173'
const out = (m) => console.log(m)
const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'uk-UA', timezoneId: 'Europe/Warsaw' })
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
await page.getByLabel('Податок').fill('12')
await page.getByRole('button', { name: 'Зберегти', exact: true }).click()
await page.getByText('Налаштування збережено').waitFor()
out('ok - settings saved')

// add entries via quick add (creating objects inline)
const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` })
await page.goto(BASE + '/')
async function addEntry(date, objName, hours, newObj = false) {
  await page.getByRole('button', { name: 'Додати години' }).first().click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Дата').fill(date)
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
await addEntry(today, 'ЖК Сонячний', '8', true)
await addEntry(today, 'Склад Mokotów', '4', true)
await addEntry(today, 'ЖК Сонячний', '7.5')
out('ok - three entries added (two objects same day, decimal hours)')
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
out(`${(await page.getByText('19,5 год').count()) ? 'ok' : 'FAIL'} - daily total 19.5h on Work Time page`)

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

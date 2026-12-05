import { chromium } from 'playwright'
import fs from 'node:fs'
const B = process.env.B || 'http://localhost:4180'
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true }); const page = await ctx.newPage()
const errs = []; page.on('pageerror', e => errs.push('PAGEERR ' + e.message)); page.on('console', m => { if (m.type()==='error') errs.push(m.text()) })
if (process.env.REG) {
  const email = `bk-${Date.now()}@example.com`, pass = 'very-secure-pass-1'
  await page.goto(B + '/register')
  await page.getByLabel("Ім'я").fill('X'); await page.getByLabel('Email').fill(email)
  await page.getByLabel(/^Пароль/).fill(pass); await page.getByLabel('Повторіть пароль').fill(pass)
  await page.getByRole('button', { name: 'Створити акаунт' }).click()
  await page.getByRole('heading', { name: /Вітаю/ }).waitFor()
}
await page.goto(B + '/settings')
await page.getByRole('heading', { name: 'Резервна копія' }).waitFor({ timeout: 60000 })
await page.locator('input[type=file][accept*="json"]').setInputFiles(process.env.SRC || '/tmp/backup-src.json')
await page.getByRole('button', { name: 'Відновити', exact: true }).click()
await page.getByText(/Дані відновлено з копії|Не вдалося|Немає/).first().waitFor({ timeout: 30000 }).catch(async () => { await page.screenshot({ path: '/tmp/shots/restore-fail.png' }); console.log('errs', errs.join(' | ')) })
const msg = await page.getByText(/Дані відновлено з копії|Не вдалося|Немає/).first().innerText()
console.log('restore:', msg)
if (!msg.includes('відновлено')) { await b.close(); process.exit(1) }
await page.waitForTimeout(1500)
const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Зберегти копію' }).click()])
await dl.saveAs(process.env.OUT || '/tmp/backup-off.json')
await page.goto(B + '/salary'); await page.waitForTimeout(1500)
await page.screenshot({ path: '/tmp/shots/off-salary.png', fullPage: true })
console.log('errors:', errs.slice(0,5).join(' | ') || 'none')
await b.close()

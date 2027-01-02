// Profile › Name with the app and a real browser, at 1440 and 390 wide: a person types their name and saves with Enter
// or the button, hears that it was saved, that a first name is missing, or that it was not saved; and a name a class
// list or a company's directory keeps is shown with where it comes from, and no field. Those two, and a save that fails,
// are answered in the page (nothing on the server is changed for them). Disposable accounts; a local app or TEST only.
//   SLATEBOX_ORIGIN=http://127.0.0.1:4751 npx playwright test -c scripts/playwright.config.mjs profile-name.spec.mjs
// SLATEBOX_SHOTS=<folder> keeps pictures. Heavy (a browser): through scripts/heavy-lock.sh where agents share.
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(180000)
deleteDisposableAccounts(test)

async function signUp(page) {
  await page.goto(ORIGIN + '/login?probe=1')
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await page.evaluate((c) => new Promise((resolve, reject) => window.Accounts.createUser(c, (e) => (e ? reject(e) : resolve()))),
    { email: `name-${randomBytes(6).toString('hex')}@probe.invalid`, password: randomBytes(18).toString('hex'), profile: { firstName: 'Ana', lastName: 'Lima' } })
  await page.waitForFunction(() => Boolean(window.Meteor.user()?.profile?.firstName))
}
const stored = (page) => page.evaluate(() => [window.Meteor.user().profile.firstName, window.Meteor.user().profile.lastName])
/** The next calls of one method are answered here instead of by the server. */
const answer = (page, name, reply) => page.evaluate(([method, said]) => {
  const { connection } = window.Meteor
  const own = connection.applyAsync
  connection.applyAsync = function applyAsync(called, ...rest) {
    if (called !== method) return own.call(this, called, ...rest)
    return said.error ? Promise.reject(Object.assign(new Error(said.error), said)) : Promise.resolve(said.value)
  }
}, [name, reply])

for (const [width, dark] of [[1440, false], [390, false], [1440, true], [390, true]]) {
  test(`Profile › Name at ${width}${dark ? ', dark' : ''}`, async ({ page }) => {
    const shot = (name) => SHOTS && page.screenshot({ path: `${SHOTS}/name-${width}${dark ? '-dark' : ''}-${name}.png` })
    // the app's own switch (account menu), not the system's setting
    await page.addInitScript((mode) => localStorage.setItem('mui-mode', mode), dark ? 'dark' : 'light')
    await page.setViewportSize({ width, height: width > 600 ? 900 : 844 })
    await signUp(page)
    await page.goto(ORIGIN + '/profile')
    const section = page.locator('[data-your-name]')
    const first = section.getByLabel('First name')
    const last = section.getByLabel('Last name')
    await expect(first).toHaveValue('Ana', { timeout: 60000 })
    await expect(last).toHaveValue('Lima')
    const brightness = await page.evaluate(() => getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g).slice(0, 3).reduce((sum, part) => sum + Number(part), 0) / 3)
    expect(brightness < 128, `the page is ${dark ? 'dark' : 'light'} (${brightness})`).toBe(dark)
    await shot('open')

    // the two fields are one size, side by side on a wide page and one above the other on a phone; nothing runs off it
    const [a, b] = [await first.locator('xpath=ancestor::div[contains(@class,"MuiTextField-root")]').boundingBox(), await last.locator('xpath=ancestor::div[contains(@class,"MuiTextField-root")]').boundingBox()]
    expect(Math.abs(a.width - b.width)).toBeLessThan(1)
    if (width > 600) expect(a.y).toBe(b.y)
    else expect(b.y).toBeGreaterThan(a.y + a.height)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

    // the keyboard alone: first, last, Save, in that order; Enter saves
    await first.focus()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('Dr. Anna')
    await page.keyboard.press('Tab')
    await expect(last).toBeFocused()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type("O'Neil Jr.")
    await page.keyboard.press('Enter')
    await expect(section.getByRole('status')).toHaveText('Saved.')
    expect(await stored(page)).toEqual(['Dr. Anna', "O'Neil Jr."])
    await shot('saved')
    await page.keyboard.press('Tab')
    await expect(section.getByRole('button', { name: 'Save name' })).toBeFocused()

    // typing again takes "Saved." away; no first name is asked for, and nothing is saved
    await first.fill('   ')
    await expect(section.getByRole('status')).toHaveText('')
    await section.getByRole('button', { name: 'Save name' }).click()
    await expect(section.getByText('Type your first name.')).toBeVisible()
    await expect(first).toBeFocused()
    await expect(first).toHaveAttribute('aria-invalid', 'true')
    expect((await stored(page))[0]).toBe('Dr. Anna')
    await shot('missing')

    // a save the server does not take is said, and what was typed stays
    await answer(page, 'users.update', { error: 'down' })
    await first.fill('Maria')
    await section.getByRole('button', { name: 'Save name' }).click()
    await expect(section.getByRole('alert')).toHaveText('Your name was not saved. Try again.')
    await expect(first).toHaveValue('Maria')
    await shot('not-saved')

    await page.reload()
    await expect(first).toHaveValue('Dr. Anna', { timeout: 60000 })

    // kept elsewhere: the page is left and opened again inside the app, with that answer
    for (const [by, words] of [['school', 'ask your teacher'], ['company', "your company's directory"]]) {
      await answer(page, 'users.nameKeptBy', { value: by })
      await page.locator('#scrollable-auto-tab-devices').click()
      await expect(section).toHaveCount(0)
      await page.locator('#scrollable-auto-tab-1').click()
      await expect(section).toHaveAttribute('data-your-name', by)
      await expect(section).toContainText("Dr. Anna O'Neil Jr.")
      await expect(section).toContainText(words)
      await expect(section.getByRole('textbox')).toHaveCount(0)
      await shot(by)
    }
  })
}

// Join by phone, the public promise ("phones answer polls by QR code or a short code, with no app and no sign-up";
// llms.txt and the quick answers), against a deployed build (posture-1213 coverage P2-2):
//   1. a presenter (a throwaway .invalid account; guests may not open rooms) opens a room on a slate of their own and reads its short code;
//   2. a 390 px phone with no cookies and no account opens /j, types the code and joins: no sign-in, no app;
//   3. the presenter opens a poll; the phone answers it and sees "Locked in";
//   4. the presenter's count shows 1 answer (and 1 seat) within 3 seconds of the phone's answer;
//   5. the room ends (the phone is told), and the presenter's account is deleted (spec-cleanup.mjs).
//
//   SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c scripts/playwright.config.mjs rooms-join-phone.spec.mjs
// The server must have Join by phone on (SLATEBOX_ROOMS=1 or settings.rooms.on). SLATEBOX_CHROMIUM names a Chromium.
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(240000)
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
// The presenter's count must show a phone's answer this soon.
const COUNT_MS = 3000
const desktop = { viewport: { width: 1440, height: 900 } }
const phone = {
  viewport: { width: 390, height: 844 },
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3,
}

// A Meteor method on the presenter's page; a refusal fails with its own code and reason (Playwright alone
// reports a thrown Meteor.Error as an unreadable "page.evaluate: r").
async function callOn(page, name, input) {
  const out = await page.evaluate(async ([n, i]) => {
    try { return { ok: true, value: await window.Meteor.callAsync(n, i) } } catch (error) { return { ok: false, error: error?.error ?? null, reason: error?.reason ?? error?.message ?? null } }
  }, [name, input])
  if (!out.ok) throw new Error(`${name} refused: ${out.error} ${out.reason}`)
  return out.value
}

test('a phone joins a room by its code with no account, answers a poll, and the presenter counts it within 3 s', async ({ browser }) => {
  // 1. The presenter: a throwaway account on the reserved .invalid domain (opening a room takes an account; a guest
  //    is refused with registration_required), with a saved slate of their own (a built-in board, made on the server).
  const presenter = await (await browser.newContext(desktop)).newPage()
  await presenter.goto(ORIGIN + '/login')
  await presenter.waitForFunction(() => window.Accounts && window.Meteor.status().connected, null, { timeout: 90000 })
  expect(await presenter.evaluate(() => localStorage.getItem('Meteor.loginToken')), 'a virgin context').toBeNull()
  await presenter.evaluate((credentials) => new Promise((resolve, reject) => window.Accounts.createUser(credentials, (error) => (error ? reject(new Error(error.reason || error.message)) : resolve()))),
    { email: 'rooms-' + randomBytes(8).toString('hex') + '@slatebox.invalid', password: randomBytes(20).toString('hex'), profile: { firstName: 'Room', lastName: 'Probe' } })
  await presenter.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
  expect(await presenter.evaluate(() => window.Meteor.settings.public.rooms?.on), 'Join by phone is on on this server').toBe(true)
  const { shareId } = await callOn(presenter, 'library.fork', { itemId: 'builtin-team-board' })
  expect(shareId).toMatch(/^[A-Za-z0-9]+$/)

  const opened = await callOn(presenter, 'rooms.open', { shareId, caption: 'Probe room' })
  const { roomId } = opened.room
  expect(opened.code, 'the short code people type').toMatch(/^[A-Z0-9]{3}-?[A-Z0-9]{3,4}$/)
  expect(opened.link).toContain('/j/')
  let ended = false
  try {
    await callOn(presenter, 'rooms.openActivity', {
      roomId, kind: 'poll', activityId: 'probe-poll', publicPart: { question: 'Which first?', options: ['Tacos', 'Pizza', 'Salad'] },
    })

    // 2. The phone: a fresh context (no cookies, no stored login), typing the code on the join page.
    const phoneContext = await browser.newContext(phone)
    const handset = await phoneContext.newPage()
    const errors = []
    handset.on('pageerror', (error) => errors.push(error.message))
    await handset.goto(ORIGIN + '/j')
    await handset.getByLabel('Code').fill(opened.code)
    await handset.getByRole('button', { name: 'Join' }).click()
    await expect(handset).toHaveURL(new RegExp(`/j/${opened.code.replace('-', '-?')}$`, 'i'), { timeout: 15000 })
    await expect(handset.getByRole('heading', { name: 'Sign in to join' }), 'no sign-in asked').toHaveCount(0)

    // 3. The poll is on the phone; one answer, sent.
    await expect(handset.getByText('Which first?')).toBeVisible({ timeout: 15000 })
    await handset.getByLabel('Tacos').check()
    await handset.getByRole('button', { name: 'Send answer' }).click()
    const sentAt = Date.now()
    await expect(handset.locator('.locked')).toBeVisible({ timeout: 10000 })

    // 4. The presenter's count: 1 answer for Tacos, 1 seat, within 3 seconds of the answer.
    await expect.poll(async () => {
      const { room, results } = await callOn(presenter, 'rooms.results', { roomId })
      return { seats: room.seatCount, responders: results?.responders, tacos: results?.rows?.find((row) => row.label === 'Tacos')?.count }
    }, { timeout: COUNT_MS, intervals: [100, 200, 250], message: 'the presenter sees the phone\'s answer' }).toEqual({ seats: 1, responders: 1, tacos: 1 })
    expect(Date.now() - sentAt).toBeLessThan(COUNT_MS + 1000)

    // The phone signed up for nothing: no Meteor login on the join page, no account cookie.
    expect(await handset.evaluate(() => window.localStorage.getItem('Meteor.loginToken'))).toBeNull()
    expect((await phoneContext.cookies()).filter((cookie) => /meteor|login/i.test(cookie.name))).toEqual([])
    expect(errors).toEqual([])

    // 5. The room ends; the phone is told.
    await callOn(presenter, 'rooms.end', { roomId })
    ended = true
    await expect(handset.getByRole('heading', { name: /ended/i })).toBeVisible({ timeout: 15000 })
    await phoneContext.close()
  } finally {
    if (!ended) await presenter.evaluate((id) => window.Meteor.callAsync('rooms.end', { roomId: id }).catch(() => null), roomId).catch(() => null)
  }
})

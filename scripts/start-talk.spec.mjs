// The start conversation, end to end on a deployed app (owner, 2026-12-02: "it should feed into a conversation on the
// right hand side … that first note is the opening line to the conversation … this should have read k12.io and built
// something meaningful and specific"). Typed words on /new open an empty slate and Ask Slatebox
// beside it, talking first: no To do / Doing board ever appears from free text.
//   A "explanation for k12 architecture": the agent asks about k12.io with chips; tapping it reads the site (the server's
//     "Read k12.io: N pages" line) and the reply names something from the site's own title; then a plan with a Drawing,
//     Build it, and the drawing previewed and kept: notes, connectors, shapes or icons, a name from the site.
//   B "help me": one open question with chips, nothing on the canvas (until the question's wait runs out,
//     growth tick 61: its countdown shows under the question).
//   C "track our hiring pipeline": a question with chips, then a plan with a Smart component, built into lanes.
//   D a site that does not answer: the failure line, and the talk goes on.
//   E (growth tick 61) nobody answers: after the question's wait the agent goes ahead with what they said, and the plan
//     builds by itself, so the slate changes within the first exchange; typing holds the countdown.
//   F (posture 12-11) a job card ("Run our week", or "Weekly board" where the design studio is on) opens its working
//     board at once, with no agent: a node on the canvas within 3 s of the click, Doing holds 3, Ask Slatebox beside it
//     offering to fit it, and no page load after /new.
//   G (posture 12-11) typed words: their slate opens empty with the talk beside it; whatever the agent does next (a question, a plan
//     built with Build it and kept, or, for a guest it refuses or a model that cannot answer, the job board their words
//     name) lands in place: one navigation entry, and a window.__sbMark set before Build it survives Build it and Keep.
//     Run it locally against a stub model with 5 s of latency to see the first change land while the model is slow.
// Needs start.textTalk on (SLATEBOX_START_TEXT_TALK=1 on the deployment) and a model for start.interview. Guests are
// disposable (removed at the end); ?probe=1 marks the traffic; the user agent stays the browser's own.
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test start-talk.spec.mjs
// SLATEBOX_START_TALK_PROD=1 allows app.slatebox.com for the read-only check (Scenario A only, one fresh guest).
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { boardCard, studioOn } from './start-door.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
const prod = host === 'app.slatebox.com'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host) && !(prod && process.env.SLATEBOX_START_TALK_PROD === '1'), 'Disposable guests: a local app or test (prod only with SLATEBOX_START_TALK_PROD=1).')

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1440, height: 900 },
})
test.describe.configure({ mode: 'serial' })
test.setTimeout(300000)

const panel = page => page.locator('[data-start-talk-panel]')
const statusLines = page => page.locator('[data-start-talk-status]')
const remove = page => page.evaluate(() => window.Meteor.callAsync('users.delete')).catch(() => null)
// The slate as the server holds it (notes, connectors, startTalk), read through the page's own session.
const slateOf = (page, shareId) => page.evaluate(async key => (await window.Meteor.callAsync('slates.open', { shareId: key }))?.slateBase ?? null, shareId)
const shareKey = page => new URL(page.url()).pathname.split('/').pop()

// The page was never loaded again since /new (Build it and Keep draw in place): one navigation entry, the mark still set.
const samePage = async (page, mark) => {
  expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(1)
  expect(await page.evaluate(() => window.__sbMark ?? null)).toBe(mark)
}

async function start(page, words) {
  // a fresh browser context each test: no meteor token, no kept talk (the session-reuse hazard)
  await page.goto(ORIGIN + '/new?again=1&probe=1')
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (/meteor|startTalk/i.test(key)) localStorage.removeItem(key) })
  await page.reload()
  const box = page.locator('[data-first-text]')
  await box.fill(words)
  const opened = Date.now()
  await page.getByRole('button', { name: 'Make it' }).click()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 30000 })
  expect(Date.now() - opened, 'the canvas opens at once, before any agent turn').toBeLessThan(15000)
  await expect(panel(page)).toBeVisible({ timeout: 20000 })
  // Restated (chat that flows, 2026-12-26): their words are the first "you" bubble and nowhere on the slate
  await expect(panel(page).locator('[data-chat-turn="you"]').first()).toContainText(words)
  await expect(page.locator('g[data-node-id]')).toHaveCount(0)
  await expect(page.locator('[data-slate-welcome]')).toHaveCount(0)
  return shareKey(page)
}
const noKanban = async page => {
  const text = await page.locator('#slateCanvas').innerText().catch(() => '')
  expect(text).not.toMatch(/\bTo do\b[\s\S]*\bDoing\b/)
}
const lastAgent = page => panel(page).locator('[data-chat-turn="slatebox"]').last()

test('A: explanation for k12 architecture reads k12.io and builds a specific drawing', async ({ page }) => {
  // a term from the live k12.io title, read now (the reply must use the site, not the model's memory)
  const home = await (await fetch('https://k12.io/', { headers: { 'user-agent': 'slatebox-probe' } }).catch(() => null))?.text?.() ?? ''
  const title = (/<title[^>]*>([^<]*)<\/title>/i.exec(home)?.[1] || '').trim()
  const terms = title.split(/[^A-Za-z0-9]+/).filter(word => word.length >= 4 && !/^(?:home|page|with|your|the)$/i.test(word))
  const shareId = await start(page, 'explanation for k12 architecture')
  try {
    await expect(lastAgent(page)).toContainText(/k12\.io/i, { timeout: 30000 })
    // the server found k12.io before the first turn: its chip is the host and a few words of its own title
    const chip = panel(page).locator('[data-start-talk-chip^="k12.io"]').first()
    await expect(chip).toBeVisible()
    expect(await chip.getAttribute('data-start-talk-chip')).toMatch(/^k12\.io(?: \(.+\))?$/)
    await noKanban(page)
    await chip.click()
    await expect(statusLines(page).filter({ hasText: /^Read k12\.io: \d+ pages? \(/ })).toHaveCount(1, { timeout: 40000 })
    await expect(lastAgent(page)).not.toBeEmpty({ timeout: 30000 })
    // what the agent said after reading (the chips carry the title's words too, so they are left out)
    let reply = (await panel(page).innerText()).toLowerCase()
    for (const label of await panel(page).locator('[data-start-talk-chip]').allInnerTexts()) reply = reply.split(label.toLowerCase()).join(' ')
    if (terms.length) expect(terms.some(term => reply.includes(term.toLowerCase())), `a term of the site's title (${title}) in the talk`).toBe(true)
    // who it is for: a chip, or the plan already
    const engineers = panel(page).locator('[data-start-talk-chip]').filter({ hasText: /engineer/i }).first()
    if (await engineers.isVisible().catch(() => false)) await engineers.click()
    else if (!(await panel(page).locator('[data-start-talk-plan]').isVisible())) await page.getByRole('button', { name: 'Make the plan now' }).click()
    const plan = panel(page).locator('[data-start-talk-plan]')
    await expect(plan).toBeVisible({ timeout: 45000 })
    await expect(plan.locator('[data-board-kind="slate"]')).toHaveText('Drawing')
    if (prod) return // read-only on prod: the talk and the plan, nothing built
    const before = await page.locator('g[data-node-id]').count()
    await plan.locator('[data-start-talk-build]').click()
    // Build it draws in place (no reload); Ask Slatebox draws it as a preview to keep
    await page.getByRole('button', { name: 'Keep changes' }).click({ timeout: 90000 })
    await expect.poll(async () => page.locator('g[data-node-id]').count(), { timeout: 60000 }).toBeGreaterThanOrEqual(before + 5)
    const slate = await slateOf(page, shareId)
    const nodes = (slate?.nodes || []).filter(node => !node?.options?.isComment)
    const lines = nodes.reduce((n, node) => n + (node.relationships?.associations?.length || 0), 0)
    expect(nodes.length).toBeGreaterThanOrEqual(6)
    expect(lines).toBeGreaterThanOrEqual(4)
    expect(nodes.filter(node => node.options?.shapeHint && node.options.shapeHint !== 'rectangle' || node.options?.icon || node.options?.image || node.options?.vectorPath).length).toBeGreaterThanOrEqual(2)
    const labels = nodes.map(node => String(node.options?.text || '')).join('\n').toLowerCase()
    expect(labels).toMatch(/k12/)
    expect(slate.options.startTalk.state).toBe('built')
    // Ask Slatebox is itself again, and the talk goes on in it as one list (Restated (chat that flows, 2026-12-26): no fold over it)
    await expect(panel(page)).toHaveCount(0)
    await expect(page.locator('[data-conversation] [data-chat-turn="you"]').first()).toContainText('explanation for k12 architecture')
  } finally {
    await remove(page)
  }
})

test('B: help me gets one open question with chips and nothing else on the canvas', async ({ page }) => {
  test.skip(prod)
  await start(page, 'help me')
  try {
    await expect(lastAgent(page)).toContainText('?', { timeout: 30000 })
    expect(await panel(page).locator('[data-start-talk-chip]').count()).toBeGreaterThanOrEqual(2)
    await expect(page.locator('g[data-node-id]')).toHaveCount(0)
    // Restated (growth tick 61): the question waits a few seconds, and says so
    await expect(panel(page).locator('[data-start-talk-auto="plan"]')).toContainText(/I’ll make a first draft from what you said in \d+s/)
    await noKanban(page)
  } finally {
    await remove(page)
  }
})

test('C: track our hiring pipeline is talked through into a smart component', async ({ page }) => {
  test.skip(prod)
  await start(page, 'track our hiring pipeline')
  try {
    await expect(lastAgent(page)).toContainText('?', { timeout: 30000 })
    await noKanban(page)
    for (let i = 0; i < 3 && !(await panel(page).locator('[data-start-talk-plan]').isVisible()); i++) {
      const chip = panel(page).locator('[data-start-talk-chip]').first()
      if (await chip.isVisible().catch(() => false)) await chip.click()
      else await page.getByRole('button', { name: 'Make the plan now' }).click()
      await page.waitForFunction(() => !document.querySelector('[data-chat-thinking]'), null, { timeout: 45000 })
    }
    const plan = panel(page).locator('[data-start-talk-plan]')
    await expect(plan.locator('[data-board-kind="component"]').first()).toHaveText('Smart component', { timeout: 45000 })
    await plan.locator('[data-start-talk-build]').click()
    await expect.poll(async () => (await page.locator('#slateCanvas').innerText().catch(() => '')).toLowerCase(), { timeout: 120000 }).toMatch(/interview|offer/)
  } finally {
    await remove(page)
  }
})

test('D: a site that does not answer is said, and the talk goes on', async ({ page }) => {
  test.skip(prod)
  const host = `nonexistent-${randomBytes(4).toString('hex')}.io`
  await start(page, `explain https://${host} for my team`)
  try {
    await expect(statusLines(page).filter({ hasText: `Couldn’t read ${host}` })).toHaveCount(1, { timeout: 40000 })
    await expect(lastAgent(page)).not.toBeEmpty({ timeout: 30000 })
  } finally {
    await remove(page)
  }
})

test('E: nobody answers: the agent goes ahead with what they said and the slate changes; typing holds it', async ({ page }) => {
  test.skip(prod)
  const shareId = await start(page, 'a plan for our team offsite')
  try {
    await expect(lastAgent(page)).not.toBeEmpty({ timeout: 30000 })
    const auto = panel(page).locator('[data-start-talk-auto]')
    // typing holds it: the countdown goes and stays gone past its wait
    await expect(auto).toBeVisible({ timeout: 10000 })
    await page.getByPlaceholder('Answer in your own words').fill('w')
    await expect(auto).toHaveCount(0)
    await page.waitForTimeout(14000)
    await expect(panel(page).locator('[data-start-talk-went]')).toHaveCount(0)
    await expect(panel(page).locator('[data-start-talk-plan]')).toHaveCount(0)
    // cleared: nothing comes back for the held question; reload the talk and leave it alone this time
    await page.reload()
    await expect(panel(page)).toBeVisible({ timeout: 20000 })
    const opened = Date.now()
    await expect(panel(page).locator('[data-start-talk-auto="plan"]')).toBeVisible({ timeout: 20000 })
    await expect(panel(page).locator('[data-start-talk-went]')).toHaveCount(1, { timeout: 30000 })
    // the plan builds at once (one countdown is enough): a drawing comes as a preview to keep, a board lands on the slate
    await expect.poll(async () => (await slateOf(page, shareId))?.options?.startTalk?.state, { timeout: 120000 }).toBe('built')
    const keep = page.getByRole('button', { name: 'Keep changes' })
    if (await keep.isVisible({ timeout: 60000 }).catch(() => false)) await keep.click()
    // the slate holds more than their words: drawn notes, or a board added beside them
    await expect.poll(async () => { const slate = await slateOf(page, shareId); return (slate?.nodes?.length ?? 0) > 1 || Boolean(slate?.creative) }, { timeout: 60000 }).toBe(true)
    console.log(`first change ${Math.round((Date.now() - opened) / 1000)} s after the reload`)
  } finally {
    await remove(page)
  }
})

test('F: a job card opens its working board at once, with the agent beside it, and no page load', async ({ page }) => {
  test.skip(prod)
  await page.goto(ORIGIN + '/new?again=1&probe=1')
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (/meteor|startTalk|slatebox\.start/i.test(key)) localStorage.removeItem(key) })
  await page.reload()
  try {
    // 20 s from the reload to the card, however many looks that takes
    const until = Date.now() + 20000, left = () => Math.max(1, until - Date.now())
    const card = await boardCard(page, 'week', await studioOn(page, left()), left())
    await expect(card).toBeVisible({ timeout: left() })
    const clicked = Date.now()
    await card.click()
    // the board's notes, within 3 s of the click: no talk slate first, no step two, no agent turn
    await expect(page.locator('g[data-node-id]').first()).toBeVisible({ timeout: 3000 })
    console.log(`first node ${Date.now() - clicked} ms after the card`)
    await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 15000 })
    const slate = await slateOf(page, shareKey(page))
    const board = slate?.creative?.model?.workshop
    expect(board?.behaviour?.rules?.some(rule => rule.kind === 'capacity' && rule.where === 'doing' && rule.max === 3)).toBe(true)
    expect(slate.options.firstRun.job).toBe('week')
    expect(slate.options.startTalk ?? null).toBe(null)
    // Ask Slatebox beside it offers to fit it (its changes come as previews to Keep)
    await expect(page.getByText('Want me to fit it to your team? Tell me about it')).toBeVisible({ timeout: 20000 })
    await samePage(page, null)
  } finally {
    await remove(page)
  }
})

test('G: Build it and Keep land in place: one navigation entry, the mark survives', async ({ page }) => {
  test.skip(prod)
  const crashes = []
  page.on('pageerror', (error) => crashes.push(String(error?.message ?? error)))
  const shareId = await start(page, 'Our weekly team standup')
  try {
    await page.evaluate(() => { window.__sbMark = 'before-build' })
    // whatever comes first: a plan to build, or a board their words name when the agent cannot answer or a guest is refused
    const plan = panel(page).locator('[data-start-talk-plan]')
    const ended = await Promise.race([
      plan.waitFor({ timeout: 90000 }).then(() => 'plan'),
      expect.poll(async () => Boolean((await slateOf(page, shareId))?.creative), { timeout: 90000 }).toBe(true).then(() => 'board'),
    ])
    if (ended === 'plan') {
      // the agent may already have built it by itself: then its button is off and there is nothing left to press
      // (a guest past the day's free builds gets the job board their words name instead: talk-build.mjs guestBoard)
      const state = async () => { const talk = (await slateOf(page, shareId))?.options?.startTalk; return talk?.fallback ? 'built' : talk?.state }
      const build = plan.locator('[data-start-talk-build]')
      await expect.poll(async () => await state() === 'built' || await build.isEnabled({ timeout: 500 }).catch(() => false), { timeout: 30000 }).toBe(true)
      if (await state() !== 'built') await build.click()
      await expect.poll(state, { timeout: 120000 }).toBe('built')
      const keep = page.getByRole('button', { name: 'Keep changes' })
      if (await keep.isVisible({ timeout: 60000 }).catch(() => false)) await keep.click()
    }
    // the slate holds more than their words, drawn on this page as it is
    // an error that takes the app off the page leaves the first loading screen up for good (AgentStarters.jsx, 2026-12-21)
    expect(crashes).toEqual([])
    await expect.poll(async () => page.locator('g[data-node-id]').count(), { timeout: 60000 }).toBeGreaterThan(1)
    await expect(page.getByText('A teammate updated this slate.')).toHaveCount(0)
    await samePage(page, 'before-build')
    expect(crashes).toEqual([])
  } finally {
    await remove(page)
  }
})

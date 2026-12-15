// The canvas's later parts in a real browser (canvas lazy panels, 2026-12-15): the comments drawer and the presence
// corner left the canvas page's chunk (web/app/imports/ui/common/later-parts.mjs), and nothing a person sees may change.
//
// One disposable member (an @slatebox.invalid address: guests may not comment) makes a slate with a note and a comment note, and comments on both. Then, each in a fresh
// context with the guest's storage:
//   - the slate opens: the presence pill (who's here) and Ask Slatebox's button are there as soon as the notes are,
//     the note's comment badge shows, and the page's layout shift stays at or under 0.005;
//   - /canvas/<id>?note=<comment note> opens that note's thread (the drawer shows its comment) on a wide window and
//     on a phone, before the drawer's chunk was fetched any other way;
//   - /canvas/<id>?invites=pending opens Ask Slatebox, and the address drops the ask.
// The slate, then the member, are deleted at the end.
//
//   cd scripts && SLATEBOX_ORIGIN=http://localhost:3000 npx playwright test -c playwright.config.mjs canvas-lazy-panels.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable. SLATEBOX_SHOTS=<dir> saves pictures.
import { randomBytes } from 'node:crypto'
import { devices, expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS
const P = (u) => u + (u.includes('?') ? '&' : '?') + 'probe=1'
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
test.setTimeout(300000)

const WIDE = { viewport: { width: 1280, height: 800 } }
const { defaultBrowserType, ...iPhone } = devices['iPhone 15'] // eslint-disable-line no-unused-vars

// Layout shift (not after input) and when the slate's notes were first drawn, from the first byte on.
const watch = () => {
  window.__shift = 0
  window.__shifted = []
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue
        window.__shift += e.value
        // what moved, for the failure message: element, its data attributes, and where it went
        for (const { node, previousRect: a, currentRect: b } of e.sources || []) {
          const what = node ? `${node.nodeName}${[...(node.attributes || [])].filter((at) => at.name.startsWith('data-') || at.name === 'class').map((at) => `[${at.name}=${String(at.value).slice(0, 40)}]`).join('')}` : '?'
          window.__shifted.push(`${e.value.toFixed(4)} ${what} ${Math.round(a.x)},${Math.round(a.y)} ${Math.round(a.width)}x${Math.round(a.height)} -> ${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)}`)
        }
      }
    }).observe({ type: 'layout-shift', buffered: true })
  } catch { /* no layout-shift entries in this browser */ }
}
const stored = (page, shareId) => page.evaluate(async (s) => (await window.Package.meteor.Meteor.callAsync('slates.open', { shareId: s }).catch(() => null))?.slateBase?.nodes?.length ?? 0, shareId)
const drawn = (page, n) => page.waitForFunction((count) => (window.slate?.v2?.nodes?.allNodes?.length ?? 0) >= count, n, { timeout: 90000 })

test('comments and presence load after the canvas, and still show at once; deep links open a thread and Ask Slatebox', async ({ browser }) => {
  const context = await browser.newContext(WIDE)
  const page = await context.newPage()
  let shareId = null
  let wide = null
  let phone = null
  try {
    await page.goto(P(ORIGIN + '/login'))
    await page.waitForFunction(() => window.Accounts && window.Meteor.status().connected, null, { timeout: 60000 })
    await page.evaluate((credentials) => new Promise((resolve, reject) => window.Accounts.createUser(credentials, (error) => (error ? reject(error) : resolve()))),
      { email: 'lazy-panels-' + randomBytes(8).toString('hex') + '@slatebox.invalid', password: randomBytes(20).toString('hex'), profile: { firstName: 'Lazy', lastName: 'Proof' } })
    await page.waitForFunction(() => Boolean(window.Meteor.userId()))
    await page.goto(P(ORIGIN + '/new?empty=1'))
    await page.waitForURL(/\/canvas\/[A-Za-z0-9_-]+$/, { timeout: 90000 })
    await page.waitForFunction(() => window.slate?.v2?.addNode && window.Package?.meteor?.Meteor?.userId(), null, { timeout: 90000 })
    shareId = new URL(page.url()).pathname.split('/')[2]
    await page.getByRole('button', { name: 'Got it' }).click({ timeout: 4000 }).catch(() => {})
    const { note, thread } = await page.evaluate(() => {
      const plain = window.slate.v2.addNode({ x: 200, y: 200, width: 240, height: 90, text: 'Plan the launch', shape: 'rectangle' })
      const comment = window.slate.v2.addNode({ x: 500, y: 180, width: 40, height: 40, text: '', shape: 'rectangle', isComment: true })
      return { note: plain.options.id, thread: comment.options.id }
    })
    for (let i = 0; i < 60 && (await stored(page, shareId)) < 2; i++) await page.waitForTimeout(500)
    expect(await stored(page, shareId), 'both notes saved').toBeGreaterThanOrEqual(2)
    const posted = await page.evaluate(async ({ s, note, thread }) => {
      const M = window.Package.meteor.Meteor
      try {
        await M.callAsync('comments.add', { shareId: s, noteId: note, text: 'Badge check' })
        await M.callAsync('comments.add', { shareId: s, noteId: thread, text: 'Thread check' })
        return 'ok'
      } catch (error) {
        return `${error?.error ?? ''} ${error?.reason ?? error?.message ?? String(error)}`
      }
    }, { s: shareId, note, thread })
    expect(posted, 'both comments posted').toBe('ok')
    const storageState = await context.storageState()
    // The member's own contexts stay open to the end: closing one deletes its disposable account (spec-cleanup.mjs).
    wide = await browser.newContext({ ...WIDE, storageState })
    phone = await browser.newContext({ ...iPhone, storageState })

    // The slate opens: who's here, Ask Slatebox's button and the badge with the notes, and no layout shift.
    {
      const p = await wide.newPage()
      await p.addInitScript(watch)
      await p.goto(P(`${ORIGIN}/canvas/${shareId}`))
      await drawn(p, 2)
      const shown = Date.now()
      await expect(p.locator('[data-corner-presence]')).toBeVisible({ timeout: 1500 })
      const presenceMs = Date.now() - shown
      await expect(p.getByRole('button', { name: /Ask Slatebox/ }).first()).toBeVisible({ timeout: 1500 })
      await expect.soft(p.locator('g.comment-badge').first(), 'the note\'s comment badge').toBeAttached({ timeout: 5000 })
      await p.waitForTimeout(3000)
      const { shift, shifted } = await p.evaluate(() => ({ shift: window.__shift, shifted: window.__shifted }))
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/canvas-lazy-open.png` })
      expect(presenceMs, 'the presence pill shows with the notes').toBeLessThan(1500)
      expect.soft(shift, `layout shift on the canvas: ${shifted.join(' | ')}`).toBeLessThanOrEqual(0.005)
      // nothing on the page asked for a thread: the drawer is not open
      await expect(p.getByText('Thread check')).toHaveCount(0)
      await p.close()
    }

    // A comment note's address opens its thread, on a wide window and on a phone.
    for (const [label, ctx] of [['wide', wide], ['phone', phone]]) {
      const p = await ctx.newPage()
      await p.goto(P(`${ORIGIN}/canvas/${shareId}?note=${thread}`))
      await drawn(p, 2)
      await expect(p.getByText('Thread check'), `${label}: the thread is open`).toBeVisible({ timeout: 15000 })
      await expect(p.getByText('Badge check'), `${label}: only that note's thread`).toHaveCount(0)
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/canvas-lazy-thread-${label}.png` })
      await p.close()
    }

    // A plain note's address selects it and opens no thread.
    {
      const p = await wide.newPage()
      await p.goto(P(`${ORIGIN}/canvas/${shareId}?note=${note}`))
      await drawn(p, 2)
      await p.waitForTimeout(3000)
      await expect(p.getByText('Badge check')).toHaveCount(0)
      await p.close()
    }

    // An address that asks for Ask Slatebox opens it, and drops the ask.
    {
      const p = await wide.newPage()
      await p.goto(P(`${ORIGIN}/canvas/${shareId}?invites=pending`))
      await drawn(p, 2)
      await expect(p.locator('aside[aria-label="Ask Slatebox"]')).toBeVisible({ timeout: 15000 })
      await expect.poll(() => new URL(p.url()).searchParams.get('invites')).toBeNull()
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/canvas-lazy-ask.png` })
      await p.close()
    }
  } finally {
    await page.evaluate(async (s) => {
      const M = window.Package.meteor.Meteor
      try {
        const id = s && (await M.callAsync('slates.open', { shareId: s }))?.slateBase?._id
        if (id) await M.callAsync('slates.remove', { slateIds: [id] })
      } catch { /* the member goes next (spec-cleanup.mjs), with its slates */ }
    }, shareId).catch(() => {})
    for (const ctx of [wide, phone]) await ctx?.close().catch(() => {})
    await context.close()
  }
})

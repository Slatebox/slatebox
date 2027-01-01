#!/usr/bin/env node
// Saves a presentation with a timetable (docs/presentation-timetable.md) as a fresh slate on a Slatebox server, publishes it for
// anyone with the link, and prints its address. Nothing that is there already is touched.
//
//   ACCOUNT=/path/account.json node scripts/save-timed-presentation.mjs docs/examples/first-light/first-light.json https://test.slatebox.com
//
// account.json: { "email", "password" } of an account that is there; it is never printed. Another server than TEST or a local one
// needs LIVE=yes as well. CREATE=yes makes the account (TEST and local only).
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const [file, origin = 'https://test.slatebox.com'] = process.argv.slice(2)
if (!file || !process.env.ACCOUNT) throw new Error('ACCOUNT=<account.json> node scripts/save-timed-presentation.mjs <presentation.json> [server]')
const ORIGIN = new URL(origin).origin, OURS = ['test.slatebox.com', '127.0.0.1', 'localhost'].includes(new URL(origin).hostname)
if (!OURS && process.env.LIVE !== 'yes') throw new Error(`${ORIGIN} is a live server: say LIVE=yes`)
const film = JSON.parse(readFileSync(file, 'utf8')), slate = JSON.parse(film.slateJSON), who = JSON.parse(readFileSync(process.env.ACCOUNT, 'utf8'))
const id = process.env.SLATE_ID || randomBytes(10).toString('hex'), shareId = process.env.SHARE_ID || randomBytes(5).toString('hex')

const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })).newPage()
const call = async (what, name, ...args) => {
  const answer = await page.evaluate(([m, a]) => window.Meteor.callAsync(m, ...a).then((value) => ({ value }), (e) => ({ failed: `${e.error} ${e.reason || e.message}` })), [name, args])
  if (answer.failed) throw new Error(`${what}: ${answer.failed}`)
  return answer.value
}
const until = async (what, look, ms = 90000) => {
  for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(500)) { const got = await look(); if (got) return got }
  throw new Error(`waited for: ${what}`)
}
const versions = async () => (await call('its versions', 'presentations.forPlayer', { slateShareId: shareId, asPublished: false }))?.presentations ?? []
const open = async () => { await page.goto(`${ORIGIN}/canvas/${shareId}?present=1`); await page.getByRole('button', { name: 'Exit presentation' }).waitFor({ timeout: 90000 }) }
const notesOf = (step) => JSON.stringify([step?.nodeIds ?? []].flat().map(String).sort())

try {
  await page.goto(`${ORIGIN}/login`)
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  const refused = await page.evaluate(({ email, password, create }) => new Promise((done) => {
    window.Meteor.loginWithPassword(email, password, (e) => {
      if (!e || !create) return done(e ? e.reason || e.message : '')
      return window.Accounts.createUser({ email, password, profile: { firstName: 'First', lastName: 'Light' } }, (x) => done(x ? x.reason || x.message : ''))
    })
  }), { ...who, create: OURS && process.env.CREATE === 'yes' })
  if (refused) throw new Error(`not signed in: ${refused}`)

  await call('the slate', 'slates.update', { slate: { ...slate, shareId, options: { ...slate.options, id, name: film.name } } })
  console.log('ok slate saved')

  // Opened for the first time, the app's own agent plans the slate. That plan may come half a minute later, as a version beside
  // this one: wait until nothing has changed for 30 seconds.
  await open()
  let seen = '', since = Date.now()
  const row = await until('the plan the app makes by itself', async () => {
    const all = (await versions()).sort((a, b) => b.version - a.version), now = JSON.stringify(all.map((r) => [r._id, r.version, r.automatic, r.viewpoints?.length, r.updated]))
    if (now !== seen) { seen = now; since = Date.now() }
    return all[0]?.viewpoints?.length && Date.now() - since > 30000 ? all[0] : null
  }, 240000)
  await call('the steps', 'presentations.update', { presentationId: row._id, style: 'poster', deck: film.deck, name: film.name })
  // A deck the app made by itself is planned again each time it is opened, as a newer version that would hide this one. One a
  // person changed a step of stays: the first step is saved by hand, as it is.
  const drawn = (await versions()).find((r) => r._id === row._id)?.viewpoints ?? [], first = drawn[0]
  if (!first) throw new Error('the steps were not kept')
  await call('the first step, by hand', 'presentations.update', { presentationId: row._id, viewpoints: drawn, updatedViewpoint: { ...first, nodeIds: [first.nodeIds].flat(), narrative: first.narrative ?? '' } })

  // The server may give a step another name when steps are saved over others. They come back in the same order: checked by their
  // notes, and the timetable names them as they were kept.
  const mine = (await versions()).find((r) => r._id === row._id), kept = mine?.deck?.steps ?? []
  if (mine?.automatic) throw new Error('the app still counts these steps as its own')
  const other = film.deck.steps.findIndex((step, k) => notesOf(step) !== notesOf(kept[k]))
  if (kept.length !== film.deck.steps.length || other >= 0) throw new Error(`the steps kept are others: ${kept.length} of ${film.deck.steps.length}, the first at ${other}`)
  const timetable = { ...film.timetable, steps: film.timetable.steps.map((one, k) => ({ ...one, step: kept[k].sid })) }
  await call('the timetable', 'presentations.update', { presentationId: row._id, timetable })
  console.log('ok steps and timetable saved')

  await open()
  await page.getByRole('button', { name: 'More presenter options' }).click()
  const publish = page.getByRole('button', { name: /^(Publish to anyone with the link|Publish changes|Publish this version)$/ })
  await publish.waitFor({ timeout: 45000 })
  await until('the button to publish', () => publish.isEnabled())
  if ((await versions()).some((r) => r.version > row.version)) throw new Error('the app made a newer version of its own: nothing is published. Run this again, it takes a fresh slate')
  await publish.click()
  const same = (one) => one?.deck?.steps?.length === film.deck.steps.length && one.timetable?.cues?.length === film.timetable.cues.length && one.timetable.hits?.length === film.timetable.hits.length && one.timetable.seconds === film.timetable.seconds
  await until('the same presentation for everybody', async () => same((await call('what is published', 'presentations.forPlayer', { slateShareId: shareId, asPublished: true, forPlayback: true }))?.presentation))
  await call('the link', 'slateAccess.configureLink', { slateId: id, type: 'public', permission: 'READ', source: null })
  // as a stranger sees it: the page opens, has our title, and plays our steps
  const guest = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })).newPage()
  await guest.goto(`${ORIGIN}/present/${shareId}`)
  await guest.locator('.sbt-time').waitFor({ state: 'attached', timeout: 60000 }) // (it may start by itself: then there is no button)
  const shown = await guest.evaluate((slateShareId) => window.Meteor.callAsync('presentations.forPlayer', { slateShareId, asPublished: true, forPlayback: true }).then(({ presentation }) => ({ name: presentation.name, steps: presentation.deck.steps.length, cues: presentation.timetable.cues.length, line: document.querySelector('.sbt-time')?.max, title: document.title })), shareId)
  if (shown.name !== film.name || shown.steps !== film.deck.steps.length || shown.cues !== film.timetable.cues.length || Number(shown.line) !== film.timetable.seconds) throw new Error(`the public page shows another one: ${JSON.stringify(shown)}`)
  console.log('ok the public page:', JSON.stringify(shown))
  console.log(`ok published: ${film.deck.steps.length} steps, ${film.timetable.seconds} seconds\n${ORIGIN}/present/${shareId}`)
} finally { await browser.close() }

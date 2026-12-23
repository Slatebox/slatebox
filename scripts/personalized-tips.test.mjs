import test from 'node:test'
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { DAY, HOUR, CARDS, allowedAccount, destination, pick, report } from '../web/app/server/tips/series.mjs'
import { renderTip } from '../web/app/server/tips/mail.mjs'
import { loginDestination, rememberLoginReturn } from '../web/app/imports/api/common/login-return.mjs'

test('verified, non-staff members only', () => {
  const user = { isAnonymous: false, emails: [{ address: 'name@real.org', verified: true }] }
  assert(allowedAccount(user))
  assert(!allowedAccount(user, true))
  for (const blocked of [{ isAnonymous: true }, { classroom: { student: true } }, { firstTouch: { probe: true } }, { isDisabled: true }, { emails: [] }, { emails: [{address:'name@real.org'}] }]) assert(!allowedAccount({ ...user, ...blocked }))
  for (const domain of ['slatebox.com', 'qa.slatebox.invalid', 'example.com', 'example.org', 'local.test']) {
    assert(!allowedAccount({ ...user, emails: [{ address: 'a@' + domain, verified: true }] }))
  }
})
test('choose on latest behavior, respect cooldown, lifetime cap and release gates', () => {
  const r = { start: 0, history: [] }
  assert.equal(pick(r, {}, HOUR - 1), null)
  assert.equal(pick(r, {}, HOUR).key, 'start')
  assert.equal(pick(r, { slate: 's' }, HOUR), null)
  const s = { slate: 's', unopened: 'a', edited: true }
  assert.deepEqual(pick(r, s, DAY), { key: 'edit', slate: 'a' })
  r.history.push({ at: DAY, key: 'edit' })
  assert.equal(pick(r, s, 2 * DAY), null)
  assert.equal(pick(r, s, 3 * DAY).key, 'together')
  assert.equal(pick(r, { ...s, shared: true }, 3 * DAY).key, 'present')
  assert.equal(pick(r, { ...s, shared: true, presented: true }, 3 * DAY), null)
  assert.equal(pick(r, s, 14 * DAY), null)
  assert.equal(pick({ ...r, stopped: true }, s, 5 * DAY), null)
  assert.equal(pick({ ...r, history: [...r.history, ...r.history, ...r.history] }, s, 5 * DAY), null)
})
test('mail has a visual fallback and an independent one-click opt-out. No link to an unreleased feature', () => {
  for (const [key, c] of Object.entries(CARDS)) {
    const input = { key, address: 'Address & City', link: 'a'.repeat(48), remove: 'b'.repeat(48) }
    if (c.preview) {
      assert.throws(() => renderTip(input))
      assert.equal(destination(key, 'abc'), null)
      continue
    }
    assert(statSync(new URL('../web/app/public/tips/' + c.asset, import.meta.url)).size < 600000)
    const m = renderTip(input)
    assert(m.html.includes(c.asset) && m.html.includes('alt="' + c.alt + '"'))
    assert(m.text.includes(input.link) && m.text.includes(input.remove))
    assert(m.headers['List-Unsubscribe'].includes(input.remove))
    assert(!m.headers['List-Unsubscribe'].includes(input.link))
    assert(m.html.includes('Address &amp; City'))
    assert.throws(() => renderTip({ ...input, address: '' }))
  }
})
test('sign-in only remembers opaque tip paths. No redirects to arbitrary urls', () => {
  const link = 'c'.repeat(48)
  const path = loginDestination(new URLSearchParams({ tip: link }))
  assert.equal(path, '/tips/' + link)
  let saved
  rememberLoginReturn({ removeItem() {}, setItem(k,v) { saved = v } }, path, Date.now())
  assert(saved?.includes(path))
  assert.equal(loginDestination(new URLSearchParams({ tip: '//other.site' })), '/')
  assert.equal(destination('present', 'abc'), '/canvas/abc?present=1')
  assert.equal(destination('edit', '../admin'), null)
})
test('only complete windows in rates, count failed sends in treatment, no identifiers', () => {
  const item = { key: 'edit', status: 'accepted', at: DAY, goalAt: 2 * DAY, returnAt: 2 * DAY, link: 'secret' }
  const row = { arm:'mail', history:[item], editAt:2*DAY, shareAt:9*DAY }
  const data = report([row, { ...row, arm:'control' }, { ...row, history:[{ ...item, status:'failed' }] },
    { ...row, history:[{ ...item, at:7*DAY, goalAt:null, returnAt:null }] }], 8*DAY, false)
  assert.equal(data.accepted, 2)
  assert.equal(data.returns, 1)
  assert.equal(data.mature, 1)
  assert.equal(data.groups.mail.mature, 2)
  assert.equal(data.groups.control.edits, 1)
  assert.equal(data.groups.mail.shares, 0)
  assert.equal(data.goals, 1)
  assert(!JSON.stringify(data).includes('secret'))
})

test('a paused campaign does not scan the queue or enroll anyone', async () => {
  const { makeTips } = await import('../web/app/server/tips/worker.mjs')
  const worker = makeTips({ rows: { findOne: async () => null }, live: () => false })
  assert.equal(await worker.preference('member', true), null)
  await worker.tick()
  assert.equal(await worker.follow('member', 'bad'), null)
  assert.equal(await worker.unsubscribe('bad'), false)
})

test('course and infographic interest selects relevant tips, within the existing cap', async () => {
  const { featureInterest } = await import('../web/app/server/tips/series.mjs')
  const row = { start: 0, history: [] }
  const course = { ...featureInterest({ 'course-start:one': 'day' }), slate: 's', courseSlate: 's' }
  assert.deepEqual(pick(row, course, HOUR), { key: 'course', slate: 's' })
  assert.equal(pick(row, { ...course, courseSlate: null }, HOUR), null)
  assert.equal(pick(row, { ...course, unopened: 'u' }, HOUR).key, 'edit')
  assert.equal(pick(row, { ...course, courseInterest: false, shared: true }, 3 * DAY).key, 'course')
  assert.equal(pick(row, { ...course, courseInterest: false }, 3 * DAY), null)
  const graphic = { ...featureInterest({ 'library-open:phone-infographic': 'day' }), canMakeGraphic: true }
  assert.equal(pick(row, graphic, HOUR).key, 'infographic')
  assert.equal(pick(row, { ...graphic, slate: 's', canMakeGraphic: false }, HOUR), null)
  assert.equal(pick(row, { slate: 's', edited: true, shared: true, canMakeGraphic: true }, 5 * DAY).key, 'infographic')
  assert.equal(pick({ ...row, history: [{ key: 'course', at: HOUR }] }, course, 4 * DAY), null)
  assert.equal(pick({ ...row, history: [{}, {}, {}] }, graphic, 4 * DAY), null)
})
test('course link attaches the owned slate without auto-generation, infographic leaves the topic blank', async () => {
  const { resourcesFromQuery } = await import('../web/app/imports/api/common/learn/course-builder-ui.mjs')
  const { linkedWords } = await import('../web/app/imports/api/common/first-slate-route.mjs')
  const dest = destination('course', 'abc123')
  assert.equal(dest, '/courses/new?slate=abc123')
  const parsed = resourcesFromQuery(dest.slice(dest.indexOf('?')))
  assert.equal(parsed.slate, 'abc123')
  assert.equal(parsed.go, false)
  assert.equal(destination('course', null), null)
  assert.equal(destination('course', 'x&go=1'), null)
  assert.equal(linkedWords(destination('infographic').slice(4)), 'Make an infographic about ')
})
test('course completion signal follows a playable draft and ignores analytics failure', async () => {
  const { ready, world, guest } = await import('./public-builder-fixture.mjs')
  const signals = []
  const w = world({ builderDeps: { onReady(userId) { signals.push(userId); throw Error('offline') } } })
  const result = await ready(w)
  assert.equal(result.stage, 'ready')
  assert.deepEqual(signals, [guest.userId])
})
test('a first infographic save counts once, ordinary edits and collaborators do not', async () => {
  const { firstGraphic } = await import('../web/app/server/tips/series.mjs')
  const record = { v: 2, provenance: {} }
  const change = { slate: { userId: 'u' }, actor: { userId: 'u' }, set: { 'options.infographic': record } }
  assert(firstGraphic(change))
  assert(!firstGraphic({ ...change, set: {} }))
  assert(!firstGraphic({ ...change, actor: { userId: 'v' } }))
  assert(!firstGraphic({ ...change, slate: { userId: 'u', options: { infographic: record } } }))
})
test('draft and infographic outcomes in both arms stay distinct from shares', () => {
  const row = { history: [{ key: 'course', at: DAY, status: 'accepted', goalAt: DAY*2 }], courseAt: DAY*2, graphicAt: DAY*3 }
  const data = report([{ ...row, arm: 'mail' }, { ...row, arm: 'control' }], DAY*9, true)
  for (const group of Object.values(data.groups)) {
    assert.equal(group.courses, 1)
    assert.equal(group.graphics, 1)
    assert.equal(group.shares, 0)
  }
  assert.equal(data.cards.find(c=>c.key === 'course').goals, 1)
})

test('each tip carries the Slatebox tagline as live text, including preview-only features', () => {
  for (const [key, card] of Object.entries(CARDS)) {
    const { html, text } = renderTip({ key, preview: card.preview === true, address: 'Sample', link: 'a'.repeat(48), remove: 'b'.repeat(48) })
    assert.match(html, />Visualize everything<\/td>/)
    assert.equal(text.split('\n')[0], 'Slatebox · Visualize everything')
  }
})

test('footer click unsubscribes without a login or prompt. Unactivated checks cannot stop mail with a GET', async () => {
  const { unsubscribeHandler } = await import('../web/app/server/tips/unsubscribe.mjs')
  const code = 'a'.repeat(48)
  const mail = renderTip({ key: 'course', address: 'Example test address', link: 'b'.repeat(48), remove: code })
  assert.equal(mail.from, 'Tim at Slatebox <tips@slatebox.com>')
  assert.equal(mail.replyTo, 'tips@slatebox.com')
  assert(mail.html.includes('href="https://app.slatebox.com/tips-off/' + code + '"'))
  assert(mail.html.includes('>Unsubscribe from tips</a>'))
  assert(mail.text.includes('Unsubscribe from tips → https://app.slatebox.com/tips-off/' + code))
  assert.equal(mail.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
  const stopped = []
  const handle = unsubscribeHandler(async value => { stopped.push(value) })
  const res = { setHeader() {}, end(html) { return html } }
  const req = { method: 'GET', url: '/' + code }
  const click = { 'sec-fetch-user': '?1', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }
  assert.match(await handle(req, res), /form.submit/)
  await handle({ ...req, headers: { ...click, 'sec-purpose': 'prefetch' } }, res)
  assert.deepEqual(stopped, [])
  const done = await handle({ ...req, headers: click }, res)
  assert.match(done, /You’re unsubscribed/)
  assert(!done.includes('<form'))
  assert.match(await handle({ ...req, method: 'POST' }, res), /You’re unsubscribed/)
  assert.deepEqual(stopped, [code, code])
  const unavailable = unsubscribeHandler(async () => { throw Error('down') })
  assert.match(await unavailable({ ...req, headers: click }, res), /couldn’t unsubscribe/)
  assert.equal(res.statusCode, 503)
})

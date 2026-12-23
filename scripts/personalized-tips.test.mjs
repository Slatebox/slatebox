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

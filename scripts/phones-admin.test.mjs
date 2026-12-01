// Admin › Phones and Account › Devices (web/app/server/mobile/phones-methods.mjs and the pages that
// use it): turn phones on or off within what the settings allow, pair a phone with a QR code, list and
// sign out phones.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PhonesRefusal, phonesMethods, phonesWords } from '../web/app/server/mobile/phones-methods.mjs'
import { phonesBasis, phonesState } from '../web/app/server/mobile/phones.mjs'
import { qrSvg } from '../web/app/imports/api/common/qr-svg.mjs'
import { phoneLine } from '../web/app/imports/ui/components/phones/phones-view.mjs'
import { SELF_HOST_SECTIONS, adminLinksFor } from '../web/app/imports/api/common/server-admin.mjs'

const NOW = 1_800_000_000_000
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const REDIRECTS = ['com.slatebox.viewer://oauth']

function world({ mobile = { enabled: true, initial: true, redirects: REDIRECTS } } = {}) {
  let stored = null
  const rows = [
    { _id: 't1', userId: 'ada', kind: 'oauth', clientId: 'slatebox-viewer', revokedAt: null, refreshExpiresAt: NOW + 1000, createdAt: NOW - 5000, lastUsedAt: NOW - 100, grantedScopes: ['slates:read', 'slates:add-photo'] },
    { _id: 't2', userId: 'bob', kind: 'oauth', clientId: 'slatebox-viewer', revokedAt: null, refreshExpiresAt: NOW + 1000, createdAt: NOW - 4000, lastUsedAt: null, scopes: ['slates:read'] },
    { _id: 't3', userId: 'ada', kind: 'oauth', clientId: 'slatebox-viewer', revokedAt: NOW - 10, refreshExpiresAt: NOW + 1000, createdAt: NOW - 3000 },
    { _id: 't4', userId: 'ada', kind: 'oauth', clientId: 'claude-mcp', revokedAt: null, refreshExpiresAt: NOW + 1000, createdAt: NOW - 3000 },
    { _id: 't5', userId: 'ada', kind: 'oauth', clientId: 'slatebox-viewer', revokedAt: null, refreshExpiresAt: NOW - 1, createdAt: NOW - 9000 },
    { _id: 't6', userId: 'ada', kind: 'personal', clientId: 'slatebox-viewer', revokedAt: null, refreshExpiresAt: NOW + 1000 },
  ]
  const matches = (row, selector) => Object.entries(selector).every(([key, want]) => (want && typeof want === 'object' && '$gt' in want ? row[key] > want.$gt : row[key] === want))
  const methods = phonesMethods({
    settings: () => ({ public: { baseUrl: 'https://acme.slatebox.team' }, mobile }),
    clientId: 'slatebox-viewer',
    origin: () => 'https://acme.slatebox.team/',
    stored: async () => stored,
    choose: async (on, userId) => { stored = { on, by: userId, at: NOW, basis: phonesBasis({ mobile }) } },
    tokens: {
      find: async (selector) => rows.filter((row) => matches(row, selector)).map((row) => ({ ...row })),
      revoke: async (selector) => {
        const hit = rows.filter((row) => matches(row, selector))
        for (const row of hit) row.revokedAt = NOW
        return hit.length
      },
    },
    people: async (ids) => new Map(ids.filter((id) => id !== 'bob').map((id) => [id, { name: 'Ada Lovelace', email: 'ada@example.com' }])),
    isAdmin: async (userId) => userId === 'admin',
    now: () => NOW,
  })
  return { methods, rows, stored: () => stored }
}

test('Admin › Phones: only a server admin; the phone app\'s live connections only, newest use first; the pairing address while on', async () => {
  const { methods } = world()
  await assert.rejects(methods.status('ada'), (error) => error instanceof PhonesRefusal && error.code === 'not-allowed')
  await assert.rejects(methods.status(null), (error) => error.code === 'sign-in')
  const view = await methods.status('admin')
  assert.equal(view.on, true)
  assert.equal(view.pairUrl, 'https://acme.slatebox.team/mobile')
  assert.deepEqual(view.devices.map((device) => device.id), ['t1', 't2'], 'not revoked, not lapsed, not another app, not a personal token')
  assert.equal(view.devices[0].photos, true)
  assert.deepEqual(view.devices[0].person, { name: 'Ada Lovelace', email: 'ada@example.com' })
  assert.equal(view.devices[1].person.name, 'Someone no longer here')
  for (const device of view.devices) assert.ok(!('tokenHash' in device) && !('refreshHash' in device))
})

test('turning phones off and on is stored with who did it; off removes the pairing address', async () => {
  const w = world()
  const off = await w.methods.set('admin', false)
  assert.equal(off.on, false)
  assert.equal(off.pairUrl, null)
  assert.deepEqual(w.stored(), { on: false, by: 'admin', at: NOW, basis: 'default:true' })
  assert.match(off.words.text, /Phones are off/)
  assert.equal((await w.methods.set('admin', true)).on, true)
  await assert.rejects(w.methods.set('admin', 'yes'), (error) => error.code === 'invalid')
  await assert.rejects(w.methods.set('ada', false), (error) => error.code === 'not-allowed')
})

test('SLATEBOX_MOBILE=off or a local address: the switch cannot turn phones on, and says why', async () => {
  const locked = world({ mobile: { enabled: false, setBy: 'SLATEBOX_MOBILE', lockedBy: 'SLATEBOX_MOBILE' } })
  await assert.rejects(locked.methods.set('admin', true), (error) => error.code === 'phones-locked' && /SLATEBOX_MOBILE=off/.test(error.message))
  const view = await locked.methods.status('admin')
  assert.equal(view.words.canChange, false)
  assert.match(phonesWords(phonesState({ mobile: { enabled: false, lockedBy: 'address' } })).text, /https address with a public name/)
})

test('signing a phone out: one (admin), all (admin), my own (anyone), never someone else\'s from Account › Devices', async () => {
  const w = world()
  assert.deepEqual(await w.methods.revokeMine('bob', 't1'), { revoked: 0 }, 'not Bob\'s phone')
  assert.equal(w.rows.find((row) => row._id === 't1').revokedAt, null)
  const mine = await w.methods.devices('ada')
  assert.deepEqual(mine.devices.map((device) => device.id), ['t1'])
  assert.equal(mine.pairUrl, 'https://acme.slatebox.team/mobile')
  assert.deepEqual(await w.methods.revokeMine('ada', 't1'), { revoked: 1 })
  assert.deepEqual(await w.methods.revoke('admin', 't2'), { revoked: 1 })
  assert.equal(w.rows.find((row) => row._id === 't4').revokedAt, null, 'another app is never touched')
  const w2 = world()
  assert.deepEqual(await w2.methods.signOutAll('admin'), { revoked: 2 })
  assert.deepEqual(await world().methods.signOutMine('ada'), { revoked: 1 })
  await assert.rejects(w2.methods.signOutAll('ada'), (error) => error.code === 'not-allowed')
})

test('the QR code: a square of modules for the pairing address, and the encoder is the installer\'s, byte for byte', () => {
  const code = qrSvg('https://acme.slatebox.team/mobile')
  assert.ok(code.size >= 21 && code.size < 60)
  assert.match(code.path, /^(M\d+ \d+h1v1h-1z)+$/)
  assert.equal(read('web/app/imports/api/common/qrcode.mjs'), read('packages/slatebox/src/vendor/qrcode.mjs'))
})

test('the words for a phone, and the pages: Admin › Phones on a self-hosted server, Account › Devices everywhere', () => {
  assert.deepEqual(phoneLine({ name: 'Slatebox phone app', signedInAt: Date.UTC(2026, 11, 1, 12), lastUsedAt: null, photos: false }), { who: 'Slatebox phone app', when: 'Signed in Dec 1, 2026, not used yet, reads only' })
  assert.equal(phoneLine({ person: { name: 'Ada', email: 'ada@example.com' }, photos: true, lastUsedAt: null }).who, 'Ada (ada@example.com)')
  assert.ok(SELF_HOST_SECTIONS.some((section) => section.id === 'phones' && section.to === '/admin/phones'))
  assert.ok(adminLinksFor(true, { selfHosted: true }).some((section) => section.id === 'phones'))
  assert.ok(!adminLinksFor(true).some((section) => section.id === 'phones'), 'not on Cloud')
  const routes = read('web/app/imports/ui/SBRoutes.jsx')
  assert.match(routes, /selfHostedServer\(Meteor\.settings\) && <Route path="\/admin\/phones"/)
  const profile = read('web/app/imports/ui/pages/Profile.jsx')
  assert.match(profile, /<Tab label="Devices" value="devices"/)
  assert.match(profile, /devices: 'devices'/)
  const meteor = read('web/app/server/mobile/phones-meteor.js')
  assert.match(meteor, /isAdmin: isInstanceAdmin/)
  assert.match(meteor, /tokenHash: 0, refreshHash: 0/, 'token hashes never leave the server')
  for (const page of ['web/app/imports/ui/pages/admin/Phones.jsx', 'web/app/imports/ui/components/profile/PhoneDevices.jsx']) {
    assert.doesNotMatch(read(page), /\$\d|price|\bAI\b/, `${page}: no prices, "agent" not "AI"`)
  }
})

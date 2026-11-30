// Slatebox Cloud Connect's words (connect-words.mjs) and pages: the admin page shows exactly the data
// table both sides share (CONNECT_DATA_FLOWS), and so do /device and docs/cloud-connect.md; no prices
// anywhere a self-hosted server shows; "agent", not "AI"; US spelling; the vendors offered are the
// eligible ones, and Box stays off until its terms are read.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CONNECT_DATA_FLOWS, CONNECT_NEVER_SENT, CONNECT_VENDORS, connectHubFlags, vendorEligible } from '../web/app/imports/api/common/connect-protocol.mjs'
import { CONNECT_CARD, CONNECT_WORDS, HUB_WORDS, REFUSAL_WORDS, connectCardOffer } from '../web/app/imports/api/common/connect-words.mjs'
import { DEVICE_CLIENTS } from '../web/app/server/oauth/device.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const texts = (value) => (typeof value === 'string' ? [value] : typeof value === 'function' ? [value('Acme', 'https://x.internal', 'HubSpot'), value(3, 5)].filter((v) => typeof v === 'string') : Array.isArray(value) || (value && typeof value === 'object') ? Object.values(value).flatMap(texts) : [])
const ALL = [...texts(CONNECT_WORDS), ...texts(HUB_WORDS), ...texts(REFUSAL_WORDS), ...texts(CONNECT_DATA_FLOWS), ...CONNECT_NEVER_SENT, ...texts(CONNECT_CARD)]
const PRICES = /\$\s?\d|\bUSD\b|\bper (month|minute|request|seat)\b|\bprices?\b|\bpricing\b|\bstripe\b|\bmeter(ed|ing)?\b|\btop[- ]?ups?\b/i
const BRITISH = /\b(organis|authoris|recognis|colour|favour|behaviour|licence|cancelled|cancelling|centre|analys(e|ing)\b|catalogue)/i

test('no prices in anything a self-hosted server shows', () => {
  for (const line of ALL) assert.doesNotMatch(line, PRICES, line)
  const page = read('web/app/imports/ui/pages/admin/CloudConnect.jsx')
  const shown = page.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n')
  assert.doesNotMatch(shown.replace(/PLANS_URL|plans/gi, ''), /\$\s?\d|\bUSD\b|\bprice/i)
  assert.match(page, /PLANS_URL/, 'prices live on slatebox.com')
})

test('nothing asks anyone to upgrade or unlock a feature', () => {
  for (const line of ALL) assert.doesNotMatch(line, /\bupgrade\b|\bunlock\b/i, line)
})

test('"agent", not "AI"; US spelling', () => {
  for (const line of ALL) {
    assert.doesNotMatch(line, /\bAI\b/, line)
    assert.doesNotMatch(line, BRITISH, line)
  }
  assert.doesNotMatch(read('docs/cloud-connect.md'), BRITISH)
  assert.doesNotMatch(read('docs/cloud-connect.md').replace(/AI control/g, ''), /\bAI\b/)
})

test('the admin page, /device and the docs show the same data table', () => {
  const page = read('web/app/imports/ui/pages/admin/CloudConnect.jsx')
  assert.match(page, /CONNECT_DATA_FLOWS\.map/)
  assert.match(page, /CONNECT_NEVER_SENT\.map/)
  assert.equal(DEVICE_CLIENTS['slatebox-server'].purposes.connect.shows.dataFlows, CONNECT_DATA_FLOWS)
  const docs = read('docs/cloud-connect.md')
  for (const row of CONNECT_DATA_FLOWS) assert.ok(docs.includes(`| ${row.flow} | ${row.sees} | ${row.stores} |`), row.flow)
  const flat = docs.replace(/\s+/g, ' ').toLowerCase()
  for (const line of CONNECT_NEVER_SENT) assert.ok(flat.includes(line.toLowerCase().replace(/\.$/, '')), line)
  assert.match(docs, /Not yet available/)
  assert.ok(read('web/app/imports/ui/components/teams/connect/ConnectedServersCard.jsx').includes('CONNECT_DATA_FLOWS'))
})

test('the vendors offered are the eligible ones; Box waits for its terms; Dropbox needs its partner manager', () => {
  for (const [id, vendor] of Object.entries(CONNECT_VENDORS)) {
    assert.equal(vendor.custody, 'install', `${id}: phase 1 hands tokens to the install`)
    assert.equal(vendorEligible(id), true, id)
    assert.ok(vendor.maxAccessTtlSec <= 12 * 3600)
  }
  assert.equal(CONNECT_VENDORS.box.termsCheckedOn, null)
  assert.equal(CONNECT_VENDORS.dropbox.needsPartnerConfirmation, true)
  // Dropbox stays off until its partner manager confirms in writing (partnerConfirmedOn)
  assert.equal(CONNECT_VENDORS.dropbox.partnerConfirmedOn, null)
  const on = connectHubFlags({ cloudConnect: { enabled: true, vendors: { hubspot: true, dropbox: true, box: true } } })
  assert.deepEqual({ ...on.vendors }, { hubspot: true, dropbox: false, box: false })
  for (const leftOut of ['google', 'microsoft', 'slack', 'zoom', 'vanta', 'lovable']) assert.equal(vendorEligible(leftOut), false, leftOut)
})

test('the data table says exactly what Cloud sees: tokens, the key during a renewal, never the approver\'s email', () => {
  const row = (id) => CONNECT_DATA_FLOWS.find((r) => r.id === id)
  assert.match(row('oauth').sees, /access and refresh tokens/)
  assert.doesNotMatch(row('oauth').stores, /only your server holds/, 'Cloud receives the key with each renewal')
  assert.match(row('oauth').stores, /sends that key with each renewal or disconnect/)
  assert.match(row('refresh').sees, /the key that opens it and the new access token/)
  assert.match(row('pairing').stores, /never their email address/)
  assert.match(row('models').stores, /pseudonymous person id/)
  assert.doesNotMatch(CONNECT_WORDS.consent('A', 'https://a.internal', 'HubSpot'), /keeps only a record/)
})

test('the Path 1 card: only for an administrator, with the flag on, paired, and the models live', () => {
  const settings = { public: { selfhost: { cloudConnect: true } } }
  assert.equal(connectCardOffer({ settings: {}, serverAdmin: true, connect: { state: 'paired', offered: { models: true } } }).show, false, 'flag off')
  assert.equal(connectCardOffer({ settings, serverAdmin: false, connect: { state: 'paired', offered: { models: true } } }).show, false)
  assert.equal(connectCardOffer({ settings, serverAdmin: true, connect: { state: 'unpaired' } }).show, false)
  assert.equal(connectCardOffer({ settings, serverAdmin: true, connect: { state: 'paired', offered: { models: false } } }).show, false)
  assert.equal(connectCardOffer({ settings, serverAdmin: true, connect: { state: 'paired', offered: { models: true } } }).show, true)
  assert.equal(connectCardOffer({ settings: { public: { edition: 'cloud', selfhost: { cloudConnect: true } } }, serverAdmin: true, connect: { state: 'paired', offered: { models: true } } }).show, false)
})

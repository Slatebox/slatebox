// /.well-known/slatebox and /mobile (web/app/server/mobile/discovery.mjs): how the phone app finds
// this server and recognizes it again, and the page a QR code opens.
import assert from 'node:assert/strict'
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import express from 'express'
import {
  CHALLENGE, DISCOVERY_PATH, MOBILE_PATH, SIGNED_PREFIX, discoveryDocument, fingerprintOf, mobilePage, mountMobileDiscovery, newInstallKey, openInstallKey, openLink,
} from '../web/app/server/mobile/discovery.mjs'
import { phonesState } from '../web/app/server/mobile/phones.mjs'

const master = { key: randomBytes(32), keyId: 'test0001' }
const ORIGIN = 'https://acme.slatebox.team'
const settingsFor = (mobile) => ({ public: { baseUrl: ORIGIN, wsUrl: 'wss://acme.slatebox.team/live', env: 'selfhost', edition: 'self-host' }, mobile })
const ON = settingsFor({ enabled: true, initial: true, redirects: ['com.slatebox.viewer://oauth'] })
const OFF = settingsFor({ enabled: true, initial: false, redirects: ['com.slatebox.viewer://oauth'] })

const verifyWith = (publicKey, message, signature) =>
  verify(null, Buffer.from(message, 'utf8'), createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: publicKey }, format: 'jwk' }), Buffer.from(signature, 'base64url'))

async function serve(t, state) {
  const app = express()
  mountMobileDiscovery(app, { state })
  app.use((_req, res) => res.status(200).type('text/html').send('<html>the app</html>'))
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return `http://127.0.0.1:${server.address().port}`
}

test('the install key: made once, sealed, opened only with the same key encryption key; the fingerprint is SHA-256 of the raw key', () => {
  const stored = newInstallKey({ master })
  assert.match(stored.publicKey, /^[A-Za-z0-9_-]{43}$/)
  assert.ok(!JSON.stringify(stored).includes('PRIVATE KEY'), 'no plaintext private key is stored')
  const key = openInstallKey({ master, stored })
  assert.equal(key.fingerprint, createHash('sha256').update(Buffer.from(stored.publicKey, 'base64url')).digest('base64url'))
  assert.equal(fingerprintOf(stored.publicKey), key.fingerprint)
  assert.equal(openInstallKey({ master: { key: randomBytes(32), keyId: 'other001' }, stored }), null, 'a rotated master key: no key, not a crash')
  assert.equal(openInstallKey({ master: null, stored }), null)
  const signature = key.sign(ORIGIN, 'c'.repeat(24))
  assert.ok(verifyWith(stored.publicKey, `${SIGNED_PREFIX}\n${ORIGIN}\n${'c'.repeat(24)}`, signature))
  assert.ok(!verifyWith(stored.publicKey, `${SIGNED_PREFIX}\nhttps://evil.example\n${'c'.repeat(24)}`, signature), 'bound to the origin')
})

test('the document: product, edition, version, origin, phones, relay and the install key; no secret', () => {
  const key = openInstallKey({ master, stored: newInstallKey({ master }) })
  const doc = discoveryDocument({ settings: ON, phones: phonesState(ON), version: '0.6.0', key })
  assert.deepEqual(Object.keys(doc), ['product', 'edition', 'version', 'origin', 'mobile', 'relay', 'install'])
  assert.equal(doc.product, 'slatebox')
  assert.equal(doc.edition, 'self-host')
  assert.equal(doc.origin, ORIGIN)
  assert.equal(doc.mobile, true)
  assert.equal(doc.relay, 'wss://acme.slatebox.team/live')
  assert.deepEqual(doc.install, { keyId: 'ed25519', publicKey: key.publicKey, fingerprint: key.fingerprint })
  assert.equal(discoveryDocument({ settings: OFF, phones: phonesState(OFF), key }).mobile, false)
  assert.equal(discoveryDocument({ settings: { public: { baseUrl: 'https://app.slatebox.com' }, mobile: { redirects: ['com.slatebox.viewer://oauth'] } }, phones: { on: true } }).edition, 'cloud')
  assert.equal(discoveryDocument({ settings: ON, phones: { on: true } }).install, undefined, 'no key encryption key: no install key, nothing made up')
})

test('GET /.well-known/slatebox: cacheable for 60 seconds; with a challenge, signed for this origin and never cached', async (t) => {
  const key = openInstallKey({ master, stored: newInstallKey({ master }) })
  const origin = await serve(t, async () => ({ settings: ON, phones: phonesState(ON), version: '0.6.0', key }))
  const plain = await fetch(`${origin}${DISCOVERY_PATH}`)
  assert.equal(plain.status, 200)
  assert.equal(plain.headers.get('cache-control'), 'public, max-age=60')
  assert.match(plain.headers.get('content-type'), /application\/json/)
  const body = await plain.json()
  assert.equal(body.challengeSignature, undefined)
  assert.equal(body.install.fingerprint, key.fingerprint)
  const challenge = randomBytes(24).toString('base64url')
  assert.match(challenge, CHALLENGE)
  const signed = await fetch(`${origin}${DISCOVERY_PATH}?challenge=${challenge}`)
  assert.equal(signed.headers.get('cache-control'), 'no-store')
  const answer = await signed.json()
  assert.ok(verifyWith(answer.install.publicKey, `${SIGNED_PREFIX}\n${ORIGIN}\n${challenge}`, answer.challengeSignature))
  for (const bad of ['short', 'x'.repeat(129), 'has space here ok', '%3Cscript%3E'.repeat(3)]) {
    const refused = await fetch(`${origin}${DISCOVERY_PATH}?challenge=${encodeURIComponent(bad)}`)
    assert.equal(refused.status, 400, bad)
  }
  assert.equal((await fetch(`${origin}${DISCOVERY_PATH}`, { method: 'POST' })).status, 405)
  assert.equal(await (await fetch(`${origin}${DISCOVERY_PATH}/more`)).text(), '<html>the app</html>', 'only the exact path')
})

test('a different install at the same address cannot answer a pinned phone: its key and signature differ', async (t) => {
  const first = openInstallKey({ master, stored: newInstallKey({ master }) })
  const other = openInstallKey({ master, stored: newInstallKey({ master }) })
  assert.notEqual(first.fingerprint, other.fingerprint)
  const origin = await serve(t, async () => ({ settings: ON, phones: phonesState(ON), key: other }))
  const challenge = randomBytes(24).toString('base64url')
  const answer = await (await fetch(`${origin}${DISCOVERY_PATH}?challenge=${challenge}`)).json()
  assert.notEqual(answer.install.fingerprint, first.fingerprint, 'the phone sees the pinned fingerprint changed')
  assert.ok(!verifyWith(first.publicKey, `${SIGNED_PREFIX}\n${ORIGIN}\n${challenge}`, answer.challengeSignature), 'and cannot be fooled by copying the old public key')
})

test('/mobile: the open-in-app page with this address and no secret; 404 while phones are off', async (t) => {
  let settings = ON
  const origin = await serve(t, async () => ({ settings, phones: phonesState(settings), key: null }))
  const page = await fetch(`${origin}${MOBILE_PATH}`)
  assert.equal(page.status, 200)
  assert.equal(page.headers.get('cache-control'), 'no-store')
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'/)
  const html = await page.text()
  assert.ok(html.includes(`href="${openLink(ORIGIN).replace(/&/g, '&amp;')}"`))
  assert.equal(openLink(ORIGIN), 'com.slatebox.viewer://open?server=https%3A%2F%2Facme.slatebox.team')
  assert.match(html, /Open in Slatebox/)
  assert.match(html, /your slates stay on this server/)
  assert.doesNotMatch(html, /<script/i)
  assert.doesNotMatch(html, /\$|price|AI\b/, 'no prices, and "agent" not "AI"')
  settings = OFF
  const off = await fetch(`${origin}${MOBILE_PATH}`)
  assert.equal(off.status, 404)
  assert.match(await off.text(), /Admin › Phones/)
})

test('/mobile store links: only https links from settings.mobile.stores; anything else is left out', () => {
  const html = mobilePage({ origin: ORIGIN, stores: { ios: 'https://apps.example/slatebox', android: 'javascript:alert(1)' } })
  assert.match(html, /href="https:\/\/apps\.example\/slatebox">Get it for iPhone/)
  assert.doesNotMatch(html, /javascript:/)
})

test('the routes are mounted ahead of the app page, and the setup gate lets /.well-known through', () => {
  const hooks = readFileSync(new URL('../web/app/server/apiHooks.js', import.meta.url), 'utf8')
  assert.ok(hooks.indexOf('mountMobileDiscovery(app)') > 0 && hooks.indexOf('mountMobileDiscovery(app)') < hooks.indexOf('mountActions(app)'))
  const meteor = readFileSync(new URL('../web/app/server/mobile/discovery-meteor.js', import.meta.url), 'utf8')
  assert.match(meteor, /\$setOnInsert: newInstallKey/, 'made once, even with two processes starting')
  assert.match(meteor, /loadMasterKey\(\)/)
})

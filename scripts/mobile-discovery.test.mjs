// /.well-known/slatebox and /mobile (web/app/server/mobile/discovery.mjs): how the phone app finds
// this server and recognizes it again, and the page a QR code opens.
import assert from 'node:assert/strict'
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import express from 'express'
import { JSDOM } from 'jsdom'
import {
  CHALLENGE, DISCOVERY_PATH, MOBILE_CSP, MOBILE_PATH, MOBILE_SCRIPT, SIGNED_PREFIX, browserTarget, discoveryDocument, fingerprintOf, mobilePage, mountMobileDiscovery,
  newInstallKey, openInstallKey, openLink, platformOf, storeLinks,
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
  assert.equal(page.headers.get('content-security-policy'), MOBILE_CSP)
  const html = await page.text()
  assert.ok(html.includes(`href="${openLink(ORIGIN).replace(/&/g, '&amp;')}"`))
  assert.equal(openLink(ORIGIN), 'com.slatebox.viewer://open?server=https%3A%2F%2Facme.slatebox.team')
  assert.match(html, /Open in Slatebox/)
  assert.match(html, /your slates stay on this server/)
  // One inline script, the fixed MOBILE_SCRIPT, allowed only by its hash; nothing loaded from elsewhere.
  assert.deepEqual([...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]), [MOBILE_SCRIPT])
  assert.doesNotMatch(html, /<script[^>]*\bsrc=/i)
  const hash = createHash('sha256').update(MOBILE_SCRIPT, 'utf8').digest('base64')
  assert.ok(MOBILE_CSP.includes(`script-src 'sha256-${hash}'`))
  assert.doesNotMatch(MOBILE_CSP, /unsafe-eval|script-src[^;]*unsafe-inline/)
  assert.doesNotMatch(html, /\$|price|AI\b/, 'no prices, and "agent" not "AI"')
  settings = OFF
  const off = await fetch(`${origin}${MOBILE_PATH}`)
  assert.equal(off.status, 404)
  assert.match(await off.text(), /Admin › Phones/)
})

test('/mobile store links: only https links from settings.mobile.stores; anything else is left out', () => {
  const html = mobilePage({ origin: ORIGIN, stores: { ios: 'https://apps.example/slatebox', android: 'javascript:alert(1)' } })
  assert.match(html, /<a class="badge" data-store="ios" href="https:\/\/apps\.example\/slatebox">.*App Store/)
  assert.doesNotMatch(html, /javascript:/)
  assert.match(html, /<span class="badge soon" data-store="android" aria-disabled="true"><small>Coming soon to<\/small><span>Google Play/)
})

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const APP_STORE = 'https://apps.apple.com/app/slatebox/id0000000000'
const PLAY = 'https://play.google.com/store/apps/details?id=com.slatebox.viewer'
const doc = (html) => new JSDOM(html).window.document
const storesOf = (html) => [...doc(html).querySelectorAll('.badge')].map((b) => ({ store: b.dataset.store, href: b.getAttribute('href'), soon: b.classList.contains('soon') }))

test('/mobile store URLs come from settings.public.mobile (appStoreUrl, playStoreUrl), else settings.mobile.stores; https only', () => {
  assert.deepEqual(storeLinks({ public: { mobile: { appStoreUrl: APP_STORE, playStoreUrl: PLAY } } }), { ios: APP_STORE, android: PLAY })
  assert.deepEqual(storeLinks({ public: { mobile: { appStoreUrl: '', playStoreUrl: '' } } }), { ios: null, android: null })
  assert.deepEqual(storeLinks({ mobile: { stores: { ios: APP_STORE } } }), { ios: APP_STORE, android: null })
  assert.deepEqual(storeLinks({ public: { mobile: { appStoreUrl: 'http://apps.apple.com/x', playStoreUrl: 'javascript:alert(1)' } } }), { ios: null, android: null })
  assert.deepEqual(storeLinks(undefined), { ios: null, android: null })
  assert.equal(platformOf(IPHONE), 'ios')
  assert.equal(platformOf(ANDROID), 'android')
  assert.equal(platformOf(DESKTOP), 'other')
  assert.equal(platformOf(undefined), 'other')
})

test('/mobile with store URLs set: the badges link to them, the visitor\'s store first, both on a desktop, and no browser link', () => {
  const stores = { ios: APP_STORE, android: PLAY }
  const iphone = mobilePage({ origin: ORIGIN, stores, platform: 'ios' })
  assert.deepEqual(storesOf(iphone), [{ store: 'ios', href: APP_STORE, soon: false }, { store: 'android', href: PLAY, soon: false }])
  const android = mobilePage({ origin: ORIGIN, stores, platform: 'android' })
  assert.deepEqual(storesOf(android).map((b) => b.store), ['android', 'ios'])
  assert.deepEqual(storesOf(mobilePage({ origin: ORIGIN, stores, platform: 'other' })).map((b) => b.href), [APP_STORE, PLAY])
  for (const html of [iphone, android]) {
    assert.match(doc(html).querySelector('#get').textContent, /Don't have the app yet\?[\s\S]*Install Slatebox, then come back here and tap Open in Slatebox/)
    assert.equal(doc(html).querySelector('.browser'), null, 'with both stores live, the page is app-first only')
    assert.doesNotMatch(html, /coming soon/i)
  }
})

test('/mobile with no store URLs: both badges say coming soon (no dead link), plus one link to use it in the browser, on this server only', () => {
  const html = mobilePage({ origin: ORIGIN, stores: {}, platform: 'ios', to: '/canvas/abc123' })
  const d = doc(html)
  assert.deepEqual(storesOf(html), [{ store: 'ios', href: null, soon: true }, { store: 'android', href: null, soon: true }])
  assert.equal(d.querySelectorAll('.badge[href]').length, 0)
  assert.match(d.querySelector('#get').textContent, /The Slatebox app is coming soon to the App Store\./, 'an iPhone hears about its own store')
  assert.match(doc(mobilePage({ origin: ORIGIN, stores: {}, platform: 'android' })).querySelector('#get').textContent, /coming soon to Google Play\./)
  assert.match(doc(mobilePage({ origin: ORIGIN, stores: {}, platform: 'other' })).querySelector('#get').textContent, /coming soon to the App Store and Google Play\./)
  const links = [...d.querySelectorAll('.browser a')]
  assert.equal(links.length, 1)
  assert.equal(links[0].textContent, 'Use it in your browser for now')
  assert.equal(links[0].getAttribute('href'), '/canvas/abc123')
  assert.equal(d.querySelector('#open').getAttribute('href'), openLink(ORIGIN), 'still app-first: Open in Slatebox stays the main button')
  assert.match(html, /Your team's own server/, 'the self-host address tip stays')
  // Only one store live: the other is coming soon, and the browser link stays for its phones.
  const half = mobilePage({ origin: ORIGIN, stores: { ios: APP_STORE }, platform: 'android' })
  assert.deepEqual(storesOf(half), [{ store: 'android', href: null, soon: true }, { store: 'ios', href: APP_STORE, soon: false }])
  assert.equal(doc(half).querySelectorAll('.browser a').length, 1)
  // An Android phone is not sent to the App Store: its focus target is the browser link, and the copy names its own store.
  assert.equal(doc(half).querySelector('#get').dataset.store, '', 'no live store for this phone, so the focus goes to the browser link')
  assert.match(doc(half).querySelector('#get').textContent, /coming soon to Google Play\./)
  assert.doesNotMatch(doc(half).querySelector('#get').textContent, /App Store and Google Play/)
})

test('/mobile browser link target: a path on this server only, never another site and never /mobile itself', () => {
  assert.equal(browserTarget(ORIGIN, '/canvas/abc?node=1#n'), '/canvas/abc?node=1#n')
  assert.equal(browserTarget(ORIGIN, '/j/ABCD'), '/j/ABCD')
  for (const bad of [undefined, '', 'canvas/abc', '//evil.example/x', '/\\evil.example', '\\evil.example', 'https://evil.example/', 'javascript:alert(1)',
    '/%0d%0a', '/ x', '/\tx', '/mobile', '/mobile/', '/mobile?to=/x', 'x'.repeat(10), `/${'a'.repeat(3000)}`, ['/canvas']]) {
    const got = browserTarget(ORIGIN, bad)
    assert.ok(got === '/' || (got.startsWith('/') && !got.startsWith('//')), `${JSON.stringify(bad)} → ${got}`)
    assert.equal(new URL(got, ORIGIN).origin, ORIGIN)
    assert.ok(!new URL(got, ORIGIN).pathname.startsWith('/mobile'), `${JSON.stringify(bad)} → ${got}`)
  }
  assert.equal(browserTarget(ORIGIN, '//evil.example/x'), '/')
  assert.equal(browserTarget(ORIGIN, 'https://evil.example/'), '/')
  assert.equal(browserTarget(ORIGIN, '/\\evil.example'), '/')
  // Dot segments that the URL parser folds into a protocol-relative "//host" path.
  for (const folded of ['/..//evil.example', '/.//evil.example', '/a/../..//evil.example/x', '/%2e%2e//evil.example', '/%2E//evil.example?x#y']) {
    assert.equal(browserTarget(ORIGIN, folded), '/', folded)
  }
})

test('/mobile route: badges for the User-Agent, store URLs from settings.public.mobile, ?to= kept on this server', async (t) => {
  let settings = ON
  const origin = await serve(t, async () => ({ settings, phones: phonesState(settings), key: null }))
  const get = async (query, ua) => (await fetch(`${origin}${MOBILE_PATH}${query}`, { headers: { 'user-agent': ua } })).text()
  let html = await get('?to=%2Fcanvas%2Fabc', ANDROID)
  assert.deepEqual(storesOf(html).map((b) => `${b.store}:${b.soon}`), ['android:true', 'ios:true'])
  assert.equal(doc(html).querySelector('.browser a').getAttribute('href'), '/canvas/abc')
  html = await get('?to=%2F%2Fevil.example%2F', IPHONE)
  assert.equal(doc(html).querySelector('.browser a').getAttribute('href'), '/')
  html = await get('?to=%2F..%2F%2Fevil.example%2F', IPHONE)
  assert.equal(doc(html).querySelector('.browser a').getAttribute('href'), '/')
  html = await get('?to=https%3A%2F%2Fevil.example%2F', IPHONE)
  assert.equal(doc(html).querySelector('.browser a').getAttribute('href'), '/')
  assert.doesNotMatch(html, /evil\.example/)
  settings = { ...ON, public: { ...ON.public, mobile: { appStoreUrl: APP_STORE, playStoreUrl: PLAY } } }
  html = await get('', IPHONE)
  assert.deepEqual(storesOf(html), [{ store: 'ios', href: APP_STORE, soon: false }, { store: 'android', href: PLAY, soon: false }])
  assert.equal(doc(html).querySelector('.browser'), null)
})

// The page as a phone runs it: the script allowed by the CSP hash, with a short wait so the test is quick.
async function phone(html, { wait = 40 } = {}) {
  const dom = new JSDOM(html.replace('data-wait="1500"', `data-wait="${wait}"`), { runScripts: 'dangerously', pretendToBeVisual: true, url: `${ORIGIN}/mobile` })
  const { document } = dom.window
  // jsdom does not navigate to the app's scheme; a phone without the app stays on the page just the same.
  document.getElementById('open').addEventListener('click', (e) => e.preventDefault())
  return dom
}
const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('"Open in Slatebox" on a phone without the app: after the wait the page is still there, so it reveals and highlights the install prompt', async () => {
  for (const stores of [{}, { ios: APP_STORE, android: PLAY }]) {
    const dom = await phone(mobilePage({ origin: ORIGIN, stores, platform: 'ios', to: '/canvas/abc' }))
    const { document } = dom.window
    const get = document.getElementById('get')
    const missed = document.getElementById('missed')
    assert.equal(missed.textContent, '', 'nothing is flagged before the visitor tries')
    assert.equal(missed.getAttribute('role'), 'status', 'a live region that is present (empty) before the text arrives, so it is announced')
    assert.ok(!get.classList.contains('nudge'))
    document.getElementById('open').click()
    await later(10)
    assert.equal(missed.textContent, '', 'not before the wait is over')
    await later(80)
    assert.notEqual(missed.textContent, '')
    assert.ok(get.classList.contains('nudge'))
    if (stores.ios) {
      assert.match(missed.textContent, /not on this device yet\. Install it below/)
      assert.equal(document.activeElement.getAttribute('href'), APP_STORE, 'the visitor\'s store badge has the focus')
    } else {
      assert.match(missed.textContent, /use Slatebox in your browser for now/)
      assert.equal(document.activeElement.textContent, 'Use it in your browser for now')
      assert.equal(document.activeElement.getAttribute('href'), '/canvas/abc')
    }
    dom.window.close()
  }
})

test('"Open in Slatebox" with the app installed: the page goes to the background, so no install prompt is flagged', async () => {
  const dom = await phone(mobilePage({ origin: ORIGIN, stores: {}, platform: 'ios' }))
  const { document } = dom.window
  document.getElementById('open').click()
  await later(5)
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
  document.dispatchEvent(new dom.window.Event('visibilitychange'))
  await later(80)
  assert.equal(document.getElementById('missed').textContent, '')
  assert.ok(!document.getElementById('get').classList.contains('nudge'))
  dom.window.close()
})

test('the routes are mounted ahead of the app page, and the setup gate lets /.well-known through', () => {
  const hooks = readFileSync(new URL('../web/app/server/apiHooks.js', import.meta.url), 'utf8')
  assert.ok(hooks.indexOf('mountMobileDiscovery(app)') > 0 && hooks.indexOf('mountMobileDiscovery(app)') < hooks.indexOf('mountActions(app)'))
  const meteor = readFileSync(new URL('../web/app/server/mobile/discovery-meteor.js', import.meta.url), 'utf8')
  assert.match(meteor, /\$setOnInsert: newInstallKey/, 'made once, even with two processes starting')
  assert.match(meteor, /loadMasterKey\(\)/)
})

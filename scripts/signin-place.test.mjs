// A project link's key (?p=) opens the whole project, so it stays where it was given: Copy link on a slate leaves it out, and a
// sign-in at Google, GitHub or Microsoft (there and back in this tab) sends the provider the page's address without it. The
// key waits in the tab and is back in the address before the app reads it. Single sign-on: sso-project-key.test.mjs.
// Run: node --import ./scripts/one-engine.mjs --test scripts/signin-place.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { COPY_LINK_WORDS, copyByHand, projectLinkOf, slateLinkUrl } from '../web/app/imports/api/common/copy-link.mjs'
import { PLACE_MS, forgetPlace, keepPlace, placeForProvider, placeFromProvider, takePlace, wholePlace } from '../web/app/imports/api/common/signin-place.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const KEY = 'K'.repeat(24)
const ORIGIN = 'https://slate.example'
const store = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)) }, removeItem: (k) => { m.delete(k) }, get length() { return m.size }, all: () => [...m.values()].join('\n') }
}
const refusing = { getItem() { throw new Error('no') }, setItem() { throw new Error('no') }, removeItem() { throw new Error('no') } }

test('Copy link on a slate opened through a project gives the slate\'s own address', () => {
  const href = (rest) => `${ORIGIN}/canvas/abc${rest}`
  assert.equal(slateLinkUrl({ href: href(`?p=${KEY}`), origin: ORIGIN }), href(''))
  assert.equal(slateLinkUrl({ href: href(`?n=n1&p=${KEY}#here`), origin: ORIGIN }), href('?n=n1#here'), 'the rest of the address stays')
  assert.equal(slateLinkUrl({ accessKey: 'Key12345', href: href(`?p=${KEY}`), origin: ORIGIN }), `${ORIGIN}/canvas/Key12345`)
  assert.equal(slateLinkUrl({ href: href('?page=2'), origin: ORIGIN }), href('?page=2'))
  assert.doesNotMatch(copyByHand(slateLinkUrl({ href: href(`?p=${KEY}`), origin: ORIGIN })), new RegExp(KEY))
})

test('the project\'s link is a choice of its own, only where the page was opened by one, and says what it opens', () => {
  assert.equal(projectLinkOf(`?p=${KEY}`, ORIGIN), `${ORIGIN}/p/${KEY}`)
  for (const search of ['', '?p=', '?p=short', `?q=${KEY}`]) assert.equal(projectLinkOf(search, ORIGIN), null, search)
  assert.equal(COPY_LINK_WORDS.projectCopied, 'Link copied. It opens only for people invited to this slate or its project.')
  assert.equal(COPY_LINK_WORDS.projectChoice, 'Copy the project\'s link')
  assert.match(COPY_LINK_WORDS.projectLinkCopied, /opens every slate in the project/)
  const bar = read('imports/ui/components/CanvasToolbar.jsx')
  assert.match(bar, /if \(copyPlan === 'copy-private' && projectLink\) \{ setTold\(COPY_LINK_WORDS\.projectCopied\); setProjectLinkOffer\(projectLink\); return \}/)
  // a browser that refuses the clipboard: the slate's own address is shown to copy by hand, not "Open Share"
  assert.match(bar, /catch \{ setTold\(url === window\.location\.href \? COPY_LINK_WORDS\.manual : projectLink \? copyByHand\(url\) : COPY_LINK_WORDS\.shareToCopy\) \}/)
  assert.match(bar, /action=\{projectLinkOffer && told === COPY_LINK_WORDS\.projectCopied && <Button[^>]*onClick=\{copyProjectLink\}>\{COPY_LINK_WORDS\.projectChoice\}/)
})

test('every other address the slate\'s page hands out is made from the slate\'s id, or by the server', () => {
  // each is made from the slate's id, or by the server: a walkthrough, a presentation, an embed, an export, Join by phone
  for (const file of ['walkthroughs/useWalkthroughs.jsx', 'walkthroughs/WalkthroughRecorder.jsx', 'PresentSlate.jsx', 'slate/SlateEmbed.jsx', 'slate/SlateExport.jsx', 'slate/SlateSharing.jsx', 'TeammateNudge.jsx', 'presentations/presentationShare.mjs'])
    assert.doesNotMatch(read(`imports/ui/components/${file}`), /location\.href/, file)
})

test('the place of a sign-in: kept in the tab for that place only, and for a while', () => {
  const storage = store()
  const place = `/canvas/abc?p=${KEY}`
  assert.equal(keepPlace(place, storage, 1000), '/canvas/abc')
  assert.equal(wholePlace('/canvas/other', storage, 2000), '/canvas/other')
  assert.equal(wholePlace('/canvas/abc', storage, 2000), place)
  assert.equal(wholePlace('/canvas/abc', storage, 1000 + PLACE_MS), '/canvas/abc', 'too old')
  assert.equal(takePlace('/canvas/abc', storage, 2000), place)
  assert.equal(takePlace('/canvas/abc', storage, 2000), '/canvas/abc', 'once')
  keepPlace(place, storage)
  assert.equal(keepPlace('/plans', storage), '/plans')
  assert.equal(storage.length, 0, 'a later sign-in elsewhere forgets it')
  keepPlace(place, storage)
  forgetPlace(storage)
  assert.equal(storage.length, 0)
  for (const blocked of [refusing, null]) {
    assert.equal(keepPlace(place, blocked), '/canvas/abc', 'without storage the key still does not leave')
    assert.equal(takePlace('/canvas/abc', blocked), '/canvas/abc')
  }
})

test('the address handed to a provider names the kept place by a reference that works once, in this tab, for a while', () => {
  const storage = store()
  for (const place of [`/canvas/abc?p=${KEY}`, `/canvas/abc?n=1&p=${KEY}&page=2#here`, `/p/${KEY}`]) {
    const sent = placeForProvider(place, storage, 1000)
    assert.doesNotMatch(sent, new RegExp(KEY))
    assert.match(sent, /[?&]signin=[a-z0-9]{18}(#|$)/)
    const plain = place.startsWith('/p/') ? '/' : place.replace(`&p=${KEY}`, '').replace(`?p=${KEY}`, '')
    assert.equal(placeFromProvider(sent, store(), 2000), plain, 'another tab holds no key')
    assert.equal(placeFromProvider(plain, storage, 2000), null, 'the same page opened by itself brings nothing back')
    assert.equal(placeFromProvider(sent, storage, 2000), place)
    assert.equal(placeFromProvider(sent, storage, 2000), plain, 'once')
    const late = placeForProvider(place, storage, 1000)
    assert.equal(placeFromProvider(late, storage, 1000 + PLACE_MS), plain, 'too old')
  }
  // an older sign-in's address says nothing about the place a newer one keeps, and leaves it kept
  const older = placeForProvider(`/canvas/abc?p=${KEY}`, storage)
  const newer = placeForProvider(`/canvas/def?p=${KEY}`, storage)
  assert.equal(placeFromProvider(older, storage), '/canvas/abc')
  assert.equal(placeFromProvider(newer, storage), `/canvas/def?p=${KEY}`)
  assert.equal(placeForProvider('/plans?x=1', storage), '/plans?x=1')
  assert.equal(placeFromProvider(placeForProvider(`/canvas/abc?p=${KEY}`, refusing), refusing), '/canvas/abc')
  assert.equal(placeFromProvider('/canvas/abc?signin=1&p=x', storage), null, 'not a reference of ours')
})

// The browser's own modules, with a page address the test sets.
const asked = []
meteor.mock('meteor/tracker', { Tracker: { Dependency: class { depend() {} changed() {} }, autorun: (fn) => { fn({ stop() {} }) } } })
meteor.mock('meteor/accounts-base', { Accounts: { loginServicesConfigured: () => false, onLogin() {}, onLoginFailure() {} } })
meteor.mock('meteor/service-configuration', { ServiceConfiguration: { configurations: { findOne: () => null } } })
meteor.mock('meteor/meteor', { Meteor: Object.fromEntries(['Google', 'Github', 'Microsoft'].map((name) => [`loginWith${name}`, (options) => { asked.push(options) }])) })
meteor.mock('imports/api/client/microsoft-signin', {})
meteor.mock('imports/api/client/guest-handover', { handOverGuest() {}, sessionToHandOver() {} })
let address = null
beforeEach(() => {
  asked.length = 0
  address = new URL(`${ORIGIN}/`)
  globalThis.document = { getElementById: () => null }
  globalThis.window = {
    sessionStorage: store(), matchMedia: () => ({ matches: false }), navigator: {}, screen: { width: 1440, height: 900 },
    get location() { return address },
    history: { state: { idx: 1 }, replaceState: (state, _title, to) => { assert.deepEqual(state, { idx: 1 }); address = new URL(to, ORIGIN) } },
  }
})

test('there and back to a provider: the page has its whole address again when it returns', async () => {
  const { startSocialSignIn } = await import('../web/app/imports/api/client/social-signin.js')
  let copies = 0
  for (const service of ['google', 'github', 'microsoft']) for (const place of [`/canvas/abc?p=${KEY}`, `/projects/drive/folder?p=${KEY}`, `/p/${KEY}`]) {
    address = new URL(place, ORIGIN)
    startSocialSignIn({ service, loginStyle: 'redirect' }, { next: place })
    const { redirectUrl } = asked.at(-1)
    assert.doesNotMatch(redirectUrl, new RegExp(KEY), `${service} ${place}`)
    // the provider sends the tab back there
    address = new URL(redirectUrl)
    await import(`../web/app/imports/api/client/signin-return.js?copy=${copies += 1}`)
    assert.equal(address.href, ORIGIN + place)
  }
  // a sign-in given up, then the home page: nothing brings the project back
  address = new URL(`/p/${KEY}`, ORIGIN)
  startSocialSignIn({ service: 'google', loginStyle: 'redirect' }, {})
  address = new URL('/', ORIGIN)
  await import('../web/app/imports/api/client/signin-return.js?copy=home')
  assert.equal(address.href, `${ORIGIN}/`)
  // a page with no key goes there and back as it was
  address = new URL('/canvas/abc?page=2', ORIGIN)
  startSocialSignIn({ service: 'google', loginStyle: 'redirect' }, {})
  assert.equal(asked.at(-1).redirectUrl, `${ORIGIN}/canvas/abc?page=2`)
})

test('the address is whole before the router, and any page that was not signing in keeps its own', async () => {
  // in the entry itself, before the first modules it warms and the app (boot-slices.test.mjs)
  const boot = read('client/boot.js')
  const back = boot.indexOf("require('../imports/api/client/signin-return')")
  assert.ok(back > 0)
  for (const later of ["require('../imports/api/client/boot-slices.mjs')", "require('../imports/api/client/boot-warm.mjs')", "require('./main.jsx')"]) assert.ok(back < boot.indexOf(later), later)
  address = new URL('/canvas/abc', ORIGIN)
  await import('../web/app/imports/api/client/signin-return.js?copy=plain')
  assert.equal(address.href, `${ORIGIN}/canvas/abc`)
  assert.match(read('imports/api/client/signOut.js'), /forgetPlace\(window\.sessionStorage\)/, 'signing out forgets it')
})

// A /new#brief link's words run at once only when the load came from one of our own MARKETING pages (never an app
// address, which serves other people's slates), or the app itself asked for them with a one-time mark; from anywhere
// else, or with no referrer, they wait in the box — and a waiting slate, once its talk has begun, does not refill the
// box on a reload. Pure rules (from-our-pages.mjs, start-interview.mjs). (crash-reviewer FIX FIRST, 2026-12-24.)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fromOurPages, markOwnBrief, takeOwnBrief, OUR_ORIGINS } from '../web/app/imports/api/common/from-our-pages.mjs'
import { briefForBox } from '../web/app/imports/api/common/start-interview.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const APP = 'https://app.slatebox.com'

test('our own marketing pages run the brief at once; no app address is among them', () => {
  for (const origin of OUR_ORIGINS) assert.equal(fromOurPages(`${origin}/plans/`, {}), true, origin)
  // a deep path on our docs still counts (origin only)
  assert.equal(fromOurPages('https://docs.slatebox.com/developers/mcp/?x=1#y', {}), true)
  // the app's own origins are NOT trusted senders: a note on a stranger's slate can link to /new#brief=…
  assert.ok(!OUR_ORIGINS.includes(APP) && !OUR_ORIGINS.includes('https://test.slatebox.com'))
  assert.equal(fromOurPages(`${APP}/canvas/abc`, { own: [APP] }), false, 'app.slatebox.com is never a trusted sender')
  assert.equal(fromOurPages('https://test.slatebox.com/canvas/abc', {}), false, 'test.slatebox.com either')
})

test('the app NEVER trusts its own address as a sender, cloud or self-hosted', () => {
  // same-origin on a self-hosted install: a slate's own page is not a trusted sender
  assert.equal(fromOurPages('https://my-company.internal/canvas/abc', { own: ['https://my-company.internal'] }), false)
  assert.equal(fromOurPages(`${APP}/new`, { own: [APP] }), false)
})

test('a self-hosted server trusts its own MARKETING address, never any of its app addresses', () => {
  const sites = ['https://wiki.acme.test', 'https://acme.test/'] // marketingOrigin-style
  const own = ['https://app.acme.test'] // window.location.origin
  assert.equal(fromOurPages('https://wiki.acme.test/handbook', { sites, own }), true)
  assert.equal(fromOurPages('https://acme.test/start', { sites, own }), true)
  // the key crash-reviewer case: an install reached by TWO names — its app address (baseUrl) and a slatebox.team tunnel.
  // The page is open at the tunnel, so `own` (window.location.origin) is the tunnel; baseUrl is the app's OTHER address.
  // baseUrl rides in `own`, never in `sites`, so the app's own slates page is not trusted even from the tunnel session.
  assert.equal(
    fromOurPages('https://slates.acme.test/canvas/abc', { sites: [], own: ['https://acme.slatebox.team', 'https://slates.acme.test'] }),
    false,
    'neither app address — current origin nor baseUrl — is ever a trusted sender',
  )
  // and a marketing site mistakenly equal to an app address is dropped
  assert.equal(fromOurPages('https://app.acme.test/canvas/x', { sites: ['https://app.acme.test', ...sites], own }), false, 'a site equal to an own address is dropped')
})

test('anywhere else, a look-alike, http, or no referrer waits in the box', () => {
  assert.equal(fromOurPages('https://evil.example/x', {}), false)
  assert.equal(fromOurPages('https://slatebox.com.evil.example/x', {}), false, 'a look-alike host is not ours')
  assert.equal(fromOurPages('http://slatebox.com/x', {}), false, 'http is a different origin from https')
  for (const none of ['', null, undefined, 'not a url', 'mailto:x@y.z']) assert.equal(fromOurPages(none, {}), false, String(none))
  assert.equal(fromOurPages('', { own: ['https://app.acme.test'], sites: [] }), false, 'a chat/app that strips the referrer')
})

test('broken own or sites never throws and never widens the set', () => {
  assert.equal(fromOurPages('https://evil.example/x', { own: ['not a url', null], sites: ['also bad', null] }), false)
  assert.equal(fromOurPages('https://slatebox.com/x', { own: [] }), true, 'our canonical origins stand with no own addresses')
})

test('the own-brief mark is one-time and belongs to exactly its words', () => {
  const box = new Map()
  const storage = { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) }
  markOwnBrief('Make a plan for the bake sale', storage)
  assert.equal(takeOwnBrief('Make a plan for the bake sale', storage), true, 'matches its own words once')
  assert.equal(takeOwnBrief('Make a plan for the bake sale', storage), false, 'and is gone after one read')
  // a stale mark never runs a different brief, and clears itself
  markOwnBrief('my own words', storage)
  assert.equal(takeOwnBrief('a stranger\'s words', storage), false, 'the mark does not match other words')
  assert.equal(box.has('slatebox.ownBrief'), false, 'and it is removed, so it cannot be replayed')
  // storage that throws never throws out of here (a locked-down browser): the caller still navigates/opens
  const broken = { getItem() { throw new Error('x') }, setItem() { throw new Error('x') }, removeItem() { throw new Error('x') } }
  assert.doesNotThrow(() => markOwnBrief('x', broken))
  assert.equal(takeOwnBrief('x', broken), false)
  // and with no storage at all (no window), it is silent, not a throw
  assert.doesNotThrow(() => markOwnBrief('x'))
  assert.equal(takeOwnBrief('x'), false)
})

test('a waiting slate shows the brief in the box only before its talk has begun (briefForBox)', () => {
  const brief = 'Plan the school fair'
  // waits + no turns yet: the words sit in the box for one click
  assert.equal(briefForBox({ brief, waits: true, turns: [] }), brief, 'first visit: in the box')
  // waits + the talk already has turns (sent, or went on): EMPTY, so a reload cannot refill and double-send
  assert.equal(briefForBox({ brief, waits: true, turns: [{ role: 'user', content: brief }] }), '', 'after it was sent: empty')
  // runs at once (not waits): never prefilled — the words go as the first turn
  assert.equal(briefForBox({ brief, waits: false, turns: [] }), '', 'auto-run: empty box')
  // no brief at all
  assert.equal(briefForBox({ brief: '', waits: true, turns: [] }), '', 'no brief: empty')
  assert.equal(briefForBox({}), '', 'nothing given: empty')
})

test('the decision is made once at the link, not in the panel; the panel seeds the box only before the talk begins', () => {
  const panel = read('imports/ui/components/start/StartTalkPanel.jsx')
  assert.doesNotMatch(panel, /fromOurPages|LANDING/, 'the panel no longer looks at the referrer')
  assert.match(panel, /const autoRun = !startTalk\?\.waits/, 'it reads the frozen decision')
  assert.match(panel, /useStartTalk\(\{ shareId, brief: autoRun \? brief : '', onBuilt/, 'the brief auto-sends only when autoRun')
  // the box is seeded from briefForBox (waits AND no turns yet), not from a bare `waits` test that a reload would retrigger
  assert.match(panel, /useState\(\(\) => briefForBox\(\{ brief, waits: Boolean\(startTalk\?\.waits\), turns: readTalk\(shareId\) \}\)\)/, 'seeded only before the talk begins')
  assert.ok(panel.indexOf('autoRun &&') < panel.indexOf('<ChatTurn who="you">{brief}'), 'the sent-preview shows only when it ran at once')

  const open = read('imports/ui/pages/NewCreativeSlate.jsx')
  // OpenBriefTalk decides waits once: the app's own mark OR a trusted referrer; the app's OWN addresses go in `own`
  assert.match(open, /const waits = !\(takeOwnBrief\(words\) \|\| fromOurPages\(LANDING\.referrer, \{/)
  assert.match(open, /sites: \[Meteor\.settings\?\.public\?\.marketingOrigin\]\.filter\(Boolean\)/, 'only marketingOrigin is a trusted marketing site')
  assert.match(open, /own: \[window\.location\.origin, Meteor\.settings\?\.public\?\.baseUrl\]\.filter\(Boolean\)/, 'the current origin AND baseUrl are own addresses, never trusted')
  assert.match(open, /firstSlate\.open, \{ text: words, via: 'brief', requestId: id, waits \}/, 'and rides to the server')

  const server = read('server/methods/first-slate.js')
  assert.match(server, /waits: Match\.Optional\(Boolean\)/, 'the server takes waits')
  assert.match(server, /startTalk: \{ brief, state: 'talk', v: 1, \.\.\.\(answer\.via === 'brief' && answer\.waits \? \{ waits: true \} : \{\}\) \}/, 'and stores it only for a brief link')

  const workshop = read('imports/ui/components/workshop/WorkshopConversation.jsx')
  // storage is read inside markOwnBrief's own try, so a blocked store never stops onNewSlate from opening the slate
  assert.match(workshop, /markOwnBrief\(String\(say\)\.trim\(\)\)/, 'the app\'s own onNewSlate marks the words it opens')
})

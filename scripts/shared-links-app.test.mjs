// The app's own side of shared links: the words of a link (link-view.mjs), Ask Slatebox's Links card (links-card.mjs),
// and the screens they stand in: Share, Export, the Shared links page and the address that opens Export.
// Run: node --import ./scripts/one-engine.mjs --test scripts/shared-links-app.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createConversation } from './chat-transcripts/share-present-harness.mjs'
import { matchSharePresent } from '../web/app/imports/api/common/chat-intents/share-present.mjs'
import { openCard } from '../web/app/imports/api/common/chat-intents/share-present-cards.mjs'
import { MAX_ROWS } from '../web/app/imports/api/common/chat-intents/links-card.mjs'
import { LINK_CARD_WORDS as WORDS, aboutLink, addressesOf, hasDeck, openedWords, opensWords, partsFor, partsWords } from '../web/app/imports/api/common/shared-links/link-view.mjs'
import { sharedLinksOn } from '../web/app/imports/api/common/shared-links/flag.mjs'
import { linkSummary, linksFor } from '../web/app/server/shared-links/handover.mjs'
import { guestFrom } from '../web/app/imports/api/common/guest-from.mjs'
import { createLinkCheck } from '../web/app/server/common/link-guests.mjs'
import { createChatActionRunner } from '../web/app/server/chat-actions/run.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const ID = 'Ab3dEf6hIj9kLm2nOp5qRs8t'
const ON = { rooms: true, live: true, places: true, links: true }
/** What links.get answers (the real shape: handover.mjs), for a slate with this link. */
function answer({ forms = null, deck = false, invite = false, canShare = true, outdated = false, copy = false, opens = 0 } = {}) {
  const row = forms && { _id: ID, version: 1, forms, copy, in3d: false, endsAt: null, createdAt: '2026-12-20T10:00:00Z', updatedAt: '2026-12-21T10:00:00Z', madeBy: { kind: 'agent', name: 'Claude' }, opens }
  return {
    ...linksFor({ origin: 'https://app.example', slate: { shareId: 'share1', name: 'Login', isPublic: false }, link: row, outdated, hasDeck: deck, canShare, invite: invite ? { url: 'https://app.example/canvas/INVITE' } : null }),
    canShare, link: row && linkSummary(row, { outdated }),
  }
}
const chat = (answers, here = ON) => createConversation({ here, answers })
const labels = (card, row) => card.buttons.filter((b) => b.row === row).map((b) => b.label)

test('the words of a link: what it opens, how often, who shared it', () => {
  assert.equal(partsWords(['present', 'view', 'png']), 'Page, PNG and Presentation')
  assert.equal(partsWords(['view']), 'Page')
  assert.equal(opensWords(['pptx', 'view', 'svg']), 'a page, an SVG and a PowerPoint file')
  assert.deepEqual([0, 1, 1200].map(openedWords), ['Not opened yet', 'Opened once', 'Opened 1,200 times'])
  assert.equal(aboutLink(answer({ forms: ['view'], opens: 2 }).link, { timeZone: 'UTC' }), 'Shared by Claude on December 21, 2026 · Opened 2 times')
  assert.equal(aboutLink({ madeBy: { kind: 'person', name: 'Ana' }, opens: null, endsAt: '2027-01-02T00:00:00Z' }), 'Shared in Slatebox · Works until January 2, 2027')
})

test('its addresses are the shared ones only, a picture by the address that shows it', () => {
  const rows = addressesOf(answer({ forms: ['view', 'png', 'pdf'], deck: true, invite: true }))
  assert.deepEqual(rows.map((row) => [row.form, row.url]), [
    ['view', `https://app.example/s/${ID}`], ['png', `https://app.example/s/${ID}/diagram.png`], ['pdf', `https://app.example/s/${ID}/diagram.pdf`]])
  assert.deepEqual(addressesOf(answer({ deck: true, invite: true })), [], 'nothing is shared')
})

test('Presentation and PowerPoint are offered only where there is a presentation', () => {
  assert.equal(hasDeck(answer({})), false)
  assert.deepEqual(partsFor(answer({})).map(([form]) => form), ['png', 'svg', 'pdf'])
  assert.deepEqual(partsFor(answer({ deck: true })).map(([form]) => form), ['png', 'svg', 'pdf', 'present', 'pptx'])
})

test('off on the server is off in the app', () => {
  assert.equal(sharedLinksOn({ public: {} }), true)
  assert.equal(sharedLinksOn({ sharedLinks: { enabled: false } }), false)
  assert.equal(sharedLinksOn({ public: { sharedLinksOff: true } }), false)
  assert.match(app('server/shared-links/meteor.js'), /if \(!on\(\)\) \(Meteor\.settings\.public \|\|= \{\}\)\.sharedLinksOff = true/)
  assert.equal(matchSharePresent('give me a picture link', { ...ON, links: false }), null)
})

const SAID = {
  'links.share': ['give me a picture link', 'PNG link', 'can you give me the SVG link?', 'I need a PDF link', 'get me a presentation link', 'give me a 3D presentation link', 'a link to the picture', 'give me a link to the PNG',
    'make a public link', 'create a link anyone can open', 'give me a link that works without an account', 'share a picture link for my team', 'give me a picture link to this diagram', 'give me a link to this diagram as a picture', 'PowerPoint link', 'update the link', 'please make a link for anyone'],
  'links.turnOff': ['turn that link off', 'turn off that link', 'turn off the link', 'turn the public link off', 'revoke the public link', 'delete the picture link', 'please switch off the shared link', 'disable the presentation link'],
  'links.list': ['what have I shared', 'What have I shared?', 'show my shared links', 'which links are on', 'what did I share so far', 'shared links'],
  'links.get': ['give me the links', 'show me all the links', 'what links does this slate have', 'give me all my links to this slate'],
}
test('every way of asking reaches its card; the invitation link and drawings keep their own', () => {
  for (const [intent, phrasings] of Object.entries(SAID)) for (const words of phrasings) assert.equal(matchSharePresent(words, ON)?.intent ?? null, intent, `"${words}"`)
  const others = { 'share.viewLink': ['make a view link', 'create an edit link', 'get me a share link'], 'share.copyLink': ['copy the link', 'give me the link'], 'share.revoke': ['revoke the link', 'withdraw the invite link', 'turn off the invite link'], 'share.private': ['make it private', 'stop sharing'], 'present.create': ['make a presentation', 'create a deck'] }
  for (const [intent, phrasings] of Object.entries(others)) for (const words of phrasings) assert.equal(matchSharePresent(words, ON)?.intent ?? null, intent, `"${words}"`)
  for (const words of ['add a link between the login box and the image box', 'draw a picture linking the two teams', 'link the PNG export box to the queue', 'make a diagram of how links are shared', 'create a link to the picture note', 'what have I shared with Ana about pricing', 'change the image link on this note to example.com'])
    assert.equal(matchSharePresent(words, ON), null, `"${words}"`)
})

test('"give me a picture link": reads first, says who can open it, and shares only on the press, no more than was asked', async () => {
  const talk = chat({ 'links.get': answer({ canShare: true }), 'links.share': ({ forms }) => answer({ forms }) })
  const card = await talk.say('give me a picture link')
  assert.deepEqual(talk.actions(), ['links.get'], 'nothing is shared before a press')
  assert.match(card.words, /Anyone with the link sees the slate as it is now, without an account/)
  assert.match(card.words, /It opens a page and a PNG\./)
  const ready = await talk.press('create')
  assert.deepEqual(talk.calls[1], { actionId: 'links.share', input: { shareId: 'share1', forms: ['view', 'png'] } })
  assert.deepEqual(ready.data.rows.map((row) => row.id), ['png', 'view'], 'the picture first')
  assert.equal(ready.buttons.find((b) => b.primary).id, 'copy:png')
  assert.equal((await talk.press('copy:png')).words, 'PNG link copied.')
  assert.deepEqual(talk.calls.at(-1), { client: 'copy', args: { text: `https://app.example/s/${ID}/diagram.png` } })
})

test('a link that is on and lacks the picture is added to; nothing it had is lost', async () => {
  const talk = chat({ 'links.get': answer({ forms: ['view', 'pdf'] }), 'links.share': ({ forms }) => answer({ forms }) })
  const card = await talk.say('give me the SVG link')
  assert.match(card.words, /It has no SVG yet/)
  assert.equal(card.buttons.find((b) => b.primary).label, 'Add SVG')
  await talk.press('add')
  assert.deepEqual(talk.calls[1].input, { shareId: 'share1', forms: ['view', 'pdf', 'svg'] })
})

test('a presentation link without a presentation says how to get one; 3D is asked of the server', async () => {
  const none = await chat({ 'links.get': answer({}) }).say('give me a presentation link')
  assert.match(none.words, /no presentation yet/)
  assert.deepEqual(none.buttons, [])
  const deep = chat({ 'links.get': answer({ deck: true }), 'links.share': answer({ forms: ['view', 'present'], deck: true }) })
  await deep.say('give me a 3D presentation link')
  await deep.press('create')
  assert.deepEqual(deep.calls[1].input, { shareId: 'share1', forms: ['view', 'present'], in3d: true })
})

test('the card says what the files of a link leave out', async () => {
  const left = 'Effects such as shadows, glows and blur are left out (1 note).'
  const on = answer({ forms: ['view', 'png'] })
  const talk = chat({ 'links.get': { ...on, link: { ...on.link, leftOut: [left] } } })
  assert.ok((await talk.say('give me the links')).words.endsWith(left))
})

test('a slate changed since: the card says so and offers Update link, which keeps what the link opens', async () => {
  const talk = chat({ 'links.get': answer({ forms: ['view', 'png'], outdated: true }), 'links.share': answer({ forms: ['view', 'png'] }) })
  const card = await talk.say('give me the links')
  assert.match(card.words, /changed since/)
  await talk.press('update')
  assert.deepEqual(talk.calls[1].input, { shareId: 'share1' })
})

test('somebody who may not share is told who can; a failed read says why', async () => {
  const card = await chat({ 'links.get': answer({ canShare: false }) }).say('make a public link')
  assert.equal(card.words, WORDS.mayNot)
  assert.deepEqual(card.buttons, [])
  const failed = await chat({ 'links.get': Object.assign(new Error('x'), { reason: 'Create an account to do this.' }) }).say('make a public link')
  assert.equal(failed.error, 'Create an account to do this.')
})

test('"turn that link off": asks once more, then turns off the link for anyone, and names the invitation link when there is one', async () => {
  const talk = chat({ 'links.get': answer({ forms: ['view', 'png'], invite: true }), 'links.turnOff': { off: true, linkId: ID }, 'slates.revokeInvite': { revoked: true } })
  const card = await talk.say('turn that link off')
  assert.match(card.words, /invitation link too/)
  await talk.press('off')
  assert.deepEqual(talk.actions(), ['links.get'], 'not before the yes')
  const done = await talk.press('yes')
  assert.deepEqual(talk.calls.at(-1), { actionId: 'links.turnOff', input: { linkId: ID } })
  assert.match(done.words, /is turned off/)
  assert.equal(done.done, true)
  const none = await chat({ 'links.get': answer({}) }).say('turn off the link')
  assert.equal(none.words, 'The link for anyone is not on.')
  const invited = await chat({ 'links.get': answer({ invite: true }) }).say('turn off the link')
  assert.deepEqual(invited.buttons.map((b) => b.id), ['withdraw', 'cancel'])
})

const listed = (n) => Array.from({ length: n }, (_, i) => ({ linkId: i ? `${ID}${i}` : 'p_deck1', kind: i ? 'link' : 'presentation', shareId: `s${i}`, name: `Slate ${i}`, url: `https://app.example/s/${i}`, forms: ['view'], opens: i, madeBy: { kind: 'person', name: null }, updatedAt: '2026-12-21T10:00:00Z' }))
test('"what have I shared": each link and published presentation, each with Copy and Turn off', async () => {
  const talk = chat({ 'links.list': { links: listed(3) }, 'links.turnOff': ({ linkId }) => ({ off: true, linkId }) })
  const card = await talk.say('what have I shared')
  assert.deepEqual(card.data.rows.map((row) => row.name), ['Slate 0', 'Slate 1', 'Slate 2'])
  assert.deepEqual(labels(card, 'p_deck1'), ['Copy', 'Turn off'])
  await talk.press('off:p_deck1')
  const left = await talk.press('yes')
  assert.deepEqual(talk.calls.at(-1), { actionId: 'links.turnOff', input: { linkId: 'p_deck1' } })
  assert.deepEqual(left.data.rows.map((row) => row.name), ['Slate 1', 'Slate 2'])
  assert.equal(left.words, 'The link to Slate 0 is turned off.')
  const many = await chat({ 'links.list': { links: listed(20) } }).say('what have I shared')
  assert.equal(many.data.rows.length, MAX_ROWS)
  assert.match(many.words, /The newest 6 of 20/)
  assert.equal(many.buttons.at(-1).href, '/shared-links')
  assert.equal((await chat({ 'links.list': { links: [] } }).say('what have I shared')).done, true)
})

test('words that are not the person\'s own never read or share as the card opens', () => {
  const card = openCard(matchSharePresent('give me a picture link', ON), { shareId: 'share1', typed: false })
  assert.equal(card.autoRun, null)
  assert.equal(card.buttons[0].label, 'Show the links')
})

test('withdrawing the invitation never says "private again" while the link for anyone is on', async () => {
  const revoke = { id: 'slates.revokeInvite', kind: 'write', idempotency: 'required', principals: ['person', 'agent'], scope: 'slates:share' }
  const registry = { get: () => revoke, run: async () => ({ body: { shareId: 'share1', revoked: true } }) }
  const runner = (invite, link) => createChatActionRunner({ registry, allowed: ['slates.revokeInvite'], scopes: [], currentInvite: async () => invite, sharedLinkOn: async () => link, newKey: () => 'chat-1' })
  const talk = (invite, link) => chat({ 'slates.revokeInvite': (input) => runner(invite, link)({ user: { _id: 'u' }, actionId: 'slates.revokeInvite', input }), 'links.turnOff': { off: true, linkId: ID } })
  for (const words of ['make it private', 'revoke the link']) {
    const both = talk({ inviteId: 'i' }, ID)
    await both.say(words)
    await both.press('confirm')
    const card = await both.press('yes')
    assert.doesNotMatch(card.words, /private again/)
    assert.match(card.words, /Its link for anyone is still on/)
    await both.press('off')
    await both.press('yes')
    assert.deepEqual(both.calls.at(-1), { actionId: 'links.turnOff', input: { linkId: ID } })
  }
  const only = talk(null, ID)
  await only.say('revoke the link')
  await only.press('confirm')
  assert.match((await only.press('yes')).words, /no invitation link\. Its link for anyone is still on/)
  const neither = talk({ inviteId: 'i' }, null)
  await neither.say('make it private')
  await neither.press('confirm')
  assert.equal((await neither.press('yes')).words, 'The link is withdrawn. The slate is private again.')
})

test('a class that copies from one link gets in as from any other shared link, while that link offers a copy', async () => {
  assert.deepEqual(guestFrom({ pathname: `/s/${ID}/copy` }), { kind: 'shared', id: ID })
  for (const pathname of [`/s/${ID}`, `/s/${ID}/present`, '/s//copy']) assert.equal(guestFrom({ pathname }), null, pathname)
  const no = async () => null
  const opens = createLinkCheck({ slate: no, gate: no, project: no, library: no, shared: async (id) => id === ID })
  assert.equal(await opens({ kind: 'shared', id: ID }), true)
  assert.equal(await opens({ kind: 'shared', id: 'another' }), false)
  assert.match(app('server/methods/link-guest.js'), /opened\.state === 'on' && sharedLinks\.copyOf\(opened\)/)
})

test('the screens: Share and Export hold the same block, the page is in the account menu, ?download= opens Export', () => {
  const share = app('imports/ui/components/slate/SlateSharing.jsx')
  assert.match(share, /<LinkForAnyone key=\{linkTurn\} shareId=\{slate\.shareId\}/)
  // one way to make a slate private, wherever it is pressed (goPrivate.jsx; shared-links-share-window.test.mjs presses it)
  for (const screen of [share, app('imports/ui/components/SlateMenu.jsx')]) assert.match(screen, /await goPrivate\(\{/)
  assert.match(app('imports/ui/components/slate/SlateExport.jsx'), /onPngLink=\{\(\) => setLinkTo\('png'\)\}/)
  assert.match(app('imports/ui/components/AccountMenu.jsx'), /!guest && sharedLinksHere\(\) && <MenuItem onClick=\{go\(\(\) => navigate\('\/shared-links'\)\)\}/)
  assert.match(app('imports/ui/SBRoutes.jsx'), /path="\/shared-links" element=\{<PrivateRoute><SharedLinks \/><\/PrivateRoute>\}/)
  const toolbar = app('imports/ui/components/CanvasToolbar.jsx')
  assert.match(toolbar, /\['png', 'svg', 'pdf', 'pptx'\]\.find\(\(format\) => format === search\.get\('download'\)\)/)
  assert.match(toolbar, /rest\.delete\('download'\)/)
})

test("a shared link's player asks one thing, at every width", () => {
  assert.match(app('imports/ui/pages/SharedPresent.jsx'), /copyLabel=\{VIEWER_COPY_WORDS\.copy\} oneAsk/)
  assert.match(app('imports/ui/components/PresentPublishedSlate.jsx'), /one=\{phone \|\| \(oneAsk && Boolean\(copyTo\) && 'small'\)\}/)
  // the one chip says what it does: the library's "Copy this", or the words it was given
  assert.match(app('imports/ui/components/MadeWithSlatebox.jsx'), /copyLabel === COPY_THIS \? MADE_WITH_COPY_TEXT : `Made with Slatebox · \$\{copyLabel\}`/)
})

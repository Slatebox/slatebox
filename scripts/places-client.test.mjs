// Agent places in the browser (slice 1, U3 + U4): the entries a place shows, the words its rows and card
// say, the card's steps (nothing leaves Slatebox before Approve; It may see is never chosen for the
// person), the place hosts in the Present menu and Export > Save to, and the app's screens naming no
// vendor (which agents show is data from the server).
// Run with the enterprise resolver: node --import ./scripts/enterprise-resolve.mjs --test scripts/places-client.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  cardLines, cardOfRun, firstStep, landsWords, LABEL_MAX, nextStep, placeEntries, readEntry, resultOfRun, rowHint,
} from '../enterprise/client/places/place-model.mjs'
import { GALLERY, NATIVE_CARDS } from '../enterprise/common/gallery.mjs'

const root = new URL('..', import.meta.url).pathname
const read = (path) => readFileSync(join(root, path), 'utf8')

const gamma = { entryId: 'gamma:gamma-deck', place: 'present.menu', label: 'Make a Gamma version', icon: 'gamma', agentId: 'gamma', state: 'ready', costWords: 'Uses your Gamma credits', sendsWords: 'The text of 14 notes on this slate as they read now (3,210 characters).', lands: ['link-note'], then: 'present-step' }

// ---------- entries ----------

test('an entry reads the same from the spec shape and the first wire shape; anything without an id, place or label is dropped', () => {
  const a = readEntry(gamma)
  assert.equal(a.id, 'gamma:gamma-deck')
  assert.equal(a.state, 'ready')
  assert.equal(a.cost, 'Uses your Gamma credits')
  assert.deepEqual(a.lands, ['link-note'])
  const b = readEntry({ id: 'gamma:gamma-deck', place: 'present.menu', label: 'Make a Gamma version', icon: 'gamma', agentId: 'gamma', needsSee: true, cost: 'Uses your Gamma credits', lands: 'link-note' })
  assert.equal(b.state, 'needs-see')
  assert.deepEqual(b.lands, ['link-note'])
  assert.equal(readEntry({ id: 'x', place: 'present.menu', label: 'X', needsConnect: true }).state, 'connect')
  assert.equal(readEntry({ id: 'x', place: 'present.menu' }), null)
  assert.equal(readEntry({ label: 'x', place: 'present.menu' }), null)
  assert.equal(readEntry(null), null)
  assert.equal(readEntry({ ...gamma, label: 'a'.repeat(80) }).label.length, LABEL_MAX)
  assert.equal(readEntry({ ...gamma, oneClick: 'yes' }).oneClick, false, 'one click only when the server says true')
})

test('a place shows its own ready entries first, then the ones that ask what they may see; connect and paused rows wait for their slices', () => {
  const list = [
    { ...gamma, entryId: 'a', state: 'invite' },
    { ...gamma, entryId: 'b', state: 'needs-see' },
    { ...gamma, entryId: 'c', state: 'ready' },
    { ...gamma, entryId: 'd', state: 'connect' },
    { ...gamma, entryId: 'e', state: 'paused' },
    { ...gamma, entryId: 'f', place: 'export.saveTo' },
    { ...gamma, entryId: 'g', state: 'ready' },
    { junk: true },
  ]
  assert.deepEqual(placeEntries(list, 'present.menu').map((e) => e.id), ['c', 'g', 'b', 'a'])
  assert.deepEqual(placeEntries(list, 'export.saveTo').map((e) => e.id), ['f'])
  assert.deepEqual(placeEntries(null, 'present.menu'), [])
})

test('a row says what it costs; a card says what it sends, what it costs and where it lands', () => {
  const e = readEntry(gamma)
  assert.equal(rowHint(e), 'Uses your Gamma credits')
  assert.equal(rowHint(readEntry({ ...gamma, costWords: '', state: 'needs-see' })), 'Asks what it may see first')
  assert.equal(landsWords(e), 'A linked note beside the slate, which you can add as a step.')
  assert.equal(landsWords(readEntry({ ...gamma, then: null, lands: ['file'] })), 'A file in your account there, with its link here.')
  const lines = cardLines(e, { preview: { title: 'Q1 plan', body: 'x'.repeat(3210) } })
  assert.deepEqual(lines.map((l) => l.key), ['sends', 'cost', 'lands'])
  assert.match(lines[0].text, /^The text of 14 notes/)
  assert.match(lines[0].text, /Title: "Q1 plan"$/)
  // With no server words, the card counts what it sends from the card itself.
  const own = cardLines(readEntry({ ...gamma, sendsWords: '' }), { preview: { body: 'x'.repeat(3210) } })
  assert.match(own[0].text, /3,210 characters/)
})

// ---------- the card's steps ----------

test('needs-see: the card asks first, never chooses for the person, and asks for the card only once a choice is made', () => {
  let s = firstStep(readEntry({ ...gamma, state: 'needs-see' }))
  assert.deepEqual(s, { step: 'see', sees: null })
  s = nextStep(s, { type: 'allow' })
  assert.equal(s.step, 'see', 'Let it see does nothing until something is chosen')
  s = nextStep(s, { type: 'choose', sees: 'everything' })
  assert.equal(s.sees, null, 'only selection or slate')
  s = nextStep(s, { type: 'choose', sees: 'slate' })
  s = nextStep(s, { type: 'allow' })
  assert.deepEqual(s, { step: 'making', sees: 'slate' })
  assert.deepEqual(firstStep(readEntry({ ...gamma, state: 'invite' })), { step: 'see', sees: null })
  assert.deepEqual(firstStep(readEntry(gamma)), { step: 'making' })
})

test('a waiting card waits: only Approve sends; the card read again moves it to done, failed or declined', () => {
  const card = { cardId: 'c1', state: 'waiting', preview: {} }
  let s = nextStep({ step: 'making' }, { type: 'carded', card })
  assert.equal(s.step, 'card')
  assert.equal(nextStep({ step: 'making' }, { type: 'approve' }).step, 'making', 'nothing to approve before the card exists')
  s = nextStep(s, { type: 'approve' })
  assert.equal(s.step, 'sending')
  assert.equal(nextStep(s, { type: 'card', card: { ...card, state: 'running' } }).step, 'sending')
  assert.equal(nextStep(s, { type: 'card', card: { ...card, state: 'done', following: true } }).step, 'sending', 'a deck still being made is not done')
  assert.equal(nextStep(s, { type: 'card', card: { ...card, state: 'done', link: 'https://gamma.app/docs/x', nodeId: 'n1' } }).step, 'done')
  const failed = nextStep(s, { type: 'card', card: { ...card, state: 'failed', error: 'No credits left.' } })
  assert.equal(failed.step, 'failed')
  assert.equal(failed.message, 'No credits left.')
  assert.equal(nextStep(s, { type: 'card', card: { ...card, state: 'unclear' } }).step, 'failed')
  assert.equal(nextStep({ step: 'card', card }, { type: 'decline' }).step, 'declined')
  assert.equal(nextStep({ step: 'done' }, { type: 'added', step: 4 }).stepNumber, 4)
})

test('a run answers with a card (like ask_invited_agent) or, for the person\'s own one-click save, a result with an https link only', () => {
  assert.equal(cardOfRun({ cards: [{ cardId: 'c1', state: 'waiting' }] }).cardId, 'c1')
  assert.equal(cardOfRun({ cardId: 'c2' }).state, 'waiting')
  assert.equal(cardOfRun({ result: { link: 'https://x' } }), null)
  assert.equal(resultOfRun({ cards: [{ cardId: 'c1' }] }), null)
  assert.equal(resultOfRun({ result: { link: 'https://drive.google.com/file/d/1/view' } }).link, 'https://drive.google.com/file/d/1/view')
  assert.equal(resultOfRun({ webViewLink: 'https://drive.google.com/file/d/1/view' }).link, 'https://drive.google.com/file/d/1/view')
  assert.equal(resultOfRun({ result: { link: 'javascript:alert(1)' } }).link, null)
  assert.equal(resultOfRun({ link: 'http://plain' }).link, null)
})

// ---------- the hosts and the renderer ----------

test('the Present menu spreads the place\'s rows into its own items, under "Make with an agent", and opens each row\'s card beside the Present button', () => {
  const toolbar = read('web/app/imports/ui/components/CanvasToolbar.jsx')
  assert.match(toolbar, /const placeItems = usePlaceItems\('present\.menu', \{ enabled: Boolean\(route && slate && !overlayKind && user && !user\.isAnonymous\), shareId: route \}\)/)
  const items = toolbar.slice(toolbar.indexOf('const presentItems = ['), toolbar.indexOf('].filter(Boolean)', toolbar.indexOf('const presentItems = [')))
  assert.match(items, /\.\.\.placeItems\.items,/)
  assert.match(toolbar, /item\.run\(presentAnchor\.current\)/)
  assert.match(toolbar, /\{PLACE_GROUP_HEADING\}<\/ListSubheader>/)
  assert.match(toolbar, /\{placeItems\.view\}/)
  const hook = read('web/app/imports/ui/common/usePlaceItems.jsx')
  assert.match(hook, /export const PLACE_GROUP_HEADING = 'Make with an agent'/)
  assert.match(hook, /<EnterpriseSlot name=\{`place\.\$\{place\}`\} variant="items" onItems=\{onItems\} \{\.\.\.props\} \/>/)
})

test('Export > Save to is the place\'s host; the vendor-named slot is gone; the enterprise code fills both places with the one renderer', () => {
  const exportDialog = read('web/app/imports/ui/components/slate/SlateExport.jsx')
  assert.match(exportDialog, /<EnterpriseSlot name="place\.export\.saveTo" variant="card" shareId=\{slate\?\.shareId\} draw=\{draw\} \/>/)
  for (const file of uiFiles()) assert.doesNotMatch(read(file), /slate\.export\.google/, file)
  const index = read('enterprise/client/index.jsx')
  assert.match(index, /api\.fill\('place\.present\.menu', PresentMenuPlace\)/)
  assert.match(index, /api\.fill\('place\.export\.saveTo', SaveToPlace\)/)
  assert.doesNotMatch(index, /slate\.export\.google/)
  assert.match(index, /const PresentMenuPlace = \(props\) => <PlaceEntries place="present\.menu" \{\.\.\.props\} \/>/)
  assert.match(index, /const SaveToPlace = \(props\) => <PlaceEntries place="export\.saveTo" \{\.\.\.props\} \/>/)
})

test('clicking an entry never sends anything by itself: it opens the card; only the person\'s own one-click save runs on the click', () => {
  const entries = read('enterprise/client/places/PlaceEntries.jsx')
  const pick = entries.slice(entries.indexOf('const pick = '), entries.indexOf('// The host\'s menu rows'))
  assert.match(pick, /if \(entry\.oneClick && entry\.state === 'ready'\) return oneClick\(entry, format \?\? entry\.formats\[0\]\)\n\s+setOpen\(\{ entry, anchorEl \}\)/)
  const card = read('enterprise/client/places/PlaceCard.jsx')
  // approve is called in one place: the Approve button's handler.
  assert.equal(card.match(/placesApi\.approve\(/g).length, 1)
  assert.match(card, /const approve = act\(async \(\) => \{\n\s+dispatch\(\{ type: 'approve' \}\)\n\s+const card = await placesApi\.approve\(state\.card\.cardId\)/)
  assert.match(card, /<Button variant="contained" disabled=\{!state\.sees\} data-place-allow=""/)
  assert.match(card, /\{mayApprove && <Button variant="contained" disabled=\{busy\} data-place-approve="" onClick=\{approve\}>Approve and make<\/Button>\}/)
})

test('every places server call goes through one module (places-api.js), and a finished card lands through one replaceable function', () => {
  const dir = join(root, 'enterprise/client')
  const files = walk(dir).filter((f) => /\.(m?js|jsx)$/.test(f))
  const calling = files.filter((f) => /['"]places\.[a-zA-Z]+['"]/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(root.length))
  assert.deepEqual(calling, ['enterprise/client/places/places-api.js'])
  const api = read('enterprise/client/places/places-api.js')
  assert.match(api, /export function landResult\(card\)/)
  assert.equal(read('enterprise/client/places/PlaceCard.jsx').match(/landResult\(/g).length, 1)
})

// ---------- no vendor names in the app's screens ----------

const GENERIC = new Set(['make', 'box', 'neon', 'linear', 'v0'])
const vendors = () => {
  const words = new Set()
  for (const card of [...GALLERY, ...NATIVE_CARDS]) {
    if (card.name && !GENERIC.has(card.name.toLowerCase())) words.add(card.name)
    const first = String(card.name || '').split(/[\s,.]+/)[0]
    if (first.length > 3 && !GENERIC.has(first.toLowerCase())) words.add(first)
  }
  return [...words]
}
const ids = () => [...GALLERY, ...NATIVE_CARDS].map((card) => card.id)
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function assertNoVendor(source, where) {
  for (const id of ids()) assert.doesNotMatch(source, new RegExp(`['"\`]${escape(id)}['"\`]`), `${where} names vendor id ${id}`)
  for (const name of vendors()) assert.doesNotMatch(source, new RegExp(`\\b${escape(name)}\\b`), `${where} names ${name}`)
}

test('lint: the app\'s place hosts (Present menu, Export > Save to) name no vendor; which agents show is data', () => {
  assert.ok(ids().includes('gamma') && ids().includes('googledrive'))
  assert.ok(vendors().includes('Gamma') && vendors().includes('Google'))
  for (const file of ['web/app/imports/ui/common/usePlaceItems.jsx', 'web/app/imports/ui/components/slate/SlateExport.jsx', 'web/app/imports/ui/components/slate/ExportCards.jsx', 'web/app/imports/ui/components/slate/ExportCard.jsx']) assertNoVendor(read(file), file)
  const toolbar = read('web/app/imports/ui/components/CanvasToolbar.jsx')
  const items = toolbar.slice(toolbar.indexOf('const presentItems = ['), toolbar.indexOf('const menuItem ='))
  const menu = toolbar.slice(toolbar.indexOf('<HeaderMenu label="Present"'), toolbar.indexOf('{placeItems.view}'))
  assert.ok(items.length > 100 && menu.length > 100)
  assertNoVendor(items, 'Present menu items')
  assertNoVendor(menu, 'Present menu')
  // Every place slot the app leaves is named by place, never by vendor.
  for (const file of uiFiles()) {
    for (const [, name] of read(file).matchAll(/name=\{?[`'"]place\.([^`'"]+)[`'"]/g)) assertNoVendor(`'${name}'`, `${file} place.${name}`)
  }
})

test('the mutation the lint is for: a vendor named in a place host is caught', () => {
  assert.throws(() => assertNoVendor("{ key: 'deck', label: 'Make a Gamma version' }", 'probe'))
  assert.throws(() => assertNoVendor("<EnterpriseSlot name=\"slate.export\" vendor='googledrive' />", 'probe'))
  assert.doesNotThrow(() => assertNoVendor("{ key: 'here', label: 'Present on this screen' }", 'probe'))
})

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}
function uiFiles() {
  return walk(join(root, 'web/app/imports/ui')).filter((f) => /\.(m?js|jsx)$/.test(f)).map((f) => f.slice(root.length))
}

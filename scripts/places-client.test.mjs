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
  cardLines, cardOfRun, connectHref, doneWords, firstStep, landsWords, LABEL_MAX, nextStep, placeEntries, readEntry, resultOfRun, resumeEntryOf, resumeTokenOf, rowHint, rowLabel,
  showHiddenLabel, slateResumeHref, withoutResumeEntry, listStep, slateNotReady, NOT_READY_TRIES, NOT_READY_WAIT_MS, placeClick,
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

test('a place shows its own ready entries first, then the ones that ask what they may see, then one Connect row per agent; paused rows wait for their slice', () => {
  const list = [
    { ...gamma, entryId: 'a', state: 'invite' },
    { ...gamma, entryId: 'b', state: 'needs-see' },
    { ...gamma, entryId: 'c', state: 'ready' },
    { ...gamma, entryId: 'd', state: 'connect' },
    { ...gamma, entryId: 'e', state: 'paused' },
    { ...gamma, entryId: 'f', place: 'export.saveTo' },
    { ...gamma, entryId: 'g', state: 'ready' },
    { ...gamma, entryId: 'h', state: 'connect' },
    { ...gamma, entryId: 'i', state: 'connect', cardId: 'pitch', system: 'Pitch' },
    { junk: true },
  ]
  assert.deepEqual(placeEntries(list, 'present.menu').map((e) => e.id), ['c', 'g', 'b', 'a', 'd', 'i'], 'one Connect row per agent (d and h are both Gamma\'s)')
  assert.deepEqual(placeEntries(list, 'export.saveTo').map((e) => e.id), ['f'])
  assert.deepEqual(placeEntries(null, 'present.menu'), [])
})

test('a row says what it costs; a card says what it sends, what it costs and where it lands', () => {
  const e = readEntry(gamma)
  assert.equal(rowHint(e), 'Uses your Gamma credits')
  assert.equal(rowHint(readEntry({ ...gamma, costWords: '', state: 'needs-see' })), 'Asks what it may see first')
  assert.equal(landsWords(e), 'A linked note beside the slate, which you can add as a step.')
  // a gamma lands as itself, shown in place (gamma-embed): its system and verb name it, from the entry's data
  const embedded = readEntry({ ...gamma, system: 'Gamma', verb: 'deck', lands: ['embed-note'] })
  assert.equal(landsWords(embedded), 'An embedded Gamma deck on this slate, which you can add as a step.')
  assert.equal(landsWords(readEntry({ ...gamma, system: 'Gamma', verb: 'doc', lands: ['embed-note'], then: null })), 'An embedded Gamma doc on this slate.')
  assert.equal(landsWords(readEntry({ ...gamma, system: '', lands: ['embed-note'], then: null })), 'A note on the slate showing it in place.')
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

test('a finished card says where the result is, and "in a new tab" only when this page opened one', () => {
  const link = 'https://gamma.app/docs/x'
  assert.equal(doneWords({ lands: ['embed-note'] }, { nodeId: 'n1', link }), 'Made. It is on the slate.')
  assert.equal(doneWords({ lands: ['link-note'] }, { nodeId: 'n1', link }), 'Made. It is on the slate as a linked note.')
  assert.equal(doneWords({ lands: ['link-note'] }, { nodeId: null, link }), 'Done. Open it below.')
  assert.equal(doneWords({ lands: ['file'] }, { nodeId: null, link, opened: true }), 'Done. It is open in a new tab.')
  assert.equal(doneWords({ lands: ['file'] }, {}), 'Done.')
  assert.equal(doneWords({ lands: ['file'] }, { link, opened: true }, 'Saved to Drive.'), 'Saved to Drive.')
})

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
  const stopped = nextStep(s, { type: 'card', card: { ...card, state: 'done', stopped: 'Look for it in Gamma.' } })
  assert.deepEqual([stopped.step, stopped.message], ['failed', 'Look for it in Gamma.'], 'nor is one Slatebox stopped waiting for')
  assert.equal(nextStep({ step: 'making' }, { type: 'carded', card: { ...card, state: 'done', following: true } }).step, 'sending', 'started without asking: it is still being made')
  assert.equal(nextStep({ step: 'making' }, { type: 'carded', card: { ...card, state: 'done', link: 'https://gamma.app/docs/x' } }).step, 'done')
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
  // a phone's Present menu leaves the place rows out (phone-create: agents' cards are larger-screen tools); a desk spreads them
  assert.match(items, /\.\.\.\(desk \? placeItems\.items : \[\]\),/)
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
  // what a click does is placeClick's (place-model.mjs): oneClick only for the person's own ready one-click save
  assert.match(pick, /if \(click === 'oneClick'\) return oneClick\(entry, format \?\? entry\.formats\[0\]\)\n\s+setOpen\(\{ entry, anchorEl \}\)/)
  assert.equal(placeClick({ state: 'ready', oneClick: true, formats: [] }), 'oneClick')
  assert.equal(placeClick({ state: 'needs-see', oneClick: true, formats: [] }), 'card')
  assert.equal(placeClick({ state: 'ready', label: 'Make a Gamma version' }), 'card')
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
  for (const file of ['web/app/imports/ui/common/usePlaceItems.jsx', 'web/app/imports/ui/components/slate/placeDraw.js', 'web/app/imports/ui/components/slate/SlateExport.jsx', 'web/app/imports/ui/components/slate/ExportCards.jsx', 'web/app/imports/ui/components/slate/ExportCard.jsx']) assertNoVendor(read(file), file)
  // slice 3's hosts and the generic list (+ menu dock, the note bar, Library, the import dialog's own lines)
  for (const file of ['web/app/imports/ui/components/stylebar/MoreMenu.jsx', 'web/app/imports/ui/components/stylebar/PicturePanel.jsx', 'enterprise/client/places/PlaceList.jsx']) assertNoVendor(read(file), file)
  const dock = read('web/app/imports/ui/components/library/BoardsRows.jsx')
  const dockPlaces = dock.slice(dock.indexOf('// Agent places (import.from)'), dock.indexOf('// On the dock\'s dark panel')) + read('web/app/imports/ui/components/library/PlaceDockRows.jsx')
  assert.ok(dockPlaces.length > 200)
  assertNoVendor(dockPlaces, '+ menu Import rows')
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

// ---------- slice 1 integration: the server's entries, Connect rows, own-account actions (U5) ----------

const drive = { entryId: 'googledrive.drive', place: 'export.saveTo', cardId: 'googledrive', system: 'Google Drive', label: 'Google Drive', icon: 'googledrive', state: 'ready', runs: 'action', action: 'google.saveToDrive', oneClick: true, sendsWords: 'This slate, as the file you pick', lands: 'file', formats: ['png', 'pdf', 'slate'], client: 'render' }
const docs = { ...drive, entryId: 'googledrive.gdocs', label: 'Google Docs', action: 'google.exportDoc', oneClick: undefined, formats: undefined }

test('the server\'s entry shape reads whole: how it runs, the action it names (checked), one click only when the server says so', () => {
  const d = readEntry(drive)
  assert.deepEqual([d.id, d.runs, d.action, d.oneClick, d.cardId, d.system], ['googledrive.drive', 'action', 'google.saveToDrive', true, 'googledrive', 'Google Drive'])
  const g = readEntry(docs)
  assert.deepEqual([g.runs, g.action, g.oneClick], ['action', 'google.exportDoc', false])
  assert.equal(readEntry({ ...docs, action: 'Meteor.call("x")' }).action, null, 'an action id is checked before the browser calls it')
  assert.equal(readEntry({ ...gamma, runs: 'anything' }).runs, 'card', 'unknown: it waits on a card')
})

test('an own-account action that is not the one-click save shows its card here first; Approve runs it, Decline sends nothing', () => {
  const g = readEntry(docs)
  let s = firstStep(g)
  assert.deepEqual(s, { step: 'card', local: true })
  assert.equal(landsWords(g), 'A file in your own account there, opened in a new tab.')
  assert.deepEqual(cardLines(g).map((l) => l.key), ['sends', 'lands'])
  s = nextStep(s, { type: 'approve' })
  assert.equal(s.step, 'sending')
  assert.equal(nextStep(s, { type: 'result', result: { link: 'https://docs.google.com/document/d/x/edit' } }).step, 'done')
  assert.equal(nextStep(firstStep(g), { type: 'decline' }).step, 'declined')
  // a card entry (Gamma) still asks the server first, and its Approve waits for the server's card
  assert.deepEqual(firstStep(readEntry(gamma)), { step: 'making' })
  assert.equal(nextStep({ step: 'card' }, { type: 'approve' }).step, 'card', 'no server card, nothing to approve')
  const card = read('enterprise/client/places/PlaceCard.jsx')
  const local = card.slice(card.indexOf('const runLocal = '), card.indexOf('const decline = '))
  assert.match(local, /placesApi\.runAction\(running, \{ shareId, args: extra \}\)/)
  assert.match(card, /if \(!state\.local\) await placesApi\.decline\(state\.card\.cardId\)/)
})

test('Connect rows: "Connect Gamma", what it would offer, its Integrations page in a new tab with a way back; hidden on the server, for the person', () => {
  const c = readEntry({ ...gamma, state: 'connect', cardId: 'gamma', system: 'Gamma' })
  assert.equal(rowLabel(c), 'Connect Gamma')
  assert.equal(rowHint(c), 'Not connected yet')
  assert.equal(rowLabel(readEntry(gamma)), 'Make a Gamma version')
  // no tab: /integrations picks its opening tab (fix/integrations-default-tab); open= opens the tile's sheet
  assert.equal(connectHref(c), '/integrations?open=gamma')
  assert.equal(connectHref(readEntry({ ...drive, state: 'connect' })), '/integrations?open=google', 'the Drive card is the Google tile')
  // slice 2: the way back rides on the address, and a hidden row is the server's (every device), not this browser's
  const token = 'A'.repeat(43)
  assert.equal(connectHref(c, token), `/integrations?open=gamma&resume=${token}`)
  const entries = read('enterprise/client/places/PlaceEntries.jsx')
  assert.match(entries, /if \(click === 'connect'\) return connect\(entry\)/)
  assert.equal(placeClick({ ...c, state: 'connect' }), 'connect')
  assert.match(entries, /placesApi\.resumeStart\(\{ shareId, entryId: entry\.id \}\)/)
  assert.match(entries, /await placesApi\.hide\(entry\.id\)/)
  assert.doesNotMatch(entries, /localStorage/, 'nothing about Connect rows is kept in the browser')
  assert.match(read('enterprise/client/places/places-api.js'), /call\('places\.list', \{ shareId, place, discover: true \}\)/)
})

// ---------- slice 2 (U6): Connect resumes into the card; hide, Undo and Show hidden ----------

test('the way back: Integrations reads only a well-formed token, the slate only a well-formed entry; the address drops it once opened', () => {
  const token = 'abcDEF012_-'.repeat(4)
  assert.equal(resumeTokenOf(`?open=gamma&resume=${token}`), token)
  for (const bad of ['?resume=short', '?resume=' + 'a'.repeat(65), '?resume=bad%20token' + 'a'.repeat(30), '', '?open=gamma']) assert.equal(resumeTokenOf(bad), null, bad)
  assert.equal(resumeEntryOf('?place-entry=gamma.gamma-deck&place=present.menu'), 'gamma.gamma-deck')
  for (const bad of ['?place-entry=Gamma.x', '?place-entry=../x', '?place-entry=gamma', '?x=1']) assert.equal(resumeEntryOf(bad), null, bad)
  assert.equal(slateResumeHref({ shareId: 'abc123', entryId: 'gamma.gamma-doc', place: 'export.saveTo' }), '/canvas/abc123?place-entry=gamma.gamma-doc&place=export.saveTo')
  assert.equal(slateResumeHref({ shareId: 'a/b', entryId: 'gamma.gamma-deck' }), '/canvas/a%2Fb?place-entry=gamma.gamma-deck')
  assert.equal(withoutResumeEntry('/canvas/abc?place-entry=gamma.gamma-deck&z=1#n'), '/canvas/abc?z=1#n')
  assert.equal(showHiddenLabel(0), '')
  assert.equal(showHiddenLabel(2), 'Show 2 hidden')
})

test('Connect opens a tab inside the click, then sends it to Integrations with the way back (or without, when refused); Integrations takes it once connected', () => {
  const entries = read('enterprise/client/places/PlaceEntries.jsx')
  // opened inside the click (a tab opened after waiting is blocked as a pop-up), the app's steps page, never blank
  const connect = entries.slice(entries.indexOf('async function connect('), entries.indexOf('  const changed ='))
  assert.ok(connect.indexOf('openExportWindow(') < connect.indexOf('await '), 'the tab opens inside the click')
  assert.match(connect, /href = connectHref\(entry, back\?\.token\)/)
  assert.match(connect, /\} catch \{\n\s+\/\/ no way back[^\n]*\n\s+href = connectHref\(entry\)/)
  // on to Integrations on this origin (http on a local or self-hosted server too), never the https-only export path
  assert.match(connect, /if \(tab\) \{\n\s+tab\.goHere\(href, /)
  // the slate opens into the card: the Present menu's renderer is the one host, for any place
  assert.match(entries, /useResume\(\{ shareId, host: variant === 'items' && place === 'present\.menu'/)
  assert.match(entries, /if \(entry && entry\.state !== 'connect' && !unsetRow\(entry\)\) onOpen\(entry\)/)
  const page = read('enterprise/client/IntegrationsPage.jsx')
  assert.match(page, /const backToken = resumeTokenOf\(location\.search\)/)
  assert.match(page, /if \(!backToken \|\| goingBack\.current \|\| sheetTile\?\.status !== 'connected'\) return/)
  assert.match(page, /placesApi\.resumeTake\(backToken\)\n\s+\.then\(\(back\) => window\.location\.assign\(slateResumeHref\(back\)\)\)/)
  assert.match(page, /data-integrations-way-back=""/)
})

test('hide: gone from the person\'s menus at once, with Undo; Show hidden brings a place\'s rows back, in the Present menu and in Save to', () => {
  const entries = read('enterprise/client/places/PlaceEntries.jsx')
  assert.match(entries, /action: \{ label: 'Undo', run: \(\) => placesApi\.restore\(\{ entryId: entry\.id \}\)/)
  assert.match(entries, /const showHidden = \(\) => placesApi\.restore\(\{ place \}\)/)
  assert.match(entries, /label: showHiddenLabel\(hidden\)/)
  // Restated (2026-12-04): Send to's list is SaveToList.jsx; Show hidden sits under Connect more (or alone).
  assert.match(read('enterprise/client/places/SaveToList.jsx'), /data-place-show-hidden=""/)
  assert.match(entries, /onPick=\{pick\} onHide=\{hide\} onShowHidden=\{showHidden\}/)
  // a Save to with only hidden rows still offers Show hidden; with nothing at all, nothing is drawn
  assert.match(entries, /if \(!entries\.length && !hidden\) return card \|\| null/)
  const api = read('enterprise/client/places/places-api.js')
  for (const name of ['places.hide', 'places.restore', 'places.resumeStart', 'places.resumeTake']) assert.ok(api.includes(`call('${name}'`), name)
})

test('the one-click save and an own-account card call the entry\'s own action; a card entry never does', async () => {
  const api = read('enterprise/client/places/places-api.js')
  assert.match(api, /if \(entry\?\.runs !== 'action' \|\| !entry\.action\) return Promise\.reject/)
  assert.match(read('enterprise/client/places/PlaceEntries.jsx'), /placesApi\.runAction\(entry, \{ shareId, args: extra \}\)/)
  assert.match(api, /addAsStep\(\{ shareId, nodeId \}\) \{\n\s+return call\('places\.addStep', \{ shareId, nodeId \}\)/)
})

test('Google Slides: the Send to card asks for an editable copy or exact pictures, says what each sends, and runs that one\'s action', async () => {
  const { chosenEntry, clickSteps, plainArgs, slidesChoices } = await import('../enterprise/client/places/place-model.mjs')
  const raw = { entryId: 'googledrive.gslides', place: 'export.saveTo', label: 'Google Slides', system: 'Google Drive', cardId: 'googledrive', state: 'ready', runs: 'action', action: 'google.exportSlides', client: 'render', lands: 'file', formats: ['slides'], sendsWords: 'A picture of each step of this slate\'s presentation, with its titles' }
  const entry = readEntry(raw)
  assert.deepEqual(slidesChoices(entry).map((c) => [c.value, c.label.split(':')[0]]), [['editable', 'Editable'], ['pictures', 'Exact pictures']])
  const editable = chosenEntry(entry, 'editable')
  assert.deepEqual(clickSteps(editable), ['google.exportEditableSlides'], 'made on the server: nothing is drawn here')
  assert.deepEqual(plainArgs(editable), {}, 'the slate is all it takes')
  const sends = (e) => cardLines(e).find((l) => l.key === 'sends').text
  assert.match(sends(editable), /each note a shape with its words/)
  assert.match(sends(editable), /Lines are not attached to their notes/)
  assert.deepEqual(clickSteps(chosenEntry(entry, 'pictures')), ['render', 'google.exportSlides'])
  assert.match(sends(chosenEntry(entry, 'pictures')), /A picture of each step/)
  // the Present menu makes its presentation: no question; no other entry has one
  assert.deepEqual(slidesChoices(readEntry({ ...raw, place: 'present.menu' })), [])
  const docs = readEntry({ ...raw, entryId: 'googledrive.gdocs', action: 'google.exportDoc' })
  assert.deepEqual(slidesChoices(docs), [])
  assert.equal(chosenEntry(docs, 'editable'), docs)
  const card = read('enterprise/client/places/PlaceCard.jsx')
  assert.match(card, /placesApi\.runAction\(running, \{ shareId, args: extra \}\)/)
  assert.match(card, /cardLines\(chosenEntry\(entry, choice\), state\.card\)/)
  assert.match(read('enterprise/client/places/place-clients.js'), /if \(entry\.action === 'google\.exportSlides'\) return slidesChoices\(entry\)/)
})

test('GoogleExport and its vendor-named slot are gone; Drive, Docs and Slides draw what they take through the one render hook', async () => {
  assert.doesNotMatch(read('enterprise/client/GoogleIntegration.jsx'), /GoogleExport|slate\.export\.google|data-google-save-drive/)
  for (const file of walk(join(root, 'enterprise/client'))) assert.doesNotMatch(readFileSync(file, 'utf8'), /slate\.export\.google|GoogleExport/, file)
  const hooks = read('enterprise/client/places/place-clients.js')
  // the render hook draws through the host's drawing; what each action takes is place-model.mjs renderArgs (pure:
  // Ask Slatebox's chat transcripts run the same function)
  assert.match(hooks, /registerPlaceClient\('render', \(entry, \{ format, draw, choice \}\) => renderArgs\(entry, \{ format, choice, draw: \(f\) => drawn\(draw, f\) \}\)\)/)
  const render = read('enterprise/client/places/place-model.mjs')
  assert.match(render, /if \(entry\.action === 'google\.exportDoc'\) return \{ image: await draw\('png'\),/)
  assert.match(render, /if \(entry\.action === 'google\.exportSlides'\) return \{ slides: await draw\('slides'\) \}/)
  assert.match(render, /if \(!format \|\| format === 'slate' \|\| format === 'slatebox'\) return \{ format: 'slatebox' \}/)
  // "Update this Doc" stays: the Docs card asks new or update when a Doc was made from this slate before
  assert.match(render, /\.\.\.\(choice === 'update' && \{ update: true \}\)/)
  assert.match(hooks, /Meteor\.callAsync\('google\.lastDoc', \{ shareId \}\)/)
  assert.match(read('enterprise/client/places/PlaceCard.jsx'), /const running = chosenEntry\(entry, choice\)\n\s+const extra = await clientArgs\(running, \{ \.\.\.context, choice, \.\.\.\(formatChoices\.length && \{ format \}\) \}\)/)
  // The Present menu has no dialog of its own: the renderer draws from the slate on the page.
  assert.match(read('enterprise/client/places/PlaceEntries.jsx'), /draw: draw \|\| placeDrawer\(\{ slate: \(\) => window\.slate, shareId/)
  const drawer = read('web/app/imports/ui/components/slate/placeDraw.js')
  assert.match(drawer, /if \(format === 'slides'\)/)
  assertNoVendor(drawer, 'placeDraw.js')
})

test('Connect opens Integrations on this origin (http too) with its own words; a blocked tab leaves the slate open with a link', () => {
  const src = readFileSync(new URL('../enterprise/client/places/PlaceEntries.jsx', import.meta.url), 'utf8')
  const connect = src.slice(src.indexOf('async function connect(entry)'), src.indexOf('const changed ='))
  assert.match(connect, /tab\.goHere\(href, \{ failed: 'Integrations could not be opened in this tab\.'/)
  assert.doesNotMatch(connect, /tab\.go\(/, 'not the https-only result path')
  assert.doesNotMatch(connect, /window\.location\.(assign|replace|href)/, 'the slate is never sent away')
  assert.match(connect, /action: \{ label: 'Open Integrations', run: \(\) => \{ window\.open\(href, '_blank', 'noopener'\) \} \}/)
  assert.doesNotMatch(connect, /\bAI\b/)
})

test('Hide on a menu row closes the menu, so its Undo message can be reached', () => {
  const toolbar = read('web/app/imports/ui/components/CanvasToolbar.jsx')
  assert.match(toolbar, /onClick=\{\(e\) => \{ e\.stopPropagation\(\); close\(\); item\.dismiss\(\) \}\}/)
})

// ---------- a brand-new slate: not ready yet ----------

test('a new slate before its first save: "Slate not found" is not ready yet, never an error, never kept; asked again until it answers', () => {
  // the server's refusal for a slate not saved yet (404 not_found), as DDP hands it over
  assert.equal(slateNotReady({ error: 'not_found', reason: 'Slate not found or unavailable.' }), true)
  assert.equal(slateNotReady({ error: 404 }), true)
  // any other refusal is not "not ready": it takes the usual path
  for (const error of [{ error: 'forbidden' }, { error: 403 }, { error: 'too-many-requests' }, new Error('network'), null]) assert.equal(slateNotReady(error), false)
  // not ready: nothing replaces what shows, and the list is asked again shortly
  const first = listStep({ entries: [], hidden: 0, notReady: true }, 0)
  assert.equal(first.set, null)
  assert.equal(first.retryInMs, NOT_READY_WAIT_MS)
  // a few times, then it stops asking (a slate that never appears is not polled forever)
  assert.equal(listStep({ notReady: true }, NOT_READY_TRIES - 1).retryInMs, NOT_READY_WAIT_MS)
  assert.equal(listStep({ notReady: true }, NOT_READY_TRIES).retryInMs, null)
  assert.equal(listStep({ notReady: true }, NOT_READY_TRIES).set, null)
  // once saved: the answer is kept as before, nothing more is asked
  const saved = listStep({ entries: [gamma], hidden: 2 }, 3)
  assert.deepEqual(saved.set, { entries: [gamma], hidden: 2 })
  assert.equal(saved.retryInMs, null)
  // another failure (the api's empty answer, as before): shown as empty, not retried as "not ready"
  assert.deepEqual(listStep({ entries: [], hidden: 0 }, 0), { set: { entries: [], hidden: 0 }, retryInMs: null })
})

test('the browser asks places.list again for a not-ready slate and never shows an error for it', () => {
  const api = read('enterprise/client/places/places-api.js')
  assert.match(api, /if \(slateNotReady\(error\)\) return \{ entries: \[\], hidden: 0, notReady: true \}/)
  const host = read('enterprise/client/places/PlaceEntries.jsx')
  assert.match(host, /const step = listStep\(answer, notReady\.current\)/)
  assert.match(host, /if \(step\.set\) setList\(/, 'a not-ready answer keeps what shows')
  assert.match(host, /setTimeout\(\(\) => \{ if \(live\) setTick\(\(n\) => n \+ 1\) \}, step\.retryInMs\)/)
  assert.match(host, /clearTimeout\(again\)/, 'no retry after the menu closes')
  // the list host never turns a list answer into an error message
  const usePlaceList = host.slice(host.indexOf('function usePlaceList'), host.indexOf('function useOneClick'))
  assert.doesNotMatch(usePlaceList, /severity|errorText|say\(/)
})

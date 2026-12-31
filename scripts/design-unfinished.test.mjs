// A design about to be handed on that still says "Your name or group" where a name goes, or keeps a place for a photo that is not
// there: one sentence for both (web/app/imports/api/common/design/unfinished.mjs), at Download, Send and Publish, and in the
// answer of an agent's export. What the person wrote themselves is never called a stand-in.
import './fixtures/studio-on.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadContent } from 'slateboxjs/design'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { drawnAsPlan, typedPrice, withTheirPrices } from '../web/app/imports/api/common/design/price.mjs'
import { samplesLeft, standInsOn } from '../web/app/imports/api/common/design/samples.mjs'
import { unfinishedOn, unfinishedSeen, unfinishedWords } from '../web/app/imports/api/common/design/unfinished.mjs'
import { unfinishedNotice } from '../web/app/server/common/unfinished-notice.mjs'

await loadContent()
const { pageOf } = await import('../web/app/server/design/ready/gallery.mjs')
const { changesOf, printOf } = await import('../web/app/server/design/ready/again.mjs')
const NOW = new Date('2026-12-27T12:00:00Z')
const page = (name, ...parts) => ({ id: name, name, parts }), words = (id, text) => ({ id, slot: 'words', text }), photo = (id) => ({ id, slot: 'picture' })
const says = (pages, alone = true) => { const left = unfinishedOn(pages); return left ? [left.first, unfinishedWords(left, { alone }), unfinishedSeen(left, 'file'), unfinishedSeen(left, 'visitors')] : null }
/** A finished page as a slate holds it. */
const slateOf = ({ notes }) => ({ options: { name: 'Mine' }, nodes: notes.map((note, i) => ({ options: { id: note.ids[0], text: note.text, xPos: note.x ?? 0, yPos: note.y ?? 0, width: note.width, height: note.height,
  ...(i === 0 ? { page: note.style.page } : { pageId: notes[0].ids[0], ...(note.style.design?.slot && { slot: note.style.design.slot }) }) } })) })

test('one sentence: two are named, then how many more; a photo place stands in the same one', () => {
  assert.deepEqual(says([page('A', words('a', 'Your name or group'))]), ['a', '“Your name or group” is still a stand-in.', 'The file says just that.', 'Visitors read just that.'])
  assert.equal(says([page('A', words('a', 'Name'), words('b', 'Your name'))])[1], '“Name” and “Your name” are still stand-ins.')
  assert.equal(says([page('A', ...['Name', 'Your name', 'Job title', '00', 'Month', 'A skill', 'A skill'].map((text, n) => words(`w${n}`, text)))])[1], '“Name”, “Your name” and 3 more are still stand-ins.')
  assert.deepEqual(says([page('Page 1', words('a', 'Name')), page('Page 2', photo('p'))], false), ['a', '“Name” is still a stand-in, and the photo place on page 2 is still empty.', 'The file says just that, with a plain area for the photo.', 'Visitors read just that, and see a plain area for the photo.'])
  assert.deepEqual(says([page('A', photo('p'), photo('q'), words('a', 'Name'))]), ['p', '“Name” is still a stand-in, and 2 photo places are still empty.', 'The file says just that, with plain areas for the photos.', 'Visitors read just that, and see plain areas for the photos.'])
  assert.deepEqual(says([page('A', photo('p'))]), ['p', 'The photo place is still empty.', 'The file has a plain area there.', 'Visitors see a plain area there.'])
})

test('their own words are no stand-in, and neither is a text they put on the page themselves', () => {
  assert.equal(says([page('A', words('a', 'Emma Lindqvist'), words('b', 'Harbor School'))]), null)
  assert.equal(says([page('A', { id: 'a', text: 'Price' }, { id: 'b', text: 'Name', partName: 'Words' })]), null)
  assert.deepEqual(standInsOn([words('a', 'Your name or group, and mine')]), [])
})

test('on a page the agent drew itself, a marked blank is open until it is filled in, and brackets somebody typed are theirs', () => {
  const drawn = (id, text) => ({ id, text, partName: 'Words' })
  for (const text of ['[date]', 'Leistung: [Preis]', '[nombre del plato]', 'Le [jour et heure]', '[preço]']) {
    assert.equal(standInsOn([drawn('a', text)]).length, 1, text)
    assert.equal(standInsOn([{ id: 'a', text }]).length, 0, `${text}, typed there`)
  }
  assert.deepEqual(standInsOn([drawn('a', 'May 9'), drawn('b', 'Row [3]'), drawn('c', 'He "seen [sic] it"')]), [])
  assert.match(says([page('A', drawn('a', '[date]'))])[1], /^“\[date\]” is still a stand-in\.$/)
})

test('a dish of a menu is still open while its price is', () => {
  const ids = (...notes) => standInsOn(notes).map(({ id }) => id)
  assert.deepEqual(ids(words('a', 'Cappuccino'), words('b', '0.00')), ['b'])
  assert.deepEqual(ids(words('a', 'Cappuccino'), words('b', '4.50')), [], 'they sell one')
  // (a menu with the price in the line under the dish)
  assert.deepEqual(ids(words('a', 'With oat milk · 0.00'), words('b', 'With oat milk · 4')), ['a'])
  assert.deepEqual(ids(words('a', '10.00'), words('b', 'Room 00')), [])
  // a figure alone is named only where nothing else is
  assert.equal(says([page('A', words('a', '0.00'), words('b', '0.00'))])[1], '“0.00” is still a stand-in.')
  assert.equal(says([page('A', words('a', '0.00'), words('b', 'Your name'))])[1], '“Your name” is still a stand-in.')
  assert.match(samplesLeft([words('a', '0.00')]).message, /^“0\.00” is a sample\. Say what goes there, or take it off\.$/)
})

/** A menu a design made: a page, and its prices, the ones nobody gave waiting for one. */
const menu = (...prices) => applyPlanToJSON({ options: {}, nodes: [] }, { message: 'A menu', operations: [
  { kind: 'add_nodes', count: 1, ids: ['m'], shape: 'rectangle', text: '', x: 0, y: 0, width: 800, height: 1000, style: { page: { unit: 'px', w: 800, h: 1000, name: 'Menu' } } },
  ...prices.map(([text, waits], i) => ({ kind: 'add_nodes', count: 1, ids: [`p${i}`], shape: 'rectangle', text, x: 600, y: 100 + 60 * i, width: 120, height: 40, style: { design: { page: 'm', part: `Price ${i + 1}`, ...(waits && { slot: 'words' }) } } })),
] }).slate.nodes
const open = (nodes) => standInsOn(nodes.map(({ options }) => options)).map(({ id }) => id)
const run = (nodes, ...operations) => applyPlanToJSON({ options: {}, nodes }, withTheirPrices(nodes, { message: 'x', operations })).slate.nodes
const write = (ids, text, more = {}) => ({ kind: 'update_nodes', target: { ids }, changes: { text, ...more } })

test('a price of 0.00 the person gave is a price: only the one the design filled in still waits', () => {
  assert.deepEqual(open(menu(['0.00', true], ['0.00', false], ['4.50', false])), ['p0'])
  assert.equal(samplesLeft(menu(['0.00', false]).map(({ options }) => options)), null, 'nothing red to fix')
})

test('by chat or from an agent: 0.00 over a price, or over “Price”, is theirs, and every other one waits as before', () => {
  const nodes = menu(['Price', true], ['4.50', true], ['0.00', true], ['Soup · 0.00', true])
  assert.deepEqual(open(run(nodes, write(['p0'], '0.00'))), ['p2', 'p3'])
  assert.deepEqual(open(run(nodes, write(['p1'], '0.00'))), ['p0', 'p2', 'p3'])
  assert.deepEqual(open(run(nodes, write(['p0', 'p2'], '0.00'))), ['p2', 'p3'], 'one of two in the same step')
  assert.deepEqual(open(run(nodes, write(['p3'], 'Stew · 0.00'))), ['p0', 'p2', 'p3'], 'another dish is no price')
  assert.deepEqual(open(run(nodes, write(['p1'], '0.00', { design: { slot: 'words' } }))), ['p0', 'p1', 'p2', 'p3'], 'a design that says it still waits')
  const plan = { message: 'x', operations: [write(['p1'], '5.00')] }
  assert.equal(withTheirPrices(nodes, plan), plan, 'any other plan stays the one it was')
})

test('laid out again by the design: its own 0.00 waits, the one they said does not', () => {
  const nodes = menu(['4.50', true], ['0.00', true]), style = (slot, i) => ({ fontSize: 14, design: { page: 'page', part: `Price ${i}`, ...(slot && { slot }) } })
  const made = (first, second) => [{ kind: 'add_nodes', ids: ['page'], text: '', x: 0, y: 0, width: 800, height: 1000, style: {} }, ...[first, second].map(([text, slot], i) => ({ kind: 'add_nodes', ids: [`p${i}`], text, x: 600, y: 100 + 60 * i, width: 120, height: 40, style: style(slot, i + 1) }))]
  const kept = nodes.map(({ options }) => ({ options: { ...options, id: options.id === 'm' ? 'm' : `m-${options.id}` } }))
  const after = (...ops) => open(run(kept, ...changesOf({ record: { prints: printOf(made(['4.50', 'words'], ['0.00', 'words'])) }, nodes: kept, pageId: 'm', ops: made(...ops) })))
  assert.deepEqual(after(['0.00', 'words'], ['0.00', 'words']), ['m-p0', 'm-p1'])
  assert.deepEqual(after(['0.00', null], ['0.00', 'words']), ['m-p1'])
  assert.deepEqual(after(['4.50', 'words'], ['0.00', null]), [], 'a free dish, said in the conversation')
})

test('by hand: what is typed over a price is theirs, for everybody and before it is saved', () => {
  const typed = (text, { was = '4.50', slot = 'words', plan = false } = {}) => {
    const note = { options: { id: 'a', text, slot } }, told = []
    const slate = { nodes: { one: (id) => (id === 'a' ? note : undefined) }, saveBase: { notes: new Map([['a', { 'options.text': JSON.stringify(was) }]]) },
      collab: { exe: ({ data }) => { for (const [key, value] of Object.entries(data.options)) if (value === null) delete note.options[key] }, send: (change) => told.push(change) } }
    if (plan) drawnAsPlan(() => typedPrice(slate, { id: 'a', text })); else typedPrice(slate, { id: 'a', text })
    return [standInsOn([note.options]).length, told.length]
  }
  assert.deepEqual(typed('0.00'), [0, 1])
  assert.deepEqual(typed('0.00', { was: '0.00' }), [0, 1], '4.50 and back again before a save')
  assert.deepEqual(typed('Soup · 0.00', { was: 'Soup · 4' }), [0, 1])
  assert.deepEqual(typed('Stew · 0.00', { was: 'Soup · 0.00' }), [1, 0], 'the dish changed, not its price')
  assert.deepEqual(typed('5.00'), [0, 0])
  assert.deepEqual(typed('0.00', { slot: 'picture' }), [0, 0])
  assert.deepEqual(typed('0.00', { plan: true }), [1, 0], 'a plan says it for itself')
  assert.doesNotThrow(() => { typedPrice(null, { id: 'a', text: '0.00' }); typedPrice({}, {}) })
  const code = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  assert.match(code('imports/ui/pages/Canvas.jsx'), /typedPrice\(slate\.current, pkg\.data\)/)
  assert.match(code('imports/api/client/executeSlateOperations.js'), /if \(!replay\) plan = withTheirPrices\(slate\.nodes\?\.allNodes, plan\)[\s\S]*drawnAsPlan\(\(\) => SlateOperations\.applySlateOperations\([^\n]*, plan, slate\.nodes\?\.allNodes\)/)
})

test('the engine tells of a plan\'s words later than it draws the plan: a 0.00 of the design still waits, and one typed meanwhile is theirs', async () => {
  const notes = ['a', 'b'].map((id) => ({ options: { id, text: '0.00', slot: 'words' } })), slate = { nodes: { one: (id) => notes.find(({ options }) => options.id === id) }, saveBase: { notes: new Map(['a', 'b'].map((id) => [id, { 'options.text': '"4.50"' }])) },
    collab: { exe: ({ data }) => { for (const [key, value] of Object.entries(data.options)) if (value === null) delete slate.nodes.one(data.id).options[key] }, send() {} } }
  const told = (id) => typedPrice(slate, { id, text: '0.00' }), waiting = () => notes.filter(({ options }) => options.slot).map(({ options }) => options.id), plan = { operations: [write(['a'], '0.00', { design: { slot: 'words' } })] }
  let applied
  const drawn = drawnAsPlan(() => ({ applied: new Promise((resolve) => { applied = resolve }) }), plan)
  await null
  told('a'); told('b')
  assert.deepEqual(waiting(), ['a'], 'the design\'s own waits, the one typed on another note does not')
  applied(); await drawn.applied; await null
  told('a')
  assert.deepEqual(waiting(), [], 'and once the plan is through, what is typed there is theirs')
  // a price row the design adds: its words stand beside its ids, and nothing of it was saved before
  const row = { options: { id: 'c', text: '0.00', slot: 'words' } }
  notes.push(row)
  const adding = drawnAsPlan(() => ({ applied: new Promise((resolve) => { applied = resolve }) }), { operations: [{ kind: 'add_nodes', count: 1, ids: ['c'], shape: 'rectangle', text: '0.00', x: 0, y: 0, width: 80, height: 30, style: { design: { page: 'm', part: 'Price 3', slot: 'words' } } }] })
  await null
  told('c')
  assert.deepEqual(waiting(), ['c'], 'a price the design adds waits too')
  applied(); await adding.applied; await null
  row.options.text = '4.50'; row.options.text = '0.00'; told('c')
  assert.deepEqual(waiting(), [])
  // the page in another size: its notes are copied, and a copy's words are those of the note it is made from
  const copy = { options: { id: 'd', text: '0.00', slot: 'words' } }, given = { options: { id: 'e', text: '4.50', slot: 'words' } }
  notes.push(copy, given)
  const from = [{ options: { id: 'x', text: '0.00', slot: 'words' } }, { options: { id: 'y', text: '4.50', slot: 'words' } }]
  const copying = drawnAsPlan(() => ({ applied: new Promise((resolve) => { applied = resolve }) }), { operations: [{ kind: 'duplicate_nodes', target: { ids: ['y', 'x'] }, ids: ['d', 'e'], offset: { x: 900, y: 0 } }] }, from)
  await null
  told('d'); told('e')
  assert.deepEqual(waiting(), ['d'], 'the copied 0.00 waits, one typed over a copied price is theirs')
  applied(); await copying.applied; await null
  told('d')
  assert.deepEqual(waiting(), [])
  // a plan that could not be drawn leaves nothing behind
  notes[0].options.slot = 'words'
  assert.throws(() => drawnAsPlan(() => { throw new Error('no') }, plan), /no/)
  told('a')
  assert.deepEqual(waiting(), [])
})

test('the same as long as nothing of it changes', () => {
  const state = (...parts) => unfinishedOn([page('A', ...parts)]).state
  assert.equal(state(words('a', 'Name'), words('z', 'Emma')), state(words('a', 'Name'), words('z', 'Mia')), 'their own words may change')
  assert.notEqual(state(words('a', 'Name'), words('b', 'Price')), state(words('a', 'Name')))
  assert.notEqual(state(words('a', 'Name')), state(words('a', 'Name'), photo('p')))
})

test('a finished page that nobody has filled in says so in an export, by the page\'s own list; one with its facts does not', async () => {
  const bare = await pageOf({ template: 'business/big-shapes', now: NOW }), left = unfinishedNotice(slateOf(bare))
  assert.equal(left.length, 1)
  assert.match(left[0], /^“.+ are still stand-ins.*\. The file says just that/)
  assert.deepEqual(unfinishedNotice({ nodes: [{ options: { id: 'n', text: 'Name' } }] }), [], 'a slate without a design')
  assert.deepEqual(unfinishedNotice({}), [])
})

test('an agent\'s export answers with it, after whatever else the file leaves out', async () => {
  const { deliverExport } = await import('../web/app/server/actions/slate-export.mjs')
  const slate = { ...slateOf(await pageOf({ template: 'business/big-shapes', now: NOW })), shareId: 's1' }
  const deps = { appOrigin: () => 'https://app.example.com', exportFiles: { put: async () => ({ ticket: 't', expiresAt: '2026-12-27T12:15:00Z' }) } }
  const made = { fileName: 'a.pdf', bytes: Buffer.from('x'), pages: 1, warnings: ['Something else.'] }
  const { warnings } = await deliverExport({ tokenId: 'k' }, deps, slate, made, 'pdf')
  assert.deepEqual(warnings, ['Something else.', ...unfinishedNotice(slate)])
  assert.deepEqual((await deliverExport({ tokenId: 'k' }, deps, { shareId: 's2', nodes: [], options: {} }, { ...made, warnings: undefined }, 'pdf')).warnings, [])
})

test('every way out asks through the one notice', () => {
  const code = (path) => readFileSync(new URL(`../web/app/imports/ui/components/${path}`, import.meta.url), 'utf8')
  assert.equal(code('design/PageBar.jsx').match(/unfinished\.ask\(pages, /g).length, 2, 'Download, and Send on a phone')
  assert.match(code('design/PageCards.jsx'), /unfinished\.ask\(\[page\], download\)/, 'the chat\'s card, for "print it" too')
  assert.match(code('PresentSlate.jsx'), /publishedAnyway\.has\(left\.state\)/)
})

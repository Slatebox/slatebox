// Whoever only looks at a library presentation is given what a reader of its slate is, by every way it goes out: its page and
// Play, the API, the export, the page's words and data, its share pictures. Its boards are judged as somebody starts there.
// Nothing stored changes, its author and the reviewers have it whole, and so is what is copied.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/library-for-readers.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { makeLibrary } from './library-test-stores.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { contentForReader } from '../web/app/server/library/content-for-reader.mjs'
import { createInfographicOg } from '../web/app/server/library/infographic-og.mjs'
import { createPresentationOg } from '../web/app/server/library/presentation-og.mjs'
import { createSlateOg } from '../web/app/server/library/slate-og.mjs'
import { OUTLINE_FIELDS, itemMainHtml, itemOutline } from '../web/app/server/seo/library-crawl.mjs'
import { libraryItemHead } from '../web/app/server/library/item-meta.mjs'
import { libraryPlayRow } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
const ANSWER = 'Quokka sales tripled after the merger'
const tells = (value) => /quokka|zanzibar|tripled|#c0ffee/i.test(typeof value === 'string' ? value : JSON.stringify(value) ?? '')
const board = (at) => ({
  version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: at }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] },
})
const PLACES = {
  first: (at) => ({ creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: board(at) } } }),
  further: (at) => ({ boards: { b2: { revision: 1, model: { kind: 'workshop', version: 1, workshop: board(at) }, origin: { x: 0, y: 5000 } } } }),
}
const note = (id, text, x, more = {}, associations = []) => ({ options: { id, text, xPos: x, yPos: 0, width: 200, height: 80, backgroundColor: '#aa0000', opacity: 1, vectorPath: 'rectangle', ...more }, relationships: { associations } })
const nodes = () => [note('intro', 'Your turn', 0, {}, [{ childId: 'answer', text: 'zanzibar line' }, { childId: 'two', text: 'plain line' }]), note('two', 'Second', 300),
  note('answer', ANSWER, 600, { backgroundColor: '#c0ffee' }), note('cap', 'So sales tripled after the merger', 900, { styleRole: 'caption' })]
const drawn = (id, text) => `<g data-node-id="${id}"><text>${text}</text></g>`
const steps = [['answer', ANSWER], ['intro', 'Your turn'], ['two', 'Then the second']].map(([id, narrative]) => ({ nodeIds: [id], narrative, headline: narrative, duration: 3000 }))
const deck = (over = {}) => ({
  name: 'Plan', description: `How ${ANSWER}`, showNarrative: true, viewpoints: steps, imageUrl: 'https://files.slatebox.test/files/present_1.png',
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40">${drawn('intro', 'Your turn')}${drawn('two', 'Second')}${drawn('answer', ANSWER)}</svg>`, slateJSON: JSON.stringify({ options: { name: 'Plan' }, nodes: nodes() }), ...over,
})
const record = { v: 2, provenance: { content: { title: 'Plan', kicker: ANSWER, sections: [{ id: 's', kind: 'hero', data: {} }], facts: [] }, look: { styleId: 'plain' } } }
const contentOf = (held, over) => ({ kind: 'presentation', slate: { options: { name: 'Plan' }, nodes: nodes(), ...held }, deck: deck(over) })

// a store that hands out only the fields it is asked for, as MongoDB does
const pick = (value, paths) => {
  if (paths.some((path) => !path.length)) return value
  if (Array.isArray(value)) return value.map((one) => pick(one, paths))
  if (!value || typeof value !== 'object') return undefined
  const out = {}
  for (const key of new Set(paths.map(([first]) => first))) if (value[key] !== undefined) out[key] = pick(value[key], paths.filter(([first]) => first === key).map(([, ...rest]) => rest))
  return out
}
const without = (value, [first, ...rest]) => (value && typeof value === 'object' && first in value ? { ...value, [first]: rest.length ? without(value[first], rest) : undefined } : value)
const narrow = (store) => ({ findOne: async (query, { projection } = {}) => { const row = await store.findOne(query), leaves = Object.entries(projection ?? {}).filter(([, asked]) => asked === 0); return row && leaves.length ? leaves.reduce((left, [key]) => without(left, key.split('.')), row) : row && projection ? pick(row, Object.keys(projection).map((key) => key.split('.'))) : row } })

async function library(content, over = {}) {
  const users = { ada: { name: 'Ada', orgId: 'A' }, mate: { name: 'Mate', orgId: 'A' }, eve: { name: 'Eve', orgId: 'B' }, gus: { isAnonymous: true } }, rows = [], slates = { async findOne() { return null } }
  const lib = makeLibrary({ slates, users, seed: false, saveCore: { create: async ({ row }) => { rows.push(row); return { created: true, revision: 1 } } } })
  const item = { _id: 'talk', slug: 'talk', kind: 'presentation', origin: 'user', authorId: 'ada', authorName: 'Ada', status: 'published', title: 'Plan', summary: 'A plan.', category: 'strategy', license: 'CC-BY-4.0', versionCount: 1, publishedVersion: 1, counts: { copies: 0, adds: 0, forks: 0 }, listing: { indexable: true, visibility: 'public' }, preview: {}, publishedAt: new Date(0), updatedAt: new Date(0), ...over }
  await lib.items.insertOne(item)
  await lib.versions.insertOne({ _id: 'talk:1', itemId: 'talk', n: 1, meta: { title: 'Plan', summary: 'A plan.' }, content, contentHash: 'x' })
  return { lib, item, rows }
}
const who = (userId, kind = 'person') => ({ kind, userId, scopes: ['library:read'] })
const LOOKERS = { 'signed out': null, 'a guest': who('gus', 'guest'), 'another team': who('eve'), 'a teammate of its author': who('mate'), 'an agent': who('eve', 'agent') }

// every way out, as the server and the page make it
async function ways({ lib, item }) {
  const out = {}
  for (const [name, principal] of Object.entries(LOOKERS)) {
    const { version } = await lib.library.get(principal, { itemId: 'talk' })
    out[`library.get, ${name}`] = version.content
    out[`Play, ${name}`] = libraryPlayRow(version.content)
  }
  out['the version asked for by number'] = (await lib.library.get(null, { itemId: 'talk', version: 1 })).version.content
  out['the export'] = (await lib.library.export(null, { kind: item.kind })).items
  assert.equal(out['the export'].length, 1)
  const row = await narrow(lib.versions).findOne({ itemId: 'talk', n: 1 }, { projection: OUTLINE_FIELDS })
  const outline = itemOutline(item, contentForReader(row.content)) // (as seo/meteor.js libraryItemOutline; its use is held below)
  out['the page\'s words'] = itemMainHtml(item, { appOrigin: 'https://app.slatebox.test', outline })
  out['the page\'s head'] = String(libraryItemHead(item, { appOrigin: 'https://app.slatebox.test', siteOrigin: null, outline }))
  const seen = []
  const render = async (svg) => { seen.push(svg); return Buffer.from('png') }
  await (item.format ? createInfographicOg : item.kind === 'presentation' ? createPresentationOg : createSlateOg)({ items: lib.items, versions: narrow(lib.versions), render, faces: {} }).picture('talk')
  assert.equal(seen.length, 1)
  out['the share picture'] = seen[0]
  return out
}

for (const [place, held] of Object.entries(PLACES)) for (const [tried, at] of Object.entries({ 'not answered': 'tray', 'answered by its author': 'yes' })) {
  test(`no way out of a library presentation says a note its ${place} board hides from who starts there (published ${tried})`, async () => {
    const content = contentOf(held(at)), world = await library(content), stored = structuredClone(content)
    for (const [way, got] of Object.entries(await ways(world))) assert.ok(!tells(got), `${way}: ${(typeof got === 'string' ? got : JSON.stringify(got)).match(/.{60}(?:quokka|zanzibar|tripled|#c0ffee)/i)?.[0]}`)
    // the rest of it is there and plays
    const { content: read } = (await world.lib.library.get(null, { itemId: 'talk' })).version
    assert.deepEqual(read.slate.nodes.map((one) => one.options.id), ['intro', 'two'])
    assert.match(JSON.stringify(read.deck.viewpoints), /Your turn.*Then the second/)
    assert.match(read.deck.svg, /Your turn.*Second/)
    assert.equal(read.deck.imageUrl, undefined)
    // its author and the reviewers have it whole, what is stored stays, and a copy is whole (its own board hides the note there)
    for (const userId of ['ada', 'admin']) assert.deepEqual((await world.lib.library.get(who(userId), { itemId: 'talk' })).version.content, stored, userId)
    assert.deepEqual((await world.lib.versions.findOne({ _id: 'talk:1' })).content, stored)
    await world.lib.library.fork(who('eve'), { itemId: 'talk', mode: 'apply' })
    assert.ok(tells(world.rows[0].nodes) && tells(world.lib.decks[0].deck))
  })
}

test('a styled deck, whose slate is kept as text, goes the same way', async () => {
  const direction = { title: 'Plan', steps: steps.map(({ nodeIds, narrative }) => ({ layout: 'group', nodeIds, caption: narrative })) }
  const world = await library(contentOf(PLACES.first('tray'), { direction, style: { id: 'editorial' } }))
  for (const [way, got] of Object.entries(await ways(world))) assert.ok(!tells(got), way)
})

test('an infographic\'s share picture says no word of such a note', async () => {
  for (const origin of ['user', 'builtin']) {
    const content = contentOf(PLACES.first('tray'))
    content.kind = 'slate'; content.slate.options.infographic = record
    const world = await library(content, { kind: 'slate', format: 'infographic', origin })
    for (const [way, got] of Object.entries(await ways(world))) assert.ok(!tells(got), `${origin}, ${way}`)
  }
})

// The words of a picture are drawn as outlines, so no search finds them in it: what a note says that must stay out is said in
// other words of another length, in another color, and the picture is the same to the letter.
test('a link picture shows what a reader of the item is given', async () => {
  const drawnOf = async (content, over) => {
    const { lib } = await library(content, over), seen = []
    const make = over?.format ? createInfographicOg : over?.kind ? createSlateOg : createPresentationOg
    await make({ items: lib.items, versions: narrow(lib.versions), render: async (svg) => { seen.push(svg); return Buffer.from('png') } }).picture('talk')
    return seen[0]
  }
  const seen = (content, id) => content.slate.nodes.find((one) => one.options.id === id).options
  const shapes = { presentation: undefined, slate: { kind: 'slate' }, infographic: { kind: 'slate', format: 'infographic' } }
  for (const [kind, over] of Object.entries(shapes)) for (const held of [PLACES.first('tray'), PLACES.further('yes')]) {
    const made = (change = () => {}) => {
      const content = structuredClone(contentOf(held))
      content.deck.speakerNotes = ['Say this one slowly']
      if (over) content.kind = 'slate'
      if (over?.format) content.slate.options.infographic = { ...record, provenance: { ...record.provenance, content: { ...record.provenance.content, kicker: 'Plan' } } }
      content.slate.nodes.push(note('remark', 'Is this number right?', 0, { isComment: true, yPos: 90 }))
      change(content)
      return drawnOf(content, over)
    }
    const as = await made()
    for (const [what, change] of Object.entries({
      'a note that waits': (c) => Object.assign(seen(c, 'answer'), { text: `${ANSWER}, and by far more than anybody had thought` /* (a caption that quotes it still does) */, backgroundColor: '#00ff00' }),
      'the chip\'s place': (c) => { for (const one of [c.slate.creative, c.slate.boards?.b2]) if (one) one.model.workshop.cards[0].laneId = 'no' },
      'a comment': (c) => { seen(c, 'remark').text = 'No, it is wrong by half' },
      'where a comment stands': (c) => { Object.assign(seen(c, 'remark'), { xPos: 9000, yPos: 4000 }) },
      'a speaker\'s note': (c) => { c.deck.speakerNotes = ['Say that one fast'] },
      'a change nobody kept yet': (c) => { c.slate.proposal = { nodes: [note('new', 'A bolder plan', 0)] } },
    })) assert.equal(await made(change), as, `${kind}: ${what}`)
    // (and it does draw what everybody sees)
    assert.notEqual(await made((c) => { seen(c, 'intro').text = 'Your very own turn'; for (const one of [c.slate.creative, c.slate.boards?.b2]) if (one) one.model.workshop.lanes[1].label = 'perhaps' }), as, `${kind}: a note everybody sees`)
  }
  // a smart component: where its author left the chip, the answer and what is said once it is in
  const quiz = buildQuizBoard({ title: 'Quiz', questions: [{ type: 'single', prompt: 'Who?', choices: ['Babbage', 'Lovelace'], answer: 'Lovelace', explain: 'Quokka, in 1843' }] }).workshop
  const rule = (w) => w.behaviour.rules.find((one) => one.questions?.[0]?.explain).questions[0]
  const component = (change = () => {}) => { const workshop = structuredClone(quiz); change(workshop); return drawnOf({ kind: 'component', workshop }, { kind: 'component' }) }
  const as = await component()
  for (const change of [(w) => { w.cards[0].laneId = w.quiz.questions[0].lanes.at(-1) }, (w) => { rule(w).keyRef = 'another' }, (w) => { rule(w).explain = 'Another reason altogether' }]) assert.equal(await component(change), as, `component: ${change}`)
  assert.notEqual(await component((w) => { w.cards[0].label = 'Another choice' }), as)
})

test('a line somebody placed the answer on before it was published hides its note all the same', () => {
  const line = (at) => { const own = board('tray'); delete own.quiz; own.kind = 'axis'; own.cards = [{ id: 'chip', label: 'chip', laneId: 'tray', ...(at !== undefined && { at }) }]; return { creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: own } } } }
  for (const at of [undefined, 3]) assert.ok(!tells(contentForReader(contentOf(line(at)))), String(at))
})

test('content that hides nothing is given out as it is stored, the very same object', () => {
  const plain = contentOf({}), component = { kind: 'component', workshop: board('tray') }
  for (const content of [plain, component, null, undefined]) assert.equal(contentForReader(content), content)
})

test('whatever reads a library version for the public asks for it so', () => {
  // The others: what stores, copies, seeds, moves or deletes versions, and what reads no word of a slate from one.
  const files = execFileSync('git', ['ls-files', 'server', 'enterprise'], { cwd: app, encoding: 'utf8' }).split('\n').filter((name) => /\.m?js$/.test(name))
  const reads = files.filter((name) => /LibraryVersions\b|libraryVersions\b|\bversions\.find(?:One)?\(\{ (?:itemId|\$or: (?:courses|shown))/.test(readFileSync(`${app}/${name}`, 'utf8')))
  const asks = reads.filter((name) => /contentForReader\(/.test(readFileSync(`${app}/${name}`, 'utf8')))
  assert.deepEqual(asks.sort(), ['server/learn/public-publish.mjs', 'server/library/core.mjs', 'server/library/infographic-og.mjs', 'server/library/presentation-og.mjs', 'server/library/slate-og.mjs', 'server/seo/meteor.js', 'server/startup.js'])
  console.log('others:', reads.filter((name) => !asks.includes(name)).join(' '))
  assert.match(readFileSync(`${app}/server/seo/meteor.js`, 'utf8'), /itemOutline\(item, contentForReader\(row\?\.content\)\)/)
  assert.match(readFileSync(`${app}/server/startup.js`, 'utf8'), /publicSources\(contentForReader\(row\?\.content\)\?\.slate\?\.options\?\.infographic\)/)
})

// CO2 finds CO₂, m2 finds m², and the other way round, in every search of people's words; what is shown stays as typed.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/search-fold.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { askedBothWays, plainForms, searchFold, wordsPattern, writtenAs } from '../web/app/imports/api/common/search-fold.mjs'
import { matchesSearch, searchPattern } from '../web/app/imports/api/common/library-search-words.mjs'
import { filterCatalog } from '../web/app/imports/api/common/learn/public-catalog.mjs'
import { findNote } from '../web/app/imports/api/common/chat-intents/facilitation-run.mjs'
import { findFact } from '../web/app/imports/api/common/chat-intents/infographic-facts.mjs'
import { pickLibraryItem, pickProject } from '../web/app/imports/api/common/project-items.mjs'
import { moveToRows } from '../web/app/imports/ui/components/projects/projectsModel.mjs'
import { edgeNGrams, searchFieldsOf } from '../web/app/server/slate-search-fields.mjs'
import { findsIn } from '../web/app/server/common/search-for-reader.mjs'
import { slateListSelector } from '../web/app/server/actions/slate-list.mjs'

const re = ({ $regex, $options }) => new RegExp($regex, $options)
// asked, written, found
const PAIRS = [
  ['CO2', 'Cutting CO₂ at home'], ['CO₂', 'Cutting CO2 at home'], ['co2', 'CO₂'], ['CO₂', 'Cutting CO₂ at home'],
  ['m2', 'Areas in m²'], ['m²', 'Areas in m2'], ['m2', 'Areas in ㎡'], ['km2', '3 ㎢'], ['1/2', 'Add ½ cup'], ['½', 'Add 1/2 cup'],
  ['TM', 'Slatebox™'], ['fine', 'ﬁne print'], ['Ａ', 'Plan A'], ['plan b', 'Ｐｌａｎ　Ｂ'], ['bold', '𝐁𝐨𝐥𝐝 ideas'], ['...', 'Wait…'], ['élan', 'ÉLAN'],
  ['11/2', '1½ hour workshop'], ['21/2 y', '2½ years'], ['CO2', 'CO₂-free'], ['m2', 'kg/m²'],
  ['a]', 'a］'], ['a-b', 'a－b'], ['a\\b', 'a＼b'], ['a^b', 'a＾b'],
]

test('a word is found however its letters are written, by a pattern and by comparing', () => {
  for (const [asked, text] of PAIRS) {
    assert.ok(re(wordsPattern(asked)).test(text), `${asked} in ${text}`)
    assert.ok(searchFold(text).includes(searchFold(asked)), `${asked} in ${text}, compared`)
  }
  for (const [asked, text] of [['CO2', 'CO 2'], ['CO3', 'CO₂'], ['a.b', 'axb'], ['m2', 'm'], ['(', 'x'], ['a|b', 'a']]) assert.equal(re(wordsPattern(asked)).test(text), false, `${asked} not in ${text}`)
  for (const odd of ['[', ']', '\\', '^', '-', 'a-z', '$', '*', '(?:', '{2}', 'tm)', '½(']) assert.ok(re(wordsPattern(odd)).test(`x ${odd} y`), odd)
})

test('whatever stands there finds itself', () => {
  const all = ['1½', '2½ years', '3½', '4½', '5½', '1¼', '1¾', '10½', 'Phase 2…', 'Phase 12…', '⑴ first', '㉑', '⒉', '(1)', '1.', 'x²½', '½…', '™', 'a.b*c', '[x]', 'C:\\dir', 'ﷺ', '𝐁½', 'İstanbul', 'ẞ', 'ǅ', '1⁄2', '①½']
  for (const text of all) assert.ok(re(wordsPattern(text)).test(`Our ${text} plan`), text)
  for (let code = 0xa0; code < 0x3400; code += 1) { const text = `2${String.fromCodePoint(code)}½`; if (!re(wordsPattern(text)).test(text)) assert.fail(text) }
})

test('a long search stays under what MongoDB takes as a pattern, counted in bytes', () => {
  assert.ok(re(wordsPattern('a'.repeat(200))).test('ａ'.repeat(200)), 'and still finds the other letters')
  for (const long of ['a'.repeat(200), 'e'.repeat(200), 'a1 '.repeat(200), '2'.repeat(2000), 'ﷺ'.repeat(200), '½'.repeat(200)]) {
    assert.ok(Buffer.byteLength(writtenAs(long)) < 32764, long.slice(0, 5))
    assert.ok(re(wordsPattern(long)).test(long))
  }
})

test('slates by name, in lists and for agents', () => {
  for (const [asked, text] of PAIRS) {
    const by = slateListSelector({ userId: 'me', q: asked }).$and.find((part) => part['options.name'])['options.name']
    assert.ok(re(by).test(text), asked)
  }
})

test('the library, courses, and the chat naming a note, a fact, a project or an item', () => {
  for (const [asked, text] of [['CO2', 'Cutting CO₂ at home'], ['CO₂', 'Cutting CO2 at home'], ['m2', 'Areas in m²'], ['m²', 'Areas in m2']]) {
    assert.ok(re(searchPattern(asked)).test(text), asked)
    assert.ok(matchesSearch(asked, [text]), asked)
    const card = { title: text, summary: '', tags: [], author: 'Ada', trending: 0 }
    assert.equal(filterCatalog([card], { q: asked })[0]?.title, text, 'and shown as typed')
    const note = { options: { id: 'n', text } }
    assert.equal(findNote([note, { options: { id: 'o', text: 'Other' } }], asked)?.options.id, 'n')
    assert.equal(findFact([{ text, display: '7' }, { text: 'Other', display: '8' }], asked.replace(/^m/, 'in m')).fact?.text, text)
    assert.equal(pickProject([{ name: text }, { name: 'Other' }], text.replace('₂', '2').replace('²', '2'))?.name, text)
    assert.equal(pickLibraryItem([{ kind: 'component', title: text, slug: 'x' }], asked)?.title, text)
    const rows = moveToRows({ drive: { _id: 'd', name: 'D' }, folders: [{ _id: 'f', parentId: 'd', name: text }, { _id: 'g', parentId: 'd', name: 'Other' }], what: { kind: 'slates', slates: [] }, userId: 'me', role: 'owner', q: asked })
    assert.deepEqual(rows.filter((row) => row.depth).map((row) => row.label), [text])
  }
  // two notes that differ only in that: the one written as asked
  const both = [{ options: { id: 'two', text: 'x2' } }, { options: { id: 'squared', text: 'x²' } }]
  assert.equal(findNote(both, 'x²').options.id, 'squared')
  assert.equal(findNote(both, 'x2').options.id, 'two')
})

test('a project\'s list, a team\'s export, drawings and shapes: found in either form, and the typed words are words', async () => {
  const names = { raised: 'Cutting CO₂ (home)', plain: 'Cutting CO2 (home)', other: 'Lunch' }
  const seen = []
  const table = (rows) => ({ find: (query) => { seen.push(query); return chain(rows.filter((row) => fits(row, query))) } })
  const chain = (rows) => ({ sort: () => chain(rows), limit: () => chain(rows), project: () => chain(rows), toArray: async () => rows })
  const at = (row, path) => path.split('.').reduce((value, key) => value?.[key], row)
  const fits = (row, query) => Object.entries(query).every(([key, want]) => (key === '$and' ? want.every((part) => fits(row, part)) : want?.$regex ? re(want).test(at(row, key)) : true))
  const { createShapeLibrary } = await import('../web/app/server/shapes/shape-library.mjs')
  const { createTeamExporter } = await import('../web/app/server/team-export/export-core.mjs')
  const drawings = createShapeLibrary({ collection: table(Object.entries(names).map(([_id, name]) => ({ _id, name, words: name.toLowerCase(), svg: '<svg/>', path: 'M0 0' }))), newId: () => 'x' })
  const team = createTeamExporter({ db: { slates: table(Object.entries(names).map(([_id, name]) => ({ _id, options: { name } }))) } })
  const both = ['raised', 'plain']
  for (const asked of ['CO2', 'CO₂']) {
    assert.deepEqual((await drawings.listDrawings({ userId: 'me' }, { q: asked })).drawings.map((one) => one.id.replace(/^lib:/, '')), both, `drawings: ${asked}`)
    assert.deepEqual((await drawings.list({ userId: 'me' }, { q: `${asked} (` })).shapes.map((one) => one.id.replace(/^lib:/, '')), both, `shapes: ${asked}`)
    assert.deepEqual((await team.slatesOf('org', { search: `${asked} (` })).map((one) => one._id), both, `team export: ${asked}`)
  }
})

test('the searches that only run inside the app read the same letters', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  assert.match(read('web/app/imports/api/common/slateFilter.js'), /\$text: \{ \$search: askedBothWays\(opts\.filterString\) \}/)
  assert.match(read('web/app/server/feedback/meteor.js'), /\{ text: wordsPattern\(q\) \}/)
  assert.match(read('enterprise/server/meteor.js'), /\{ 'options\.name': wordsPattern\(words\) \}/)
  assert.match(read('web/app/server/lti/meteor.js'), /searchFold\(q\.trim\(\)\)[\s\S]{0,120}searchFold\(row\.options\?\.name\)\.includes\(needle\)/)
  const list = read('web/app/server/methods/slates.js')
  // (the one query every answer about a list starts from: its slates, their count, its tags and the slates of a tag)
  assert.match(list, /async function listQuery\([\s\S]*?\n  const query = await alsoByName\(\{ query: sFilter, searched, asked: opts\.filterString, find: findSlates \}\)\n  return query\.length \? query : null\n\}/)
  assert.match(list, /const queryable = await listQuery\(/)
  assert.match(list, /const only = await alsoByName\(\{ query: await slateFilter\([^\n]*asked: opts\.filterString, find: findSlates \}\)/, 'and the count of course slates')
})

test('the notes of a slate: its search fields hold both forms, and a search asks for both', () => {
  const fields = searchFieldsOf({ options: { name: 'm²', description: 'Cutting CO₂' }, nodes: [{ options: { text: 'Area: 3 m², warm' } }, { options: { text: 'plain words' } }] })
  assert.deepEqual(fields.searchName.split(' '), ['m²', 'm2'])
  assert.ok(fields.searchDescription.split(' ').includes('co2') && fields.searchDescription.split(' ').includes('CO₂'))
  assert.ok(fields.searchText.split(' ').includes('m2') && fields.searchText.includes('m²'))
  assert.equal(edgeNGrams('plain words'), 'pla plai plain wor word words', 'nothing more where nothing differs')
  assert.deepEqual(plainForms('x² x² (CO₂) ½ plain ㎡'), ['x2', 'co2', 'm2'])
  assert.deepEqual(plainForms('H₂O-based CO₂/NOx kg/m³ 1½ 🌱CO₂'), ['h2o', 'co2', 'm3'])
  assert.equal(askedBothWays('CO₂ plan'), 'CO₂ co2 plan')
  assert.equal(askedBothWays('CO₂-free'), 'CO₂-free co2')
  assert.equal(askedBothWays('-CO₂-free'), '-CO₂-free', 'nothing more is left out than was asked')
  assert.equal(askedBothWays('plan -CO₂ "3 m²"'), 'plan -CO₂ -co2 "3 m²"')
  assert.equal(askedBothWays('CO2 "a b" -c'), 'CO2 "a b" -c')
  const row = (text) => ({ options: { name: 'n' }, nodes: [{ options: { text } }] })
  for (const [asked, text] of [['CO2', 'Cutting CO₂'], ['CO₂', 'Cutting CO2'], ['"3 m2"', 'about 3 m²'], ['m²', 'm2']]) assert.ok(findsIn(row(text), askedBothWays(asked)), asked)
  assert.equal(findsIn(row('plan for CO₂'), 'plan -CO2'), false)
})

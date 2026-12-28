// CO2 finds CO₂, m2 finds m², and the other way round, in every search of people's words; what is shown stays as typed.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/search-fold.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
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
]

test('a word is found however its letters are written, by a pattern and by comparing', () => {
  for (const [asked, text] of PAIRS) {
    assert.ok(re(wordsPattern(asked)).test(text), `${asked} in ${text}`)
    assert.ok(searchFold(text).includes(searchFold(asked)), `${asked} in ${text}, compared`)
  }
  for (const [asked, text] of [['CO2', 'CO 2'], ['CO3', 'CO₂'], ['a.b', 'axb'], ['m2', 'm'], ['(', 'x'], ['a|b', 'a']]) assert.equal(re(wordsPattern(asked)).test(text), false, `${asked} not in ${text}`)
  for (const odd of ['[', ']', '\\', '^', '-', 'a-z', '$', '*', '(?:', '{2}', 'tm)', '½(']) assert.ok(re(wordsPattern(odd)).test(`x ${odd} y`), odd)
})

test('a long search stays under what MongoDB takes as a pattern', () => {
  for (const long of ['a1 '.repeat(200), '2'.repeat(2000), 'ﷺ'.repeat(200)]) {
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

test('the notes of a slate: its search fields hold both forms, and a search asks for both', () => {
  const fields = searchFieldsOf({ options: { name: 'm²', description: 'Cutting CO₂' }, nodes: [{ options: { text: 'Area: 3 m², warm' } }, { options: { text: 'plain words' } }] })
  assert.deepEqual(fields.searchName.split(' '), ['m²', 'm2'])
  assert.ok(fields.searchDescription.split(' ').includes('co2') && fields.searchDescription.split(' ').includes('CO₂'))
  assert.ok(fields.searchText.split(' ').includes('m2') && fields.searchText.includes('m²'))
  assert.equal(edgeNGrams('plain words'), 'pla plai plain wor word words', 'nothing more where nothing differs')
  assert.deepEqual(plainForms('x² x² (CO₂) ½ plain ㎡'), ['x2', 'co2', 'm2'])
  assert.equal(askedBothWays('CO₂ plan'), 'CO₂ co2 plan')
  assert.equal(askedBothWays('plan -CO₂ "3 m²"'), 'plan -CO₂ -co2 "3 m²"')
  assert.equal(askedBothWays('CO2 "a b" -c'), 'CO2 "a b" -c')
  const row = (text) => ({ options: { name: 'n' }, nodes: [{ options: { text } }] })
  for (const [asked, text] of [['CO2', 'Cutting CO₂'], ['CO₂', 'Cutting CO2'], ['"3 m2"', 'about 3 m²'], ['m²', 'm2']]) assert.ok(findsIn(row(text), askedBothWays(asked)), asked)
  assert.equal(findsIn(row('plan for CO₂'), 'plan -CO2'), false)
})

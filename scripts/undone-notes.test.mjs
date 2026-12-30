// An Undo that takes a note away leaves one a teammate has changed since (undone-notes.mjs): what goes with it, and what the server does with that.
import test from 'node:test'
import assert from 'node:assert/strict'
import { changedFrom, sawOf, undoneWhere } from '../web/app/imports/api/common/undone-notes.mjs'
import { applySavePatch, saveBaseOf, savePatch, validSavePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { whereStands } from '../web/app/server/replaced-values.mjs'

const note = (id, text, more = {}) => ({ options: { id, text, xPos: 100, yPos: 50, width: 200, ...more } })
const slate = (...nodes) => ({ options: { id: 's' }, nodes })
/** The patch of a page that undid the adding of d, which it knew as `was`. */
const undid = (was = [note('d', 'mine')], over = {}) => {
  const base = saveBaseOf(slate(note('a', 'A'), was[0]))
  const patch = savePatch(base, slate(note('a', 'A')))
  return { ...patch, where: undoneWhere(patch, saidOf(sawOf(['d'], { before: was, base, ...over }))) }
}
const saidOf = (saw, since = 4) => new Map(Object.entries(saw).map(([id, one]) => [id, { saw: one, since }]))
/** The slate's last saves: revision 4 is what the page knows, 5 is `who`'s, of all of d. */
const EVERYTHING = ['text', 'xPos', 'link', 'image', 'width', 'backgroundColor', 'svgContent'].map((key) => ['d', `options.${key}`])
const touched = (who, properties = EVERYTHING) => ({ revision: 5, recentTouches: [{ revision: 4, savesBy: 'ana', properties: EVERYTHING }, { revision: 5, savesBy: who, properties }] })
const left = (patch, ...stored) => leftAfter('ana', patch, ...stored)
const leftAfter = (who, patch, ...stored) => { const { stood, without } = whereStands(patch, { ...slate(...stored), ...(typeof who === 'string' ? touched(who) : who) }, 'ben'); return { removed: without(patch).removed, stood } }

test('a note nobody has changed goes, whatever the order of its keys and to within a point', () => {
  const patch = undid()
  assert.deepEqual(patch.removed, ['d'])
  assert.ok(validSavePatch(patch))
  assert.deepEqual(left(patch, note('a', 'A'), note('d', 'mine')), { removed: ['d'], stood: [] })
  assert.deepEqual(left(patch, note('a', 'A'), { options: { width: 200.4, yPos: 50, xPos: 99.7, text: 'mine', id: 'd' } }), { removed: ['d'], stood: [] })
  assert.deepEqual(left(patch, note('a', 'A')), { removed: ['d'], stood: [] }, 'nor one that is gone already')
})

for (const [what, more] of Object.entries({ words: { text: 'hers' }, place: { xPos: 900 }, link: { link: { show: true, data: 'https://hers.test' } }, picture: { image: 'https://hers.test/a.png' }, size: { width: 400 } })) {
  test(`one a teammate has changed since stays whole, and is told once: ${what}`, () => {
    const theirs = { options: { ...note('d', 'mine').options, ...more } }
    assert.deepEqual(left(undid(), note('a', 'A'), theirs), { removed: [], stood: [{ id: 'd', path: '*', value: JSON.stringify(theirs) }] })
    assert.ok(changedFrom(theirs, sawOf(['d'], { before: [note('d', 'mine')] }).d))
  })
}

test('what this person had written there themselves is no teammate\'s: on the page, in the save base, or in a save with no answer yet', () => {
  const sent = [{ changed: [{ id: 'd', paths: ['options.text'], note: note('d', 'on its way') }], added: [], removed: [] }]
  for (const text of ['typed now', 'saved', 'on its way']) {
    const base = saveBaseOf(slate(note('a', 'A'), note('d', 'saved')))
    const patch = savePatch(base, slate(note('a', 'A')))
    const saw = saidOf(sawOf(['d'], { before: [note('d', 'typed now')], base, sent }))
    assert.deepEqual(left({ ...patch, where: undoneWhere(patch, saw) }, note('a', 'A'), note('d', text)), { removed: ['d'], stood: [] }, text)
  }
})

test('a note deleted by hand goes as before, and only an undo\'s says how it was', () => {
  const base = saveBaseOf(slate(note('a', 'A'), note('d', 'mine')))
  const patch = savePatch(base, slate(note('a', 'A')))
  assert.deepEqual(undoneWhere(patch, new Map()), [])
  assert.deepEqual(undoneWhere(patch, undefined), [])
  assert.deepEqual(left(patch, note('a', 'A'), note('d', 'hers')), { removed: ['d'], stood: [] })
  // (a teammate's value heard here is no reason to keep a note: only what an undo says of its own)
  assert.deepEqual(left({ ...patch, where: [{ id: 'd', path: 'options.text', was: ['"mine"'] }] }, note('a', 'A'), note('d', 'hers')), { removed: ['d'], stood: [] })
})

test('the server tells nothing of a note the save does not take away', () => {
  const patch = { ...undid(), removed: [] }
  assert.deepEqual(left(patch, note('a', 'A'), note('d', 'hers')), { removed: [], stood: [] })
})

test('a page takes only what somebody is known to have changed for a change: the same note can measure differently on two pages', () => {
  const saw = sawOf(['d'], { before: [note('d', 'mine')] }).d
  assert.equal(changedFrom(note('d', 'mine', { width: 260 }), saw, (path) => path === 'options.text'), false)
  assert.equal(changedFrom(note('d', 'hers', { width: 260 }), saw, (path) => path === 'options.text'), true)
  assert.equal(changedFrom(note('d', 'mine'), undefined), false)
})

test('another value alone keeps no note: the server writes some its own way, and nobody else has saved it since', () => {
  const [sent, stored] = [note('d', 'mine', { backgroundColor: '#ffeeaa;' }), note('d', 'mine', { backgroundColor: '#ffeeaa' })]
  for (const who of ['ben', touched('ana', [['a', 'options.text'], ['d', 'options.xPos']]), { revision: 4, recentTouches: touched('ana').recentTouches.slice(0, 1) }]) assert.deepEqual(leftAfter(who, undid([sent]), note('a', 'A'), stored), { removed: ['d'], stood: [] })
  assert.deepEqual(left(undid([sent]), note('a', 'A'), stored).removed, [], 'a teammate has saved that very color')
  assert.deepEqual(leftAfter({ revision: 5, recentTouches: [{ revision: 5, properties: [['d', 'options.text']] }] }, undid(), note('a', 'A'), note('d', 'an agent\'s')).removed, [], 'or an agent, whose saves have no name')
  assert.deepEqual(leftAfter({ revision: 90, recentTouches: [] }, undid(), note('a', 'A'), note('d', 'hers')).removed, [], 'or nobody knows any more who has')
})

test('a save whose change this page had is nobody else\'s: a drawing kept in Ask Slatebox goes as it came, and what came after it stays', () => {
  const base = saveBaseOf(slate(note('a', 'A'), note('d', 'mine')))
  const patch = savePatch(base, slate(note('a', 'A')))
  const said = (had) => ({ ...patch, where: undoneWhere(patch, new Map([['d', { saw: sawOf(['d'], { base }).d, since: 4, had }]])) })
  // (the store says less of a note than a page that drew it)
  const stored = [note('a', 'A'), note('d', 'mine', { width: undefined })]
  const kept = { revision: 6, recentTouches: [{ revision: 5, savesBy: 'ana', properties: [['a', 'options.text']] }, { revision: 6, properties: [['d', '*']] }] }
  const goes = (had, saves = kept, all = stored) => whereStands(said(had), { ...slate(...all), ...saves }, 'ben').without(said(had)).removed
  assert.deepEqual(goes([6]), ['d'])
  assert.deepEqual(goes([]), [], 'a page that has not drawn it does not take it away')
  const later = { revision: 7, recentTouches: [...kept.recentTouches, { revision: 7, savesBy: 'ana', properties: [['d', 'options.text']] }] }
  assert.deepEqual(goes([6], later, [note('a', 'A'), note('d', 'hers')]), [], 'she has written in it since')
  assert.deepEqual(goes([6], { ...kept, revision: 90 }), [], 'nobody knows any more who has')
  assert.equal(validSavePatch(said([6])), true)
  for (const had of [['6'], [-1], [1.5], Array(65).fill(6)]) assert.equal(validSavePatch(said(had)), false, JSON.stringify(had).slice(0, 20))
  assert.equal('had' in said([]).where[0], false, 'nothing is sent where there is nothing to say')
})

test('a note that stays has no line to one that goes with the same undo, and keeps the others', () => {
  const line = (id, childId) => ({ id, parentId: 'd', childId })
  const base = saveBaseOf(slate(note('a', 'A'), { ...note('d', 'mine'), relationships: { associations: [line('1', 'e'), line('2', 'a')] } }, note('e', 'E')))
  const patch = savePatch(base, slate(note('a', 'A')))
  const all = [note('a', 'A'), { ...note('d', 'hers'), relationships: { associations: [line('1', 'e'), line('2', 'a')] } }, note('e', 'E')]
  const said = { ...patch, where: undoneWhere(patch, saidOf(sawOf(['d', 'e'], { base }))) }
  const { stood, without } = whereStands(said, { ...slate(...all), ...touched('ana') }, 'ben')
  const now = applySavePatch(all, without(said))
  assert.deepEqual(now, [all[0], { ...all[1], relationships: { associations: [line('2', 'a')] } }])
  assert.deepEqual(stood.map(({ id, value }) => [id, JSON.parse(value)]), [['d', now[1]]])
})

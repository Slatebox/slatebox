// The bank's list and what a slate gets from it (web/app/imports/api/common/bank-pieces.mjs).
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { aimOf, cleanListed, FIRST_PIECE, FITS, GROUPS, MADE_WITH, PIECES, cleanPiece, pickSound, pieceOf, rowOfPieces, standIn, subjectOf, tempoOf } from '../web/app/imports/api/common/bank-pieces.mjs'
import { SOUND_SETS } from '../web/app/imports/api/common/sound-bank.mjs'
import { loadScore, SCORE_IDS } from '../web/app/imports/ui/components/presentations/sound/scores/index.mjs'

const SETS = SOUND_SETS.map(({ id }) => id)
test('the list: every piece says what it is, ours are the scores there are, and each made one has one of ours beside it', async () => {
  assert.equal(new Set(PIECES.map(({ id }) => id)).size, PIECES.length)
  assert.deepEqual(PIECES.filter(({ by }) => by === 'ours').map(({ id, bpm, name }) => [id, bpm, name]), await Promise.all(SCORE_IDS.map(async (id) => { const { bpm, name } = await loadScore(id); return [id, bpm, name] })))
  for (const { id, by, bpm, key, about, instead, sets, name } of PIECES) {
    assert.equal(cleanPiece(id), id); assert.ok(bpm >= 60 && bpm <= 120 && key && about && name, id)
    if (by === 'made') assert.equal(pieceOf(instead).by, 'ours', id)
    for (const set of sets ?? []) assert.ok(SETS.includes(set), set)
    assert.equal(pieceOf(standIn(id)).by, 'ours', id)
  }
  assert.equal(standIn('a-later-one'), FIRST_PIECE); assert.equal(standIn(null), FIRST_PIECE)
  assert.match(MADE_WITH, /Lyria/)
  // it never came in: its lead sounds like somebody humming
  assert.equal(pieceOf('warm'), null)
  for (const bad of ['', 'Water', 'a b', 'x'.repeat(25), 7, null, {}, '../x']) assert.equal(cleanPiece(bad), null)
})
test('every row plays what is there: made pieces first, then ours, and sets of the bank', () => {
  for (const { id, music, own, sets } of FITS) {
    assert.ok(music.every((one) => pieceOf(one)?.by === 'made'), id); assert.ok(own.length && own.every((one) => pieceOf(one)?.by === 'ours'), id); assert.ok(sets.every((set) => SETS.includes(set)), id)
    for (const made of [true, false]) { const { piece, set } = pickSound({ subject: id, made }); assert.equal(pieceOf(piece).by, made ? 'made' : 'ours', id); assert.ok(!pieceOf(piece).sets || pieceOf(piece).sets.includes(set), `${piece} with ${set}`) }
  }
})
test('what a slate is about, from its own words', () => {
  const about = (title, ...texts) => subjectOf({ title, texts })
  assert.equal(about('Where the snow fell', 'Buffalo 95 inches', 'Boston'), 'winter')
  assert.equal(about('The longest rivers', 'Mississippi', 'Missouri'), 'water')
  assert.equal(about('Hours of daylight', 'Miami', 'Seattle'), 'sun')
  assert.equal(about('The deepest lakes', 'Tahoe', 'Crater Lake'), 'water')
  assert.equal(about('The airport, day by day', 'Dec 18', 'passengers'), 'travel')
  assert.equal(about('Which cheese we eat', 'Cheddar', 'Brie'), 'food')
  assert.equal(about('How far away is the moon?', 'Apollo'), 'space')
  assert.equal(about('Q3 launch plan', 'Owner: Ana', 'Risks'), 'work')
  assert.equal(about('Our reading list', 'Chapter 4'), 'books')
  assert.equal(about('Untitled', 'abc', '42'), null); assert.equal(subjectOf(), null); assert.equal(subjectOf({ title: null, texts: [null, 3] }), null)
})
test('grief is never set to something cheerful, and business that borrows its words is no grief', () => {
  assert.equal(subjectOf({ title: 'City deaths in the war', texts: ['city', 'cities', 'traffic', 'roads', 'food'] }), 'grief')
  assert.equal(subjectOf({ title: 'Living with cancer', texts: ['home', 'food', 'home'] }), 'grief')
  assert.equal(subjectOf({ title: 'War room plan', texts: ['deadline Friday', 'launch', 'deadline Monday'] }), 'work')
  assert.equal(subjectOf({ title: 'Profit and loss by quarter', texts: ['revenue', 'sales'] }), 'work')
  for (const title of ['Dead letter queue design', 'Dead-letter queue', 'Dead code', 'Dead links on the site', 'A dead end', 'The Dead Sea', 'Star Wars night', 'A price war']) assert.notEqual(subjectOf({ title }), 'grief', title)
  assert.equal(subjectOf({ title: 'Dead letter queue design' }), 'design')
  for (const title of ['Hurricane damage in the city', 'After the tornado: roads and bridges', 'Wildfires near the towns', 'The dead of the war', 'Our dead']) assert.equal(subjectOf({ title }), 'grief', title)
  for (const made of [true, false]) for (const before of [[], [{ piece: 'piano', set: 'air' }], [{ piece: 'low-tide', set: 'air' }, { piece: 'piano', set: 'air' }]]) { const { piece, set } = pickSound({ subject: 'grief', made, before }); assert.ok(['piano', 'low-tide'].includes(piece), piece); assert.equal(set, 'air') }
})
test('the seven stories get what the plan has for them, and no two neighbors are alike', () => {
  const before = [], got = ['winter', 'water', 'sun', 'water', 'travel', 'food', 'space'].map((subject) => { const one = pickSound({ subject, before, made: true }); before.push(one); return `${one.piece}/${one.set}` })
  assert.deepEqual(got, ['winter/air', 'water/water', 'sunrise/piano', 'rain/glass', 'confident/tape', 'play/wood', 'cosmic/air'])
})
test('a year of days: a piece is none of the last three, and a set none of the last two', () => {
  const ids = FITS.map(({ id }) => id).filter((id) => id !== 'grief')
  for (const made of [true, false]) {
    const before = []
    for (let day = 0; day < 365; day += 1) {
      const subject = ids[(day * 7 + (day >> 3)) % ids.length], one = pickSound({ subject, seed: day, before, made })
      if (made) assert.ok(!before.slice(-3).some(({ piece }) => piece === one.piece), `day ${day}: ${one.piece} again`)
      else assert.notEqual(before.at(-1)?.piece, one.piece)
      assert.ok(!before.slice(-2).some(({ set }) => set === one.set), `day ${day}: ${one.set} again`)
      before.push(one)
    }
    assert.deepEqual(pickSound({ subject: 'food', seed: 3, before, made }), pickSound({ subject: 'food', seed: 3, before, made }))
  }
})
test('one more: it goes on in the row and comes round to the one heard longest ago', () => {
  const had = [], heard = Array.from({ length: 7 }, () => { const { piece } = pickSound({ subject: 'water', before: had, made: true, effects: 'water', last: had.length }); had.push({ piece, set: 'water' }); return piece })
  assert.deepEqual(heard, ['water', 'rain', 'piano', 'low-tide', 'first-light', 'water', 'rain'])
})
test('a set somebody chose stays, and the music is one that goes with it', () => {
  assert.deepEqual(pickSound({ subject: 'winter', made: true, effects: 'glass' }), { piece: 'piano', set: 'glass' })
  assert.deepEqual(pickSound({ subject: 'winter', made: true, effects: 'wood' }), { piece: 'winter', set: 'wood' })
  assert.deepEqual(pickSound({ subject: 'space', made: true, effects: 'none' }), { piece: 'cosmic', set: 'none' })
})
test('where nothing is said the slate itself decides, and not all of them alike', () => {
  const got = Array.from({ length: 40 }, (_, k) => pickSound({ seed: `slate-${k}`, made: true }).piece)
  assert.ok(new Set(got).size >= 4); assert.equal(pickSound({ seed: 'slate-1' }).piece, pickSound({ seed: 'slate-1' }).piece)
})

test('thirty pieces: each in a group, what a few words ask for, and pieces only a server knows', () => {
  for (const { id, group, bpm } of PIECES) { assert.ok(GROUPS.some((one) => one.id === group), id); assert.ok(tempoOf(bpm)) }
  for (const [words, subject, group] of [['a product launch', 'launch', null], ['calm', null, 'quiet'], ['our course', 'books', null], ['the history of Rome', 'history', null], ['something dreamy', null, 'wide'], ['the red box', null, null]]) { const got = aimOf(words); assert.deepEqual([got.subject, got.group], [subject, group], words) }
  const say = (id, group, subjects, more = {}) => cleanListed({ id, name: id, about: 'A line', group, subjects, bpm: 80, instead: 'low-tide', ...more }), more = [say('doors', 'bright', ['launch']), say('candle', 'quiet', ['grief']), say('maps', 'wide', ['history', 'travel']), say('plain', 'clear', []), say('odd', 'clear', ['science'], { sets: ['wood'] })]
  assert.ok(more.every(Boolean)); assert.equal(cleanListed({ id: 'water', name: 'Mine', about: 'x', bpm: 80 }), pieceOf('water'), 'a name of the list stays what the list says'); for (const id of ['low-tide', 'fits', 'another', '../x']) assert.equal(cleanListed({ id, name: 'x', about: 'x', bpm: 80 }), null, id)
  assert.deepEqual(rowOfPieces({ subject: 'launch', made: [...PIECES.filter(({ by }) => by === 'made'), ...more] }).slice(0, 4), ['confident', 'doors', 'play', 'focus'], 'what a server has for just this comes before what only goes with it')
  assert.equal(rowOfPieces({ subject: 'launch', made: more })[0], 'doors'); assert.ok(rowOfPieces({ subject: 'grief', made: more }).every((id) => ['candle', 'low-tide'].includes(id)), 'beside a death nothing else')
  for (let k = 0; k < 20; k += 1) assert.ok(!rowOfPieces({ seed: `s${k}`, made: more }).includes('candle'), 'and the one for that is given to nobody by chance')
  for (const { id } of GROUPS) assert.ok(rowOfPieces({ group: id, made: more }).every((one) => [...PIECES, ...more].find((piece) => piece.id === one).group === id), id)
  assert.deepEqual(pickSound({ subject: 'science', made: more.slice(4), effects: null }).set, 'wood'); assert.notEqual(pickSound({ subject: 'science', made: more.slice(4), effects: 'glass' }).piece, 'odd')
})

test('no made music lies in this repository, and what the app says of a piece is what its row needs', () => {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n')
  assert.deepEqual(files.filter((file) => /\.pack$/i.test(file) || /(?:lyria|bank).*\.(?:wav|mp3|m4a|aac|ogg|opus|flac)$/i.test(file)), [])
  for (const { id, by, instead } of PIECES) if (by === 'made') assert.equal(pieceOf(instead).by, 'ours', id)
})

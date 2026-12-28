// The sound of Slatebox's own library presentations, wherever they play: who hears which music (decided on the server), what a copy begins
// with, what each presentation is given, and that nothing is said or asked where sound is off (server/library/gallery-sounds.mjs,
// server/sound, server/actions/sound.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { madePiece } from './lib/made-piece.mjs'
import { libraryCollection, makeLibrary } from './library-test-stores.mjs'
import { madeTrack } from '../web/app/server/sound/track.mjs'
import { rowsOf } from '../web/app/server/sound/bank-rows.mjs'
import { createSlateSound } from '../web/app/server/sound/core.mjs'
import { createPersonFacts } from '../web/app/server/sound/facts.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { ddpMethodsFor } from '../web/app/server/actions/ddp.mjs'
import { GALLERY_SOUNDS, gallerySlug, NEW_SOUND, soundOfItem, soundOfSlug } from '../web/app/server/library/gallery-sounds.mjs'
import { CATALOG_DECK_PREFIX } from '../web/app/server/library/catalog-decks.mjs'
import { SHOWCASE_PREFIX } from '../web/app/server/library/showcase.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { asSlateSound, cleanItemSound, CUES } from '../web/app/imports/api/common/item-sound.mjs'
import { cleanSlateSound } from '../web/app/imports/api/common/slate-sound.mjs'
import { cleanPiece, FIRST_PIECE, PIECES, pieceOf } from '../web/app/imports/api/common/bank-pieces.mjs'
import { SOUND_SETS } from '../web/app/imports/api/common/sound-bank.mjs'
import { buildDeck } from '../web/app/imports/api/common/library-decks/kit.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'

const PIECE = madePiece({ bpm: 60, sections: [{ kind: 'calm', bars: 8 }, { kind: 'lift', bars: 8 }, { kind: 'full', bars: 8 }, { kind: 'end', bars: 6 }] }), MADE = madeTrack(PIECE.wav, PIECE.order)
const TRENCH = 'how-deep-is-the-ocean', PEOPLE = {
  ana: { _id: 'ana', orgId: 'o1', teams: [{ orgId: 'o1', role: 'owner' }] }, guest: { _id: 'guest', isAnonymous: true }, stu: { _id: 'stu', classroom: { orgId: 'o2' } },
  pupil: { _id: 'pupil', teams: [{ orgId: 'o3', role: 'student' }] }, teacher: { _id: 'teacher', education: { status: 'verified' } }, rostered: { _id: 'rostered', orgId: 'o4' }, lms: { _id: 'lms', orgId: 'o5' },
}
/** A server with a library, one bank piece in it (water), a few people, and the page's own methods. */
function server({ bank = ['water'], sound = true, facts = null } = {}) {
  const stores = { sounds: libraryCollection(), tracks: libraryCollection(), parts: libraryCollection(), uses: libraryCollection() }, saved = [], slates = libraryCollection()
  for (const id of bank) { const { track, parts } = rowsOf({ id, track: { ...MADE.track, bpm: pieceOf(id).bpm }, bytes: MADE.data.length, sha256: 'x' }, MADE.data, { now: new Date('2026-12-27T00:00:00Z'), cut: false }); stores.tracks.docs.push(track); stores.parts.docs.push(...parts) }
  const collections = () => ({ organizations: libraryCollection(), rosterClasses: libraryCollection([{ _id: 'c1', orgId: 'o4' }]), ltiPlatforms: libraryCollection(), ltiClasses: libraryCollection([{ _id: 'l1', teacherIds: ['lms'] }]) })
  let n = 0
  const store = createSlateSound({ ...stores, newId: () => `t${(n += 1)}`, factsOf: async (slate, user) => ({ user, owner: PEOPLE[slate.userId], classId: slate.projectId === 'class' ? 'class' : null, teamHasClasses: false }), personFacts: facts ?? createPersonFacts({ collections }) })
  const who = (id) => PEOPLE[id] ?? null, slateSound = { read: (slate, id) => store.read(slate, who(id)), readItem: (one, id) => store.readItem(one, who(id)), itemPart: (one, id, ...more) => store.itemPart(one, who(id), ...more), part: (slate, id, ...more) => store.part(slate, who(id), ...more), keep: (slate, id, one) => store.keep(slate, who(id), one) }
  const { library, items, versions } = makeLibrary({ slates, seed: false, saveCore: { create: async ({ row }) => { saved.push(row); return { revision: 1 } } }, users: { guest: { isAnonymous: true } }, keepSound: slateSound.keep })
  const put = (item, content = { kind: 'presentation', slate: { nodes: [], options: {} }, deck: { name: 'x', viewpoints: [], deck: { steps: [] } } }) => { const row = { kind: 'presentation', origin: 'builtin', status: 'published', publishedVersion: 1, title: item._id, slug: item._id, ...item }; items.docs.push(row); versions.docs.push({ _id: `${row._id}:1`, itemId: row._id, n: 1, meta: {}, content }) }
  put({ _id: CATALOG_DECK_PREFIX + TRENCH, slug: TRENCH }); put({ _id: 'theirs', slug: 'theirs-ab12', origin: 'user', authorId: 'ana' })
  const registry = createAppRegistry({ deps: { library, slateSound }, sound }), methods = ddpMethodsFor(registry, registry.list(), { makeError: (code, words) => Object.assign(new Error(words), { code }), loadUser: async (id) => who(id), scopes: ['slates:read', 'slates:write'] })
  const call = (userId, id, input) => methods[`presentations.library.${id}`].call({ userId, connection: {}, unblock() {} }, { itemId: TRENCH, ...input })
  return { ...stores, store, library, items, put, saved, methods, call, registry, keep: slateSound.keep }
}
const code = (promise) => promise.then(() => 'given', (error) => error.code ?? error.message)
const NOT_THEIRS = ['guest', 'stu', 'pupil', 'teacher', 'rostered', 'lms', null, 'nobody']

test('signed in: the made piece, with the score of ours that plays until it is there', async () => {
  const { call } = server(), seen = await call('ana', 'getSound')
  assert.deepEqual([seen.on, seen.music, seen.piece, seen.own, seen.track.id], [true, 'bank', 'water', 'long-dive', 'bank-water'])
  assert.deepEqual(seen.effects, { set: 'water', soft: 0, dark: 1, short: 0 }); assert.match(seen.by, /Lyria/)
  assert.ok((await call('ana', 'soundPart', { id: 'bank-water', index: 0 })).data.length > 1000)
  assert.equal(await code(call('ana', 'soundPart', { id: 'bank-rain', index: 0 })), 'not_found', 'only the one it plays')
})
test('signed out, a guest, a student, a school account, a team with classes, somebody unknown: the named score of ours, and never one that was made', async () => {
  const { call } = server()
  for (const who of NOT_THEIRS) {
    const seen = await call(who, 'getSound'), said = JSON.stringify(seen)
    assert.deepEqual([seen.on, seen.music, seen.piece, seen.name, seen.track], [true, 'own', 'long-dive', 'Long dive', null], String(who))
    assert.deepEqual(seen.effects, { set: 'water', soft: 0, dark: 1, short: 0 }, 'the sounds between the steps are everybody\'s')
    assert.ok(!/bank-|"water","own|Lyria|Still water/.test(said), `${who}: ${said}`); assert.ok(!('own' in seen) && !('by' in seen))
    assert.notEqual(await code(call(who, 'soundPart', { id: 'bank-water', index: 0 })), 'given', String(who))
  }
  // what can not be read counts as a school
  assert.equal((await server({ facts: async () => { throw new Error('down') } }).call('ana', 'getSound')).music, 'own')
})
test('a server without the bank, or without this piece, plays the named score to everybody', async () => {
  for (const bank of [[], ['rain']]) for (const who of ['ana', null]) {
    const { call } = server({ bank }), seen = await call(who, 'getSound')
    assert.deepEqual([seen.on, seen.music, seen.piece, seen.track], [true, 'own', 'long-dive', null])
  }
})
test('a piece nobody knows, and words that are none, are something that plays', () => {
  assert.deepEqual(cleanItemSound({ piece: 'unheard-of', own: 'no-such-score', steps: 'no-such-set' }), { piece: 'unheard-of', own: FIRST_PIECE, level: 0, effects: { set: 'slatebox', soft: 0, dark: 0, short: 0 } })
  assert.deepEqual(cleanItemSound({ piece: 'six-parts' }).own, 'six-parts'); assert.equal(cleanItemSound({ piece: 'rain' }).own, 'low-tide'); assert.equal(asSlateSound({ piece: 'six-parts' }).music, 'own')
  for (const bad of [null, undefined, 7, 'water', {}, { piece: '../x' }, { own: 'water' }, []]) assert.equal(cleanItemSound(bad), null)
  const cues = { a: 'soft', b: 'none', c: 'loud', 'd e': 'soft', constructor: 'toString' }
  assert.deepEqual(cleanItemSound({ piece: 'rain', cues }).cues, { a: 'soft', b: 'none' }); assert.equal(CUES.none, null)
})
test('a presentation somebody published has no sound here, and one that is gone or not theirs to read is not found', async () => {
  const { call, items } = server()
  assert.deepEqual(await call('ana', 'getSound', { itemId: 'theirs-ab12' }), { on: false }); assert.equal(await code(call('ana', 'soundPart', { itemId: 'theirs-ab12', id: 'bank-water', index: 0 })), 'not_found')
  assert.equal(await code(call(null, 'getSound', { itemId: 'no-such' })), 'not_found')
  items.docs.find(({ slug }) => slug === TRENCH).status = 'unpublished'
  assert.equal(await code(call(null, 'getSound')), 'not_found')
  // nobody gets a row by naming their own item after one of ours
  assert.equal(soundOfItem({ kind: 'presentation', origin: 'user', _id: CATALOG_DECK_PREFIX + TRENCH }), null); assert.equal(soundOfItem({ kind: 'slate', origin: 'builtin', _id: CATALOG_DECK_PREFIX + TRENCH }), null)
})
test('a copy begins with the same sound; who made it hears the piece, a student who made one our score, and a class slate never the piece', async () => {
  const { library, store, saved, sounds } = server()
  const copy = async (userId) => { await library.fork({ kind: 'person', userId }, { itemId: TRENCH }); return saved.at(-1) }
  const anas = await copy('ana'), row = sounds.docs.find(({ _id }) => _id === anas._id)
  assert.deepEqual([row.on, row.music, row.piece, row.own, row.effects.set, row.updatedBy], [true, 'bank', 'water', 'long-dive', 'water', 'ana'])
  assert.equal((await store.read(anas, PEOPLE.ana)).track.id, 'bank-water')
  for (const user of [PEOPLE.stu, PEOPLE.guest, null]) { const seen = await store.read(anas, user); assert.deepEqual([seen.music, seen.piece, seen.track, seen.own], ['own', 'long-dive', null, undefined]) }
  const students = await copy('stu')
  assert.deepEqual([(await store.read(students, PEOPLE.stu)).piece, (await store.read(students, PEOPLE.stu)).track], ['long-dive', null])
  const inClass = await store.read({ ...anas, projectId: 'class' }, PEOPLE.ana)
  assert.deepEqual([inClass.music, inClass.piece, inClass.track], ['own', 'long-dive', null]); assert.equal(await code(store.part({ ...anas, projectId: 'class' }, PEOPLE.ana, 'bank-water', 0)), 'not_found')
})
test('a copy in a project has it too; a copy of what somebody else published has none; and a copy is made whatever becomes of its sound', async () => {
  const { library, saved, sounds } = server(), ana = { kind: 'person', userId: 'ana' }
  await library.addToProject(ana, { itemId: TRENCH }, { placement: { projectId: 'p1', orgId: 'o1' } })
  assert.equal(sounds.docs.find(({ _id }) => _id === saved.at(-1)._id).piece, 'water')
  await library.fork(ana, { itemId: 'theirs-ab12' }); assert.equal(sounds.docs.length, 1)
  const deaf = makeLibrary({ slates: libraryCollection(), seed: false, saveCore: { create: async () => ({ revision: 1 }) }, keepSound: async () => { throw new Error('down') } })
  deaf.items.docs.push({ _id: CATALOG_DECK_PREFIX + TRENCH, slug: TRENCH, kind: 'presentation', origin: 'builtin', status: 'published', publishedVersion: 1, title: 'x' }); deaf.versions.docs.push({ _id: 'v', itemId: CATALOG_DECK_PREFIX + TRENCH, n: 1, meta: {}, content: { kind: 'presentation', slate: { nodes: [], options: {} }, deck: { viewpoints: [] } } })
  assert.ok((await deaf.library.fork(ana, { itemId: TRENCH })).shareId)
})
test('on a copy: louder keeps the named score, another piece lets it go, and a slate that has a sound keeps its own', async () => {
  const { store, sounds, keep } = server({ bank: ['water', 'rain'] }), slate = { _id: 's9', userId: 'ana' }
  await keep(slate, 'ana', soundOfSlug(TRENCH))
  await store.set(slate, PEOPLE.ana, { level: 1 }); assert.deepEqual([sounds.docs[0].own, (await store.read(slate, null)).piece], ['long-dive', 'long-dive'])
  await keep(slate, 'ana', soundOfSlug('murmur-one')); assert.equal(sounds.docs[0].piece, 'water')
  await store.set(slate, PEOPLE.ana, { piece: 'rain' }); assert.deepEqual([sounds.docs[0].own, (await store.read(slate, null)).piece], [null, 'low-tide'])
})
test('brought into another Slatebox it sounds the same: the row is found by what it was copied from', () => {
  const copied = { kind: 'presentation', origin: 'imported', _id: 'q1', provenance: { upstream: { origin: 'https://app.slatebox.com', itemId: CATALOG_DECK_PREFIX + TRENCH } } }
  assert.deepEqual(soundOfItem(copied), soundOfSlug(TRENCH)); assert.equal(soundOfItem({ ...copied, provenance: { upstream: { itemId: 'someones' } } }), null)
  assert.equal(gallerySlug('builtin-brief-earth-flybys-2026-12-21'), 'brief-earth-flybys-2026-12-21')
})
test('sound turned off on a server: there is nothing to ask, and copies are made as ever', async () => {
  const { methods, registry } = server({ sound: false })
  assert.ok(!methods['presentations.library.getSound'] && !methods['presentations.library.soundPart']); assert.ok(!registry.list().some(({ id }) => /sound/i.test(id)))
})
test('every presentation of ours has a row of its own: a piece, a score, and a set of the bank; none is played by all', () => {
  const slugs = [...CATALOG_DECKS, ...LIBRARY_TALKS, ...showcasePresentations].map(({ slug }) => slug), sets = SOUND_SETS.map(({ id }) => id)
  for (const slug of slugs) assert.ok(GALLERY_SOUNDS[slug] || [...CATALOG_DECKS, ...LIBRARY_TALKS].some((entry) => entry.slug === slug && entry.sound), `${slug} has no sound of its own`)
  assert.ok(showcasePresentations.every(({ slug }) => gallerySlug(SHOWCASE_PREFIX + slug) === slug))
  for (const slug of new Set([...slugs, ...Object.keys(GALLERY_SOUNDS)])) {
    const said = GALLERY_SOUNDS[slug] ?? {}, { piece, own, effects } = soundOfSlug(slug)
    assert.equal(cleanPiece(piece), piece); assert.equal(pieceOf(own)?.by, 'ours', slug); assert.ok(sets.includes(effects.set) && effects.set !== 'none', slug); if (said.steps) assert.ok(sets.includes(said.steps.set), slug)
    assert.notEqual(piece, 'candle')
    // pieces in a key our struck sounds are not at home in
    if (['count', 'cosmic', 'winter'].includes(piece)) assert.ok(['air', 'paper', 'wood'].includes(effects.set), `${slug}: ${piece} with ${effects.set}`)
  }
  const three = LIBRARY_TALKS.map(({ slug }) => soundOfSlug(slug))
  for (const key of ['piece', 'own']) assert.equal(new Set(three.map((one) => one[key])).size, three.length, `the 3D ones share no ${key}`)
  const owns = Object.keys(GALLERY_SOUNDS).map((slug) => soundOfSlug(slug).own); for (const own of owns) assert.ok(owns.filter((one) => one === own).length <= 5, own)
  assert.equal(new Set(owns).size, PIECES.filter(({ by }) => by === 'ours').length, 'and every score of ours is somebody\'s')
  assert.deepEqual(soundOfItem({ kind: 'presentation', origin: 'builtin', _id: 'builtin-brief-of-tomorrow' }), cleanItemSound(NEW_SOUND))
})
test('a cue is for a step that is there', () => {
  for (const entry of [...CATALOG_DECKS, ...LIBRARY_TALKS].filter(({ sound }) => sound?.cues)) {
    const { deck } = entry.build ? entry.build(applyPlanToJSON) : buildDeck(entry, applyPlanToJSON), ids = deck.steps.map(({ id }) => id)
    for (const [id, cue] of Object.entries(entry.sound.cues)) { assert.ok(ids.includes(id), `${entry.slug}: ${id} is none of ${ids.join(', ')}`); assert.ok(Object.hasOwn(CUES, cue), `${entry.slug}: ${cue}`) }
  }
  const kept = cleanSlateSound({ on: true, music: 'bank', piece: 'water', own: 'long-dive', cues: { a: 'soft' } })
  assert.deepEqual([kept.own, kept.cues], ['long-dive', { a: 'soft' }]); assert.ok(!('own' in cleanSlateSound({ music: 'own', piece: 'long-dive', own: 'long-dive' })) && !('own' in cleanSlateSound({ music: 'bank', piece: 'water', own: 'rain' })))
})

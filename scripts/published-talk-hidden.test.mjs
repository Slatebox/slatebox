// While a slate's board hides a note, a published presentation of the slate gives it to nobody who only follows its link: not in the
// player, the page's own head and words, an embed or a link preview, whenever it was published. Nothing stored changes.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/published-talk-hidden.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { createOembed } from '../web/app/server/oembed/core.mjs'
import { playerCanPlay } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'
import { deckPageHead, deckPageTitle, deckWordsHtml } from '../web/app/server/seo/page-heads.mjs'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
process.chdir(app)
await import('../web/app/server/permissions.js')
const { deckGivenOut, publishedDeckOf } = await import('../web/app/server/methods/presentations.js')

const { db } = meteor
const says = (value) => /quokka|zanzibar/i.test(JSON.stringify(value) ?? '')
const board = (at) => ({
  version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: at }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] },
})
const PLACES = { first: (at) => ({ creative: { revision: 1, model: { kind: 'workshop', workshop: board(at) } } }), further: (at) => ({ boards: { b2: { model: { kind: 'workshop', workshop: board(at) }, origin: { x: 0, y: 5000 } } } }) }
const ANSWER = 'Quokka sales tripled after the merger'
const note = (id, text, x, associations = []) => ({ options: { id, text, xPos: x, yPos: 0, width: 200, height: 80 }, relationships: { associations } })
const nodes = () => [note('intro', 'Your turn', 0, [{ childId: 'answer', text: 'zanzibar line' }, { childId: 'two', text: 'plain line' }]), note('two', 'Second', 300), note('answer', ANSWER, 600)]
const line = (to, words) => `<path d="M0 0L9 9" data-connection-id="${to}" data-source-node-id="intro" data-target-node-id="${to}"/><rect width="9" height="9"/><text><tspan>${words}</tspan></text>`
const drawn = (id, text) => `<g data-node-id="${id}"><text>${text}</text></g>`
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40">${line('answer', 'zanzibar line')}${line('two', 'plain line')}${drawn('intro', 'Your turn')}${drawn('two', 'Second')}${drawn('answer', ANSWER)}</svg>`
const viewpoints = [['intro', 'Your turn'], ['answer', ANSWER], ['two', 'Then the second']].map(([id, narrative]) => ({ nodeIds: [id], narrative, headline: narrative, duration: 3000 }))
const direction = { title: 'Plan', steps: viewpoints.map(({ nodeIds, narrative }) => ({ layout: 'group', nodeIds, caption: narrative })) }
const PICTURE = { imageUrl: 'https://files.slatebox.test/files/present_pub_1.png', imageWidth: 800, imageHeight: 600 }
const row = (over = {}) => ({ _id: 'pub', slateShareId: 'planShare', userId: 'own', version: 1, isPublished: true, isPublic: true, showNarrative: true, name: ANSWER, description: `How ${ANSWER}`, automatic: false, viewpoints, svg, speakerNotes: [{ step: 1, text: ANSWER }], ...PICTURE, ...over })
const KINDS = { plain: {}, styled: { direction, style: { id: 'editorial' }, slateJSON: JSON.stringify({ options: { name: 'Plan' }, nodes: nodes() }) } }
const put = async (held, over) => {
  await db.slates.deleteMany({}); await db.slatePresentations.deleteMany({})
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', options: { id: 'plan', name: 'Plan', isPublic: true }, nodes: nodes(), ...held })
  await db.slatePresentations.insertOne(row(over))
}
const set = (held) => db.slates.updateOne({ _id: 'plan' }, { $set: held })
const play = async (userId) => (await meteor.call('presentations.forPlayer', { userId }, { slateShareId: 'planShare', asPublished: true, forPlayback: true })).presentation
// the page's head, its words for a search engine and its embed, as startup.js, oembed/meteor.js and apiHooks.js ask for the deck
const given = async () => { const slate = await db.slates.findOne({ _id: 'plan' }); return { slate, deck: await deckGivenOut(await publishedDeckOf(slate)) } }
const oembed = createOembed({ origin: () => 'https://app.slatebox.test', openSlate: async () => null, publishedPresentation: async () => (await given()).deck })
const head = async () => {
  const { slate, deck } = await given()
  const steps = (deck.viewpoints || []).map((step) => step.narrative || step.headline).filter(Boolean)
  const title = deckPageTitle(slate, deck) // (startup.js writes a head of its own only where the page has a title)
  return { title, head: title && deckPageHead(slate, deck, { appOrigin: 'https://app.slatebox.test', shareId: 'planShare' }), words: deckWordsHtml(slate, deck, steps), meta: [deck.name, deck.description, deck.imageUrl], embed: (await oembed.resolve({ kind: 'presentation', shareId: 'planShare' })).embed }
}

test('a visitor is given each picture and its credit, and not where the ones shown before are from; its author keeps them', async () => {
  const now = { query: 'fox', why: 'the animal', url: 'https://files.slatebox.test/files/presentation_own_2.jpg', source: 'search', credit: 'Fox, A. Museum. CC0 1.0. · https://www.artic.edu/artworks/2' }
  const pictured = { ...direction, cover: { ...now, seen: ['https://www.artic.edu/artworks/1'] }, steps: direction.steps.map((step, i) => (i ? step : { ...step, image: { ...now, seen: ['https://www.artic.edu/artworks/3'] } })) }
  await put({}, { ...KINDS.styled, direction: pictured })
  for (const who of [null, 'visitor', 'guest']) {
    const { cover, steps } = (await play(who)).direction
    assert.deepEqual([cover, steps[0].image], [now, now], String(who))
  }
  assert.deepEqual((await play('own')).direction.cover.seen, ['https://www.artic.edu/artworks/1'])
  assert.deepEqual((await db.slatePresentations.findOne({ _id: 'pub' })).direction, pictured, 'and it stays with the talk: "Another" never shows one twice')
})

beforeEach(async () => {
  meteor.resetDb()
  const person = (_id, orgId, owner) => ({ _id, orgId, isOrgOwner: owner, teams: [{ orgId, owner, via: 'invite' }], profile: { firstName: _id }, emails: [{ address: `${_id}@example.com`, verified: true }] })
  await db.users.insertMany([person('own', 'A', true), person('visitor', 'B', true), { _id: 'guest', isAnonymous: true }])
  await db.organizations.insertMany([{ _id: 'A', name: 'A' }, { _id: 'B', name: 'B' }])
})

for (const on of ['1', '0']) for (const [kind, over] of Object.entries(KINDS)) for (const [which, held] of Object.entries(PLACES)) {
  test(`a ${kind} talk, 3D ${on === '1' ? 'on' : 'off'}: no word of a note the slate's ${which} board hides goes out, and all of it once it shows again`, async () => {
    const was = process.env.SLATEBOX_3D
    process.env.SLATEBOX_3D = on
    try {
      await put(held('yes'), over)
      const stored = await db.slatePresentations.findOne({})
      const everyone = async () => ({ visitor: await play('visitor'), guest: await play('guest'), 'signed out': await play(null), ...(await head()) })
      for (const [who, got] of Object.entries(await everyone())) assert.ok(says(got), `shown: ${who}`)
      await set(held('tray'))
      const gone = await everyone()
      for (const [who, got] of Object.entries(gone)) assert.ok(!says(got), `hidden: ${who}`)
      // the rest of it plays
      for (const who of ['visitor', 'guest', 'signed out']) {
        assert.match(JSON.stringify(gone[who].viewpoints), /Your turn.*Then the second/); assert.match(gone[who].svg, /plain line.*Your turn.*Second/)
        if (over.slateJSON) assert.deepEqual(JSON.parse(gone[who].slateJSON).nodes.map((one) => one.options.id), ['intro', 'two'])
        // nor the picture that was made with it
        assert.equal(gone[who].imageUrl, undefined)
      }
      assert.equal(gone.embed.thumbnail, null); assert.equal(gone.meta[2], undefined); assert.equal(gone.embed.title, 'Slatebox presentation')
      // whoever may edit the slate has it whole, and what is stored stays
      assert.ok(says((await play('own')).viewpoints)); assert.equal((await play('own')).imageUrl, PICTURE.imageUrl)
      assert.deepEqual(await db.slatePresentations.findOne({}), stored)
      await set(held('yes'))
      const back = await play(null)
      assert.deepEqual([back.viewpoints, back.svg, back.imageUrl], [viewpoints, svg, PICTURE.imageUrl])
    } finally { if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was }
  })
}

test('a talk that says nothing of the hidden note keeps its picture, and one of a slate that hides nothing is given out as it is stored', async () => {
  const quiet = { viewpoints: [viewpoints[0], viewpoints[2]], svg: svg.replace(line('answer', 'zanzibar line'), '').replace(drawn('answer', ANSWER), ''), name: 'Plan', description: 'Our plan' }
  await put(PLACES.first('tray'), quiet)
  assert.equal((await play(null)).imageUrl, PICTURE.imageUrl)
  await put({}, {})
  const { slate, deck } = await given()
  assert.deepEqual(deck, await publishedDeckOf(slate))
})

test('a talk made while a quiz was answered: its link gives nobody who is first, and it plays', async () => {
  const items = ['Sow', 'Reap', 'Mill'], ranked = items.map((label, i) => ({ id: label.toLowerCase(), label, laneId: 'ranked', order: 'VWX'[i] }))
  const quiz = { version: 1, title: 'What comes first?', lanes: [{ id: 'tray', label: 'To rank' }, { id: 'ranked', label: 'Your order' }], cards: ranked, rank: { lane: 'ranked' },
    quiz: { mode: 'graded', tray: 'tray', questions: [{ qid: 'rank', prompt: 'What comes first?', lanes: ['ranked'], cards: ['mill', 'sow', 'reap'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'answer', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, keyRef: 'k' }] } }
  const told = /[123]\. (?:Sow|Reap|Mill)/, over = { name: 'Plan', description: 'Our plan', viewpoints: [{ nodeIds: ['intro'], narrative: 'Your turn' }, { nodeIds: ['card-sow'], narrative: '1. Sow' }, { nodeIds: ['card-reap'], narrative: '2. Reap' }], svg: drawn('card-sow', '1. Sow') }
  await put({ creative: { revision: 1, model: { kind: 'workshop', workshop: quiz } } }, over)
  for (const who of ['visitor', 'guest', null]) {
    const deck = await play(who)
    assert.doesNotMatch(JSON.stringify(deck), told); assert.equal(deck.imageUrl, undefined)
    assert.ok(playerCanPlay(deck)); assert.equal(deck.viewpoints[0].narrative, 'Your turn')
  }
  // read by an agent, or into a file, likewise
  const { deps } = await import('../web/app/server/actions/mount.js'), stored = await db.slatePresentations.findOne({})
  assert.doesNotMatch(JSON.stringify(await deps.shownToReaders(stored, 'visitor')), told)
  for (const own of [await play('own'), await deps.shownToReaders(stored, 'own')]) assert.match(JSON.stringify(own), told)
})

test('a slate deleted while its talk is asked for gives out no talk', async () => {
  await put(PLACES.first('tray'), {})
  const found = await publishedDeckOf(await db.slates.findOne({ _id: 'plan' }))
  await db.slates.deleteMany({})
  assert.equal(await deckGivenOut(found), null)
})

test('every way out of a published talk goes through that one rule', () => {
  // The others: what only asks whether there is one, what its editors work on, and what cleans it by itself (shownToReaders).
  // mount.js: canvasEmbed, presentations.get, and publishedTalkSlate, which asks only whether there is one, for the slate's sound.
  // (a shared link plays it from versionContent, which leaves out every word of a note a board hides: shared-links/versions.mjs)
  // slate-reports/meteor.js: whether somebody who reports a slate came by its published talk, a yes or no. (deckGivenOut finds no
  // slate that is being checked: those lie in the trash's store.)
  const OTHERS = { 'server/actions/mount.js': 3, 'server/seo/noindex-meteor.js': 1, 'server/methods/presentations.js': 3, 'server/shared-links/meteor.js': 1, 'server/slate-reports/meteor.js': 1 }
  const files = execFileSync('git', ['ls-files', 'server', 'enterprise', 'imports/api'], { cwd: app, encoding: 'utf8' }).split('\n').filter((name) => /\.m?js$/.test(name))
  const left = {}
  for (const name of files) {
    const text = readFileSync(`${app}/${name}`, 'utf8').replace(/export async function publishedDeckOf\(/, '')
    const bare = text.split('publishedDeckOf(').length - text.split('deckGivenOut(await publishedDeckOf(').length
    if (bare) left[name] = bare
  }
  assert.deepEqual(left, OTHERS)
  assert.match(readFileSync(`${app}/server/slate-reports/meteor.js`, 'utf8'), /return \(await publishedDeckOf\(slate\)\) \? slate : null/, 'asked, never handed on')
})

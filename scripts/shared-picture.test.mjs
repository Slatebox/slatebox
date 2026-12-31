// What a chat shows with a link somebody shares: a public slate's picture, a shared link's, and a published presentation's
// (server/common/shared-picture.mjs). Who gets one, what is never in it, and that it goes with what it shows.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/shared-picture.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import test from 'node:test'
import express from 'express'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { designSheets } from '../web/app/imports/api/common/design/page-file.mjs'
import { DESIGN_STARTERS } from '../web/app/imports/api/common/library-designs/index.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { renderSvgToPng, SHARE_PICTURE } from '../web/app/server/common/render-svg.mjs'
import { createSharedPictures, mountSharedPictures, PHOTO_NOTE, publishedPictureSvg, sharedPictureUrl, showsPhoto, slateState } from '../web/app/server/common/shared-picture.mjs'
import { DESK } from '../web/app/server/library/link-card.mjs'
import { librarySlateContent } from '../web/app/server/library/slate-pack.mjs'
import { versionContent } from '../web/app/server/shared-links/versions.mjs'
import { mongoUnavailable } from './rooms-mongo.mjs'
import { LATER, makeDeck, makeLinksWorld, makeSlate, note as linkNote, person } from './shared-links-world.mjs'

const skip = mongoUnavailable()
const source = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const note = (id, text, x, more = {}, lines = []) => ({ options: { id, text, xPos: x, yPos: 0, width: 200, height: 80, backgroundColor: '#ffe28a', opacity: 1, vectorPath: 'rectangle', ...more }, relationships: { associations: lines.map((to) => ({ id: `${id}-${to}`, parentId: id, childId: to })) } })
const board = (at) => ({ kind: 'workshop', version: 1, workshop: {
  version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: at }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] },
} })
const plan = (more = {}) => ({
  _id: 's1', shareId: 'plan', userId: 'ada', revision: 3, lastSaved: 1000, options: { id: 's1', name: 'Hiring plan', isPublic: true, isPrivate: false, isUnlisted: false },
  nodes: [note('a', 'Write the role', 0, {}, ['b']), note('b', 'Meet people', 300), note('c', 'Decide', 600)], ...more,
})
// one collection of one slate that answers as MongoDB does for the queries asked of it, and counts them
const store = (row) => ({
  row, asked: 0,
  async findOne(query) {
    this.asked += 1
    const its = this.row && structuredClone(this.row), at = (path) => path.split('.').reduce((value, key) => value?.[key], its)
    return its && Object.entries(query).every(([path, want]) => (want && typeof want === 'object' ? at(path) !== want.$ne : at(path) === want)) ? its : null
  },
})
const pictures = (slates, more = {}) => {
  const drawn = []
  return { drawn, ...createSharedPictures({ slates, render: async (svg) => { drawn.push(svg); return Buffer.from(`png ${drawn.length}`) }, ...more }) }
}
// (the words are drawn as outlines: a note is known by its mark, and its words by the picture being another one without them)
const has = (svg, id) => svg.includes(`data-note="${id}"`)
const svgOf = async (row) => { const made = pictures(store(row)); await made.slate('plan'); return made.drawn[0] }

test('a public slate has a picture with its words and its name; one that is private or for whoever has the link, or is not there, has none', async () => {
  const svg = await svgOf(plan())
  for (const [at, id] of ['a', 'b', 'c'].entries()) {
    assert.ok(has(svg, id), id)
    const other = plan()
    other.nodes[at].options.text = 'Rest'
    assert.notEqual(await svgOf(other), svg, `the words on ${id}`)
  }
  assert.notEqual(await svgOf(plan({ options: { ...plan().options, name: 'Another plan' } })), svg, 'its name is on it')
  for (const [what, options] of Object.entries({ private: { isPrivate: true }, 'by link': { isUnlisted: true }, 'not public': { isPublic: false }, 'never said': { isPublic: undefined } })) {
    const made = pictures(store(plan({ options: { ...plan().options, ...options } })))
    assert.equal(await made.slate('plan'), null, what)
    assert.equal(made.drawn.length, 0, what)
  }
  const none = pictures(store(null))
  for (const id of ['plan', '', null, { $ne: 1 }, '../plan', 'x'.repeat(81)]) assert.equal(await none.slate(id), null, String(id))
})

test('it says nothing of who made the slate, nor what the slate is described as', async () => {
  const svg = await svgOf(plan())
  assert.equal(await svgOf(plan({ userId: 'bob', orgId: 'O', options: { ...plan().options, description: 'Not for everybody', authorName: 'Ada Lovelace' } })), svg)
})

test('made once for each state of the slate, and gone the moment it is made private or deleted', async () => {
  const slates = store(plan()), made = pictures(slates)
  const first = await made.slate('plan')
  assert.equal(await made.slate('plan'), first)
  assert.equal(made.drawn.length, 1, 'drawn once')
  slates.row.options.isPrivate = true
  assert.equal(await made.slate('plan'), null, 'made private')
  slates.row.options.isPrivate = false
  assert.equal(await made.slate('plan'), first, 'public again, nothing changed on it')
  slates.row.nodes[0].options.text = 'Write the role again'
  slates.row.revision = 4
  assert.notEqual((await made.slate('plan')).etag, first.etag, 'saved since')
  slates.row = null
  assert.equal(await made.slate('plan'), null, 'deleted')
})

test('made private while it is being drawn, it is not drawn', async () => {
  const slates = store(plan()), ask = slates.findOne.bind(slates)
  slates.findOne = async (...args) => { const row = await ask(...args); slates.row.options.isPrivate = true; return row }
  const made = pictures(slates)
  assert.equal(await made.slate('plan'), null)
  assert.equal(made.drawn.length, 0)
})

test('a slate\'s picture shows what a reader of the slate is given', async () => {
  for (const place of ['first', 'further']) {
    const made = (change = () => {}) => {
      const model = board('tray'), row = plan(place === 'first' ? { creative: { revision: 1, model } } : { boards: { b2: { revision: 1, model, origin: { x: 0, y: 900 } } } })
      row.nodes.push(note('answer', 'Quokka sales tripled', 900), note('remark', 'Is this right?', 0, { isComment: true, yPos: 300 }))
      change(row, model.workshop)
      return svgOf(row)
    }
    const as = await made()
    assert.ok(!has(as, 'answer') && !has(as, 'remark'))
    for (const [what, change] of Object.entries({
      'a note that waits': (row) => { Object.assign(row.nodes[3].options, { text: 'Something else altogether', backgroundColor: '#00ff00', xPos: 5000 }) },
      'the chip\'s place': (_, workshop) => { workshop.cards[0].laneId = 'no' },
      'a comment': (row) => { Object.assign(row.nodes[4].options, { text: 'No, it is not', xPos: 9000, yPos: 4000 }) },
      'who is presenting it': (row) => { row.livePresentation = { on: true, deck: { name: 'Quokka', viewpoints: [{ nodeIds: ['a'], narrative: 'tripled' }] } } },
      'how it looked before its style': (row) => { row.options.styleOriginal = { nodes: [note('old', 'Quokka', 0)] } },
    })) assert.equal(await made(change), as, `${place}: ${what}`)
    assert.notEqual(await made((row, workshop) => { row.nodes[1].options.text = 'Meet everybody'; workshop.lanes[1].label = 'perhaps' }), as, `${place}: a note everybody sees`)
  }
  const quiz = (change = () => {}) => { const workshop = structuredClone(buildQuizBoard({ title: 'Quiz', questions: [{ type: 'single', prompt: 'Who?', choices: ['Babbage', 'Lovelace'], answer: 'Lovelace', explain: 'Quokka, in 1843' }] }).workshop); change(workshop); return svgOf(plan({ creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop } } })) }
  const rule = (w) => w.behaviour.rules.find((one) => one.questions?.[0]?.explain).questions[0], as = await quiz()
  for (const change of [(w) => { w.cards[0].laneId = w.quiz.questions[0].lanes.at(-1) }, (w) => { rule(w).keyRef = 'another' }, (w) => { rule(w).explain = 'Another reason altogether' }]) assert.equal(await quiz(change), as, String(change))
  assert.notEqual(await quiz((w) => { w.cards[0].label = 'Another choice' }), as)
})

test('its address names the state of the slate, a board\'s too, and nobody between keeps the picture', async (t) => {
  const row = plan({ creative: { revision: 1, model: board('tray') } }), at = sharedPictureUrl(row, 'https://slatebox.test')
  assert.match(at, /^https:\/\/slatebox\.test\/slate-picture\/plan\/[0-9a-f]{20}\.png$/)
  for (const change of [{ revision: 4 }, { creative: { revision: 1, model: board('yes') } }, { options: { ...row.options, name: 'Another' } }]) assert.notEqual(slateState({ ...row, ...change }), slateState(row))
  const slates = store(row), app = express()
  mountSharedPictures(app, { pictures: pictures(slates), log: () => {} })
  app.use((req, res) => res.status(200).send('the app'))
  const http = createServer(app)
  await new Promise((resolve) => { http.listen(0, '127.0.0.1', resolve) })
  t.after(() => new Promise((resolve) => { http.closeAllConnections(); http.close(resolve) }))
  const get = (path, headers = {}) => fetch(`http://127.0.0.1:${http.address().port}${path}`, { headers })
  const path = new URL(at).pathname, found = await get(path)
  assert.equal(found.status, 200)
  assert.equal(found.headers.get('content-type'), 'image/png')
  assert.equal(found.headers.get('cache-control'), 'private, no-cache, no-transform')
  assert.equal(found.headers.get('cdn-cache-control'), 'no-store')
  assert.equal((await get(path, { 'if-none-match': found.headers.get('etag') })).status, 304)
  assert.equal((await get('/slate-picture/plan/0123456789.png')).status, 200, 'an older address gives the slate as it is')
  slates.row.options.isPrivate = true
  for (const headers of [{}, { 'if-none-match': found.headers.get('etag') }]) {
    const gone = await get(path, headers)
    assert.deepEqual([gone.status, gone.headers.get('cache-control'), await gone.text()], [404, 'no-store', 'There is nothing public at that address.'])
  }
})

test('a published presentation without a style shows its first step, as its visitors see it; one with a photo on it is not drawn here', async () => {
  const slate = plan({ creative: { revision: 1, model: board('tray') } })
  slate.nodes.push(note('answer', 'Quokka sales tripled', 900))
  const row = { name: 'Hiring, in three steps', author: 'Ada Lovelace', showNarrative: true, viewpoints: [['a', 'b', 'answer'], ['c']].map((nodeIds) => ({ nodeIds, narrative: 'Quokka', duration: 3000 })), speakerNotes: [{ text: 'Say it slowly' }] }
  const svg = await publishedPictureSvg({ slate, row })
  assert.deepEqual(['a', 'b', 'c', 'answer'].filter((id) => has(svg, id)), ['a', 'b'])
  assert.equal(await publishedPictureSvg({ slate, row: { ...row, author: 'Bob', speakerNotes: [], viewpoints: row.viewpoints.map((step) => ({ ...step, narrative: 'Other' })) } }), svg, 'nothing of who made it or what they say')
  assert.notEqual(await publishedPictureSvg({ slate, row: { ...row, name: 'Another' } }), svg)
  slate.nodes[0].options.image = 'https://files.slatebox.test/u_1.png'
  assert.equal(showsPhoto(slate), true)
  assert.equal(await publishedPictureSvg({ slate, row }), null)
  assert.equal(await publishedPictureSvg({ slate: null, row }), null)
})

test('a shared link\'s card is drawn from the version it shows, asked for again each time', { skip }, async (t) => {
  const slate = makeSlate()
  slate.nodes = slate.nodes.map((one) => { const { image: _photo, ...options } = one.options; return { ...one, options } })
  slate.nodes.push(linkNote('remark', 'Is this right?', 0, 400, { isComment: true }))
  const world = await makeLinksWorld(t, { slates: [slate], decks: [makeDeck()] }), drawn = []
  const shared = createSharedPictures({ slates: world.db.collection('slates'), render: async (svg) => { drawn.push(svg); return (await renderSvgToPng(svg, SHARE_PICTURE)).png } })
  const server = await world.server({ routes: { pictures: shared } })
  const link = await server.links.share(person('owner'), await world.slate())
  const card = `/s/${link._id}/card.png`, first = await server.get(`${card}?v=1`), png = Buffer.from(await first.arrayBuffer())
  assert.equal(first.status, 200)
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630])
  assert.match(first.headers.get('cache-control'), /private, no-cache/)
  assert.deepEqual(['a', 'b', 'c', 'remark'].filter((id) => has(drawn[0], id)), ['a', 'b', 'c'])
  const [kept] = await world.versions()
  assert.ok(!kept.slate.includes('remark') && !kept.picture.includes('remark'), 'nor is where somebody commented in anything the link keeps')
  assert.equal((await server.get(`${card}?v=1`, { headers: { 'if-none-match': first.headers.get('etag') } })).status, 304)
  assert.equal(drawn.length, 1, 'once per version')

  // a note added later is not on it, until the link is brought up to date
  await world.db.collection('slates').updateOne({ shareId: 'plan' }, { $push: { nodes: linkNote('late', LATER, 100, 700) }, $inc: { revision: 1 } })
  await server.get(card)
  assert.equal(drawn.length, 1)
  await server.links.share(person('owner'), await world.slate())
  await server.get(card)
  assert.equal(drawn.length, 2)
  assert.ok(has(drawn[1], 'late'))

  // the page of its presentation names a picture of its own: the first step
  assert.ok(link.forms.includes('present'))
  await server.get(`${card}?of=present`)
  assert.equal(drawn.length, 3)
  assert.deepEqual(['a', 'b', 'c', 'late'].filter((id) => has(drawn[2], id)), ['a', 'b', 'c'])
  await server.links.turnOff(person('owner'), link._id)
  assert.equal((await server.get(card)).status, 410, 'turned off, its picture is gone')
})

test('a link that gives only its presentation shows the first step or the title alone, never the slate nor the card kept with it', { skip }, async (t) => {
  const slate = makeSlate(), deck = makeDeck()
  slate.nodes = slate.nodes.map((one) => { const { image: _photo, ...options } = one.options; return { ...one, options } })
  slate.nodes.push(linkNote('elsewhere', 'In no step of it', 0, 9000), linkNote('remark', 'Is this right?', 0, 400, { isComment: true }))
  deck.viewpoints = deck.viewpoints.map((step, at) => (at ? step : { ...step, nodeIds: [...step.nodeIds, 'remark'] }))
  const world = await makeLinksWorld(t, { slates: [slate], decks: [deck] }), drawn = []
  let render = async (svg) => { drawn.push(svg); return (await renderSvgToPng(svg, SHARE_PICTURE)).png }
  const fresh = () => createSharedPictures({ slates: world.db.collection('slates'), render: (svg) => render(svg) })
  let shared = fresh()
  const server = await world.server({ routes: { pictures: { link: (...asked) => shared.link(...asked) } } })
  const link = await server.links.share(person('owner'), await world.slate(), { forms: ['present'] })
  await world.db.collection('sharedLinks').updateMany({}, { $set: { forms: ['present'] } }) // (Share itself gives the page of the slate with every link)
  const [kept] = await world.versions(), card = `/s/${link._id}/card.png`
  assert.ok(!JSON.stringify([kept.slides, kept.deck, kept.page]).includes('remark'), 'no step counts where somebody commented')
  assert.ok(kept.slides.steps[0].box, 'its first step can be framed')
  assert.equal((await server.get(card)).status, 200)
  assert.ok(has(drawn[0], 'a') && !has(drawn[0], 'elsewhere') && !has(drawn[0], 'remark'))

  // no step can be framed: its title, and no note of the slate
  const again = async (change) => { await world.db.collection('sharedLinkVersions').updateMany({}, change); shared = fresh() }
  await again({ $unset: { 'slides.steps.$[].box': '' } })
  assert.equal((await server.get(card)).status, 200)
  assert.equal(drawn.length, 2)
  assert.ok(!drawn[1].includes('data-note='), 'the title alone')

  // it cannot be drawn just now, or its maker's page drew the card kept with it: our mark
  render = async () => { throw Object.assign(new Error('busy'), { code: 'busy' }) }
  await again({ $set: { 'files.card.app': true } })
  const none = await server.get(card, { redirect: 'manual' })
  assert.equal(none.status, 302)
  assert.match(none.headers.get('location'), /\/brand\/link-card\.png$/)
  assert.match(none.headers.get('cache-control'), /no-store/)
})

test('a design shows its page in each of them, beside or over its name', async () => {
  const was = process.env.SLATEBOX_DESIGN
  process.env.SLATEBOX_DESIGN = '1'
  try {
    const entry = DESIGN_STARTERS.find((one) => one.slug === 'design-fall-fair'), slate = { ...plan(), ...librarySlateContent(entry, applyPlanToJSON).slate }
    slate.options = { ...slate.options, name: 'School fair', isPublic: true, isPrivate: false, isUnlisted: false }
    const ids = slate.nodes.map((one) => one.options.id), row = { _id: 'd', name: 'School fair', showNarrative: true, viewpoints: [{ nodeIds: ids.slice(0, 9), narrative: '' }, { nodeIds: ids.slice(9), narrative: '' }] }
    const version = await versionContent({ slate, row }), links = pictures(store(null)), link = { _id: 'l', version: 1 }
    await links.link(link, async () => version)
    await links.link(link, async () => version, { present: true })
    const all = [await svgOf(slate), ...links.drawn, await publishedPictureSvg({ slate, row })]
    assert.equal(all.length, 4)
    for (const [at, svg] of all.entries()) assert.ok(svg.includes(`fill="${DESK}"`), `on its ground: ${at}`)

    // a presentation shows the page it starts on, also when another suits a picture better
    const pages = designSheets(slate.nodes).sheets, best = pages.find(({ frame }) => frame.width / frame.height >= 1.2) ?? pages[0], other = pages.find((page) => page !== best)
    assert.ok(other, 'it has several pages')
    const inside = ({ frame }) => slate.nodes.map((one) => one.options).filter((o) => o.xPos >= frame.x && o.yPos >= frame.y && o.xPos + o.width <= frame.x + frame.width && o.yPos + o.height <= frame.y + frame.height).map((o) => o.id)
    const its = inside(other), theirs = inside(best).filter((id) => !its.includes(id))
    assert.ok(its.length && theirs.length)
    const only = await versionContent({ slate, row: { ...row, viewpointsManuallyChanged: { updated: [true], deleted: [] }, viewpoints: [{ nodeIds: its, narrative: '' }] } })
    for (const forms of [['view', 'present'], ['present']]) {
      const shown = pictures(store(null))
      await shown.link({ ...link, forms }, async () => only, { present: true })
      assert.deepEqual([its.some((id) => has(shown.drawn[0], id)), theirs.some((id) => has(shown.drawn[0], id))], [true, false], String(forms))
    }
  } finally {
    if (was === undefined) delete process.env.SLATEBOX_DESIGN
    else process.env.SLATEBOX_DESIGN = was
  }
})

test('a card its maker\'s own page drew, with their photos, stays; and one that cannot be drawn gives way to the one kept', { skip }, async (t) => {
  const world = await makeLinksWorld(t), asked = []
  const server = await world.server({ routes: { pictures: { link: async (link) => { asked.push(link._id); return null } } } })
  const link = await server.links.share(person('owner'), await world.slate())
  assert.equal((await server.get(`/s/${link._id}/card.png`)).status, 200)
  assert.equal(asked.length, 1)
  await world.db.collection('sharedLinkVersions').updateMany({}, { $set: { 'files.card.app': true } })
  assert.equal((await server.get(`/s/${link._id}/card.png`)).status, 200)
  assert.equal(asked.length, 1)
})

test('the page of a public slate names that picture; one with somebody\'s own photo keeps the picture its editor\'s page took', () => {
  const startup = source('server/startup.js')
  assert.match(startup, /findOne\(\{ _id: shared\._id, \.\.\.PHOTO_NOTE \}/)
  assert.match(startup, /const \{ url: taken = null, soon = false \} = photo \? await pictureLook\(shared/)
  assert.match(startup, /const boardImage = taken \|\| \(shared && sharedPictureUrl\(shared, appOrigin\)\)/)
  assert.deepEqual(Object.keys(PHOTO_NOTE), ['nodes'])
  assert.match(source('server/shared-links/meteor.js'), /pictures: sharedPictures/)
  assert.match(source('server/methods/presentations.js'), /over: !look && overWhat/)
})

// A kept talk is changed by two pages, an agent and a room, in any order, while its board is cleared and answered again. The
// same changes are made to a talk whose board hides nothing (so nothing is refused there: the last save counts). Once the board is answered at the end, both are stored alike:
// every step, every caption, every speaker note. The pages' steps go through the page's own functions before every save.
// A run that fails says its seed and what was done: RUN=<seed> runs that one alone. RUNS=<n> for more of them, FROM=<seed> for others.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { isHiddenLine, marksOf, withoutMarks } from '../web/app/imports/api/common/hidden-lines.mjs'
import { keepNotes, notesForSteps } from '../web/app/imports/api/common/speaker-notes.mjs'
import { waitingNotes } from '../web/app/imports/api/common/waiting-notes.mjs'
import { wordless } from '../web/app/imports/api/common/slate-layout-core.mjs'
import { reconcileViewpoints } from '../web/app/imports/ui/components/presentations/buildFallbackPresentation.mjs'
import { completeDeck } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { newlyHidden, untold } from '../web/app/imports/ui/components/presentations/untold.mjs'
import { workshopScenes } from '../web/app/imports/ui/components/presentations/workshopScenes.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { asStored } = await import('../web/app/server/methods/presentations.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { presentationsSetNotes } = await import('../web/app/server/actions/presentations.mjs')
const { addToStep } = await import('../web/app/server/rooms/steps.mjs')

const { db } = meteor, me = { userId: 'own' }
const page = (method, args) => meteor.call(`presentations.${method}`, me, args)
const tells = (value) => /quokka/i.test(JSON.stringify(value) ?? '')
const board = (at, rule = true) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: at }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: !rule ? [] : [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
const start = () => [note('lane-tray', 'tray', 0, 0), note('lane-yes', 'yes', 300, 0), note('lane-no', 'no', 600, 0), note('card-chip', 'chip', 0, 100), note('intro', 'Your turn', 0, 400), note('two', 'Second', 300, 400), note('answer', 'Quokka sales tripled', 600, 400)]
const everything = start().map((one) => one.options.id)
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><g data-node-id="two"><text>Second</text></g></svg>'
const STEPS = [[everything, 'Welcome all'], [['lane-tray'], 'Where it starts'], [['lane-yes', 'card-chip'], 'Quokka it is'], [['two'], 'Second'], [['two'], 'Quokka it is'], [['answer'], 'The quokka story'], [everything, 'So the quokka won']]
await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
await db.organizations.insertOne({ _id: 'A', name: 'A' })
// (the picture of a published version is drawn a moment later, by others: not here)
const later = globalThis.setTimeout
globalThis.setTimeout = (fn, wait, ...more) => (wait === 100 && /renderShareCard/.test(String(fn)) ? later(() => {}, 0) : later(fn, wait, ...more))

const layoutNow = async () => { const slate = await db.slates.findOne({}); return { slate, layout: wordless(slateLayout({ options: {}, nodes: slate.nodes }).layout, waitingNotes(slate)), scenes: workshopScenes(slate.creative?.model?.workshop) } }
const play = (steps, layout, scenes) => completeDeck(reconcileViewpoints(steps, layout, scenes, { inOrder: true }), layout)

// One talk, its slate and its two pages. hides: whether its board is cleared at all, or stays answered.
async function world(hides) {
  await db.slates.deleteMany({}); await db.slatePresentations.deleteMany({})
  const viewpoints = STEPS.map(([nodeIds, narrative]) => ({ nodeIds, narrative, duration: 3000 }))
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: start(), creative: { revision: 1, model: { kind: 'workshop', workshop: board('yes', hides) } } })
  await db.slatePresentations.insertOne({ _id: 'deck', slateShareId: 'planShare', userId: 'own', orgId: 'A', version: 1, automatic: false, name: 'The quokka talk', description: 'Quokka sales', presentationData: JSON.parse(JSON.stringify(slateLayout({ options: {}, nodes: start() }).layout)),
    viewpoints, speakerNotes: keepNotes(viewpoints, ['Hello', '', 'Quokka, slowly', 'Ask Mia', '', 'Tell the quokka story', '']), viewpointsManuallyChanged: { deleted: [], updated: [] } })
  const pages = [null, null], turn = (at) => (hides ? db.slates.updateOne({ _id: 'plan' }, { $set: { 'creative.model.workshop': board(at) } }) : null)
  const open = async (who) => { const deck = await page('load', { slate: { shareId: 'planShare', name: 'Plan' } }), { layout, scenes } = await layoutNow(); pages[who] = { steps: play(deck.viewpoints, layout, scenes), layout, manual: {} }; return pages[who] }
  // the page takes the slate again when a note is hidden while it is open (prepareSlateSurface.js retakeStage)
  const retake = async (who) => { const one = pages[who]; if (!one) return; const { layout } = await layoutNow(), lost = newlyHidden(one.layout, layout); one.steps = untold(one.steps, lost, layout); if (lost.size) one.layout = layout }
  const save = async (who, steps, more = {}) => { const got = await page('update', { presentationId: 'deck', marks: !pages[who].bare, viewpoints: steps, ...more }); pages[who].steps = steps; pages[who].manual = got }
  return { pages, turn, open, retake, save, hides }
}

// the publish dialog's yes: every line it asked about, left empty
const leftEmpty = async (send) => { try { return await send(null) } catch (error) { if (error?.error !== 'lines-left-out') throw error; return send(error.details.lines.map(({ line }) => ({ line, text: '' }))) } }
const publish = (mine, leftOut) => page('publish', { slateShareId: 'planShare', version: 1, marks: !mine.bare, svg: SVG, rawSVG: '', presentationData: mine.layout, viewpoints: mine.steps, manualViewpointChanges: mine.manual, name: 'Plan', leftOut })
const pick = (random, list) => list[Math.floor(random() * list.length)]
const seeded = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
// (every line written is a new one; the same line twice is in the talk from the start, and comes of copied steps)
const WORDS = ['Now you', 'Quokkas everywhere', 'And then a quokka came', 'All of us', 'Next']

// What is done, as data, so both talks get the same: [what, page, a place in its list, another place, words]
const KINDS = { open: 3, caption: 5, move: 4, remove: 2, copy: 2, duration: 2, clear: 3, answer: 2, late: 1, gone: 1, room: 2, spoken: 2, all: 1, publish: 2, unpublish: 1, name: 1, empty: 1, resumed: 1, ask: 1, reply: 2 }
const SAVES = new Set(['caption', 'empty', 'remove', 'move', 'copy', 'duration', 'publish', 'ask', 'reply'])
const BAG = Object.entries(KINDS).flatMap(([kind, n]) => Array(n).fill(kind))
const planOf = (random) => [['open', 0], ...(random() < 0.8 ? [['clear', 0, random() < 0.5]] : []), ['open', 0], ['open', 1], ...Array.from({ length: 3 + Math.floor(random() * 9) }, (_, n) => [pick(random, BAG), random() < 0.7 ? 0 : 1, random(), random(), `${pick(random, WORDS)}, ${n + 1}`])]

/** One change in one talk. → 'refused' when the page is told to open the presentation again; 'nothing' when there is none to make */
async function make(at, [kind, who, one, other, words], hiddenThere) {
  const mine = at.pages[who], steps = mine?.steps ?? [], i = Math.floor((one ?? 0) * steps.length), j = Math.floor((other ?? 0) * steps.length), but = steps.filter((_, k) => k !== i)
  if (kind === 'open') await at.open(who)
  else if (kind === 'clear') { await at.turn('tray'); if (one) for (const each of [0, 1]) await at.retake(each) }
  else if (kind === 'answer') await at.turn('yes')
  else if (kind === 'late') await db.slates.updateOne({ _id: 'plan' }, { $push: { nodes: note(`late-${Math.floor(one * 1e6)}`, 'A late note', 900 + Math.floor(other * 900), 400) } })
  else if (kind === 'gone') await db.slates.updateOne({ _id: 'plan' }, { $pull: { nodes: { 'options.id': pick(() => one, ['intro', 'two']) } } })
  else if (kind === 'room') { const deck = await deps.latestPresentation('planShare', 'own'); await addToStep(deps, { slate: await db.slates.findOne({}), deck, stepIndex: Math.floor(one * deck.viewpoints.length), add: [pick(() => other, ['intro', 'two', 'answer'])] }) }
  else if (kind === 'spoken' || kind === 'all') {
    const { viewpoints, speakerNotes } = await deps.latestPresentation('planShare', 'own'), said = notesForSteps(viewpoints, speakerNotes), place = Math.floor(one * viewpoints.length)
    const notes = kind === 'all' ? said.map((text, step) => ({ step, text: step === place ? words : text })) : [{ step: place, text: words }]
    await presentationsSetNotes.handler(me, { shareId: 'planShare', notes }, { deps, now: () => 1, resource: await db.slates.findOne({}) })
  } else if (kind === 'name') await page('update', { presentationId: 'deck', marks: true, name: words })
  else if (kind === 'unpublish') await page('unpublish', { presentationId: 'deck' })
  else if (!mine || !steps.length) return 'nothing'
  // (a live talk led again after a reload: its deck comes back as followers have it, without marks)
  else if (kind === 'resumed') { mine.steps = withoutMarks(steps); mine.bare = true }
  else try {
    if (kind === 'caption') await at.save(who, steps.map((step, k) => (k === i ? { ...step, narrative: words } : step)), { updatedViewpoint: { ...steps[i], narrative: words }, before: steps[i] })
    else if (kind === 'empty') { if (hiddenThere(who, i)) return 'nothing'; const bare = { ...steps[i], narrative: '' }; delete bare.hiddenWords; await at.save(who, steps.map((step, k) => (k === i ? bare : step)), { updatedViewpoint: bare, before: steps[i] }) }
    else if (kind === 'duration') await at.save(who, steps.map((step, k) => (k === i ? { ...step, duration: 1000 + Math.round(other * 9000) } : step)))
    else if (kind === 'move') await at.save(who, [...but.slice(0, j), steps[i], ...but.slice(j)])
    else if (kind === 'copy') await at.save(who, [...steps.slice(0, j), { ...steps[i], sid: undefined }, ...steps.slice(j)]) // (a step of its own)
    else if (kind === 'remove') { if (steps.length < 4) return 'nothing'; await at.save(who, but, { deletedViewpoint: steps[i] }) }
    else if (kind === 'publish') await leftEmpty((leftOut) => publish(mine, leftOut))
    // the dialog, left open while others save: its question, then other words for one of its lines
    else if (kind === 'ask') { mine.asked = null; try { await publish(mine, null) } catch (error) { if (error?.error !== 'lines-left-out') throw error; mine.asked = error.details.lines; return 'asked' } }
    else if (kind === 'reply') {
      const line = pick(() => one, (mine.asked ?? []).filter(({ what, step }) => what === 'step' && step !== null)), said = mine.asked; mine.asked = null
      if (!line) return 'nothing'
      mine.replied = line.step
      try { await publish(mine, said.map(({ line: mark }) => ({ line: mark, text: mark === line.line ? words : '' }))) } catch (error) { if (error?.error === 'lines-left-out') return 'asked again'; throw error }
      // (the page reads the presentation again once it is published with other words)
      const { replied } = mine; await at.open(who); at.pages[who].replied = replied
    }
  } catch (error) { if (['presentation-changed', 'step-gone'].includes(error?.error)) return 'refused'; throw error }
  return 'done'
}
// (a step the page makes anew for a note that is hidden just then, because nobody wrote one, is called that: nobody's words)
// (or by its lane, and how many cards lay in it)
const unnamed = (words) => (words === 'A note on its own' ? 'Quokka sales tripled' : words.replace(/^(tray|yes|no) — with \d+ related notes?$/, '$1'))
const madeUp = (words) => /^(?:tray|yes|no)$/.test(words)
// what is stored in the end: all of it, but for which card lay in which lane when a page saved
const cardless = (ids) => ids.map(String).filter((id) => !id.startsWith('card-')).sort()
async function kept() {
  const row = await asStored(await db.slatePresentations.findOne({ _id: 'deck' })), words = {}
  const go = (nodes) => (nodes || []).forEach((one) => { if (one.nodeId === 'answer') words[one.nodeId] = one.description; go(one.childrenNodes) })
  go((typeof row.presentationData === 'string' ? JSON.parse(row.presentationData) : row.presentationData).nodes)
  return JSON.parse(JSON.stringify({ name: row.name, description: row.description, steps: row.viewpoints.map(({ nodeIds, narrative, duration }) => ({ duration: madeUp(unnamed(narrative)) ? null : duration, narrative: unnamed(narrative), nodeIds: cardless(nodeIds) })), notes: notesForSteps(row.viewpoints, row.speakerNotes),
    byHand: Boolean(row.viewpointsManuallyChanged?.updated?.length), words, published: Boolean(row.isPublished) }))
}

/** The plan in a talk whose board is cleared, then in one whose board stays answered. Refused there: opened again in both. */
async function run(plan) {
  const hidden = await world(true), did = [], others = [false, false], bare = [false, false]
  for (const one of plan) {
    const [kind, who] = one, visible = (page_, i) => !String(hidden.pages[page_]?.steps[i]?.narrative ?? '').trim() && Boolean(STEPS.length)
    const was = kind === 'empty' ? visible(who, Math.floor(one[2] * (hidden.pages[who]?.steps.length ?? 0))) : false
    const blank = (hidden.pages[who]?.steps ?? []).map((step) => (isHiddenLine(step, 'narrative') ? 'blank' : marksOf(step).narrative ? 'written' : ''))
    const got = await make(hidden, one, () => was)
    // (refused only when the deck was changed since this page read it)
    if (got === 'refused') { assert.ok(others[who] || bare[who], `refused for nothing: ${JSON.stringify(one)}`); await hidden.open(who); others[who] = false; bare[who] = false }
    else if (kind === 'open') { others[who] = false; bare[who] = false } else if (kind === 'resumed') bare[who] = true
    if (kind === 'room') others[0] = others[1] = true
    // (the publish window's words are a change the other page has not read: the same line typed over there is refused, 2026-12-24)
    if (kind === 'reply' && got === 'done') { others[who] = false; bare[who] = false; others[1 - who] = true }
    else if (SAVES.has(kind) && got === 'done') others[1 - who] = true
    did.push([got, was, blank, hidden.pages[who]?.replied])
    const row = await db.slatePresentations.findOne({ _id: 'deck' })
    assert.equal(/hiddenWords|captionHidden/.test(JSON.stringify(row)), false, 'a mark is stored')
  }
  await hidden.turn('yes'); const end = await kept()
  const plain = await world(false), over = new Map(), newest = (line, says) => { let now = line; for (let i = 0; i < 20 && !says.has(now) && over.has(now); i += 1) now = over.get(now); return now }
  for (const [n, one] of plan.entries()) {
    const [got, was, blank, replied] = did[n], [kind, who, place, , words] = one, mine = plain.pages[who]
    if (got === 'done' && SAVES.has(kind) && mine) {
      // the one rule that is another: a line this page had hidden, which somebody wrote over since, keeps those newer words
      const says = new Set((await db.slatePresentations.findOne({ _id: 'deck' })).viewpoints.map((step) => step.narrative)), at_ = Math.floor(place * mine.steps.length)
      const typed = kind === 'caption' && blank[at_] ? mine.steps[at_].narrative : null
      mine.steps = mine.steps.map((step, k) => { const line = blank[k] === 'blank' ? newest(step.narrative, says) : step.narrative; return line === step.narrative ? step : { ...step, narrative: line } })
      if (typed !== null && typed !== words) over.set(typed, words)
    }
    if (got === 'refused') await plain.open(one[1])
    else if (got === 'asked') mine.question = mine.steps.map((step) => step.narrative)
    else if (kind === 'reply' && got === 'done') { const { viewpoints } = await db.slatePresentations.findOne({}), line = newest(mine.question[replied], new Set(viewpoints.map((step) => step.narrative))), now = (steps) => steps.map((step) => (step.narrative === line ? { ...step, narrative: words } : step)); mine.steps = now(mine.steps); await db.slatePresentations.updateOne({ _id: 'deck' }, { $set: { viewpoints: now(viewpoints) } }); await publish(mine, null); over.set(line, words); await plain.open(who) }
    else if (got === 'done') assert.notEqual(await make(plain, one, () => was), 'refused', 'the control refuses nothing')
  }
  assert.deepEqual(end, await kept())
  return did.filter(([got]) => got === 'refused').length
}

// (by name, each as it was found; [what, page, place, other place, words] over the seven steps above)
const at = (i, of = STEPS.length) => (i + 0.5) / of
const NAMED = {
  'a lane\'s step, its card put back when the board was cleared: another caption changed': [['clear', 0, false], ['open', 0], ['caption', 0, at(3), 0, 'Now you']],
  'an overview, a note added to the slate since: another caption changed': [['clear', 0, false], ['late', 0, 0.3, 0.3], ['open', 0], ['caption', 0, at(3), 0, 'Now you']],
  'an overview, a note taken off the slate since: another caption changed': [['clear', 0, false], ['gone', 0, 0], ['open', 0], ['caption', 0, at(3), 0, 'Now you']],
  'two saves on one page: the opening goes to the end, then another caption changes': [['clear', 0, false], ['open', 0], ['move', 0, at(0), 0.99], ['caption', 0, at(2), 0, 'Now you']],
  'a room\'s note joins the hidden step while the page is open, then another caption changes': [['clear', 0, false], ['open', 0], ['room', 0, at(5), 0], ['caption', 0, at(3), 0, 'Now you']],
  'published from a page after the card went back': [['clear', 0, false], ['open', 0], ['publish', 0]],
  'the publish dialog answered after another page moved the steps': [['clear', 0, false], ['open', 0], ['open', 1], ['ask', 0], ['move', 1, at(2), 0], ['reply', 0, 0, 0, 'Now you']],
  'a live talk led again after a reload: a caption changed': [['clear', 0, false], ['open', 0], ['resumed', 0], ['caption', 0, at(3), 0, 'Now you'], ['caption', 0, at(3), 0, 'Now you']],
  'a caption emptied by somebody who saw it': [['open', 0], ['empty', 0, at(2)], ['clear', 0, true], ['open', 0], ['caption', 0, at(3), 0, 'Now you']],
  'the board cleared while the page is open: another caption changed': [['open', 0], ['clear', 0, true], ['caption', 0, at(3), 0, 'Now you']],
}
for (const [name, plan] of Object.entries(NAMED)) test(name, async () => { await run(plan) })

test('any changes, in any order, by two pages, an agent and a room: everything is kept', async () => {
  const only = Number(process.env.RUN) || 0, runs = only ? 1 : Number(process.env.RUNS) || 3000, first = only || Number(process.env.FROM) || 1, log = console.log
  console.log = () => {}
  let refused = 0
  try {
    for (let seed = first; seed < first + runs; seed += 1) {
      const plan = planOf(seeded(seed))
      try { refused += await run(plan) } catch (error) { error.message = `RUN=${seed}\n${plan.map((one) => JSON.stringify(one)).join('\n')}\n${error.message}`; throw error }
    }
  } finally { console.log = log }
  console.log(`${runs} runs, ${refused} saves refused`)
})

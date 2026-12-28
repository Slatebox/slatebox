// What visitors see of a presentation changes on Publish alone (server/methods/published-deck.mjs). One published by the version
// before (scripts/fixtures/published-rows, made by scripts/lib/published-rows.mjs) plays to them as it did, whole, and none of its
// owner's saves makes it shorter. The server's own methods, over the stubs' database.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/published-waits.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { meteor } from './meteor-stubs.mjs'
import { clone, me, opened, publish, seenAs, visitor, world } from './lib/published-rows.mjs'
import { notesForSteps, stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'
import { changedHere, publishOffer } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'

const from = (version) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/published-rows/${version}.json.gz`, import.meta.url))))
const BEFORE = { ...from('2.78.0'), ...Object.fromEntries(Object.entries(from('2.80.1')).map(([name, one]) => [`${name}, by 2.80.1`, one])) }
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/presentations.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { presentationsSetStyle } = await import('../web/app/server/actions/presentations.mjs')
const { onLiftSaved } = await import('../web/app/server/tips/deck.mjs')
const { db } = meteor

const played = (row) => row.deck?.steps ?? row.viewpoints
const said = (steps) => steps.map(({ narrative }) => narrative || '')
const update = (change) => meteor.call('presentations.update', me, clone({ presentationId: 'p', marks: true, ...change }))
const raw = async () => clone(await db.slatePresentations.findOne({ _id: 'p' }))
const mine = async () => clone((await meteor.call('presentations.forPlayer', me, { slateShareId: 'planShare', asPublished: false })).presentations[0])
/** The words of a step, as the page saves them under Edit step. */
async function type(k, words, open = null) {
  const page = open ?? await opened(), before = clone(page.viewpoints[k])
  page.viewpoints[k] = { ...page.viewpoints[k], narrative: words }
  return update({ viewpoints: page.viewpoints, updatedViewpoint: { ...page.viewpoints[k], at: k }, before })
}
const raise = async (k) => { const steps = played(await opened()); return update({ scenes: [{ step: k, notes: stepKey(steps[k]), ...(steps[k].sid && { sid: steps[k].sid }), set: { turn: 45 } }] }) }
const wear = async (style) => presentationsSetStyle.handler({ kind: 'user', userId: 'own', isAnonymous: false }, { shareId: 'planShare', style }, { deps, now: () => 20, resource: await db.slates.findOne({ _id: 'plan' }) })

test('one published by the version before plays to its visitors as it did, and none of its words are new to them', async () => {
  assert.ok(Object.keys(BEFORE).length >= 27)
  for (const [name, { row, slate, seen }] of Object.entries(BEFORE)) {
    await world(slate, row)
    const now = await visitor()
    assert.equal(seenAs(now), seen, name)
    assert.equal(now.stepWords, undefined, `${name}: its steps' words were never shown, and are not now`)
    assert.deepEqual(await raw(), row, `${name}: whoever only opens it writes nothing`)
  }
})

test('its owner opens every one of them whole, and no save writes fewer steps than it had', async () => {
  for (const [name, { row, slate }] of Object.entries(BEFORE)) {
    await world(slate, row)
    const many = played(row).length, page = await opened()
    assert.equal(played(page).length, many, name)
    await type(1, 'Written now')
    const kept = await raw()
    assert.deepEqual([played(kept).length, Boolean(kept.deck)], [many, Boolean(row.deck)], `${name}: after a save`)
    assert.equal(seenAs(await visitor()), BEFORE[name].seen, `${name}: visitors have it as it was`)
    await publish(await opened())
    const up = await visitor()
    assert.deepEqual([played(up).length, said(up.viewpoints)[1], up.stepWords], [many, 'Written now', true], `${name}: published again`)
  }
})

test('a line Slatebox made up before goes when its owner opens it; what somebody typed, or the agent wrote, stays', async () => {
  const open = async (name) => { await world(BEFORE[name].slate, BEFORE[name].row); return opened() }
  const auto = await open('planned by itself'), was = BEFORE['planned by itself'].row
  const shown = (row) => row.viewpoints.filter((step) => step.layout !== 'focus').map(({ narrative }) => narrative || '')
  assert.ok(shown(was).some(Boolean), 'there were some')
  assert.deepEqual(shown(auto).filter(Boolean), [])
  assert.equal(auto.direction.closing, '')
  assert.deepEqual(auto.viewpoints.map(({ nodeIds, duration }) => [nodeIds, duration]), was.viewpoints.map(({ nodeIds, duration }) => [nodeIds, duration]))
  assert.deepEqual(shown(await open('one line typed')).filter(Boolean), ['We open in May'])
  // one they had open under Edit step and saved as it was
  const { row, slate } = BEFORE['planned by itself'], k = row.viewpoints.findIndex((step) => step.layout !== 'focus' && step.narrative)
  await world(slate, { ...row, viewpointsManuallyChanged: { deleted: [], updated: [{ ...row.viewpoints[k], duration: 9000 }] } })
  assert.deepEqual(shown(await opened()).filter(Boolean), [row.viewpoints[k].narrative])
  const agent = BEFORE['planned by the agent'].row
  assert.deepEqual(said((await open('planned by the agent')).viewpoints), said(agent.viewpoints))
  // a push-in says what stands on the slate under its note
  const deep = (row) => said(row.viewpoints.filter((step) => step.layout === 'focus'))
  assert.deepEqual(deep(auto), deep(was))
  // and published, visitors get what its owner sees
  await open('planned by itself'); await publish(await opened())
  assert.deepEqual(shown(await visitor()).filter(Boolean), [])
})

test('whatever is changed on a published one waits for Publish: words, order, scenes, a style; its settings do not', async () => {
  const { row, slate } = BEFORE['planned by the agent'], changes = {
    words: () => type(1, 'Not for them yet'),
    order: async () => { const page = await opened(), [one] = page.viewpoints.splice(1, 1); page.viewpoints.splice(2, 0, one); await update({ viewpoints: page.viewpoints, updatedViewpoint: { ...one, at: 2, after: page.viewpoints[1].sid ?? null } }) },
    'a step taken off': async () => { const page = await opened(), [gone] = page.viewpoints.splice(1, 1); await update({ viewpoints: page.viewpoints, deletedViewpoint: { ...gone, at: 1 } }) },
    'a scene': () => raise(1),
    'a scene after a step': async () => { const steps = played(await opened()); await update({ addScene: { step: 1, notes: stepKey(steps[1]), ...(steps[1].sid && { sid: steps[1].sid }) } }) },
    'a style': () => wear('stage'),
  }
  for (const again of [false, true]) for (const [name, change] of Object.entries(changes)) {
    await world(slate, row)
    if (again) await publish(await opened())
    const was = await visitor(), { snapshotGeneration: generation } = await raw(), what = `${name}${again ? ', published by this version' : ''}`
    assert.equal((await mine()).changedSince, undefined, what)
    await change()
    const now = await visitor()
    assert.deepEqual(now, was, `${what}: visitors`)
    assert.doesNotMatch(JSON.stringify(now), /Not for them yet/)
    assert.equal((await mine()).changedSince, true, `${what}: its owner is told`)
    assert.equal((await raw()).snapshotGeneration, generation, `${what}: nor is its picture on a link made again`)
    await type(2, 'And another'); assert.deepEqual(await visitor(), was, `${what}: and after the next one`)
    await publish(await opened())
    const up = await visitor()
    assert.notDeepEqual(played(up), played(was), `${what}: published`)
    assert.equal((await mine()).changedSince, undefined, `${what}: nothing waits any more`)
  }
  await world(slate, row); await update({ autoplayOnPublish: true, isPublic: true }); await update({ name: 'Another name' })
  const now = await visitor()
  assert.deepEqual([now.autoplayOnPublish, now.isPublic, now.name], [true, true, 'Another name'])
  assert.equal((await mine()).changedSince, undefined)
})

test('whoever presents their own to everyone has it as it is now; its visitors, and a teammate who presents it, as it was published', async () => {
  const { row, slate } = BEFORE['planned by the agent']
  await world(slate, row); await publish(await opened()); await raise(1); await type(1, 'Not for them yet')
  await db.users.insertOne({ _id: 'ben', orgId: 'A', teams: [{ orgId: 'A', owner: false, via: 'invite' }], profile: { firstName: 'Ben' }, emails: [{ address: 'ben@example.com', verified: true }] })
  await db.slateAccess.insertOne({ _id: 'g1', slateId: 'plan', userId: 'ben', owningUserId: 'own', orgId: 'A', type: 'private', slateAccessPermissionId: 'EDIT' })
  const ben = { userId: 'ben' }, plays = async (who, how) => (await meteor.call('presentations.forPlayer', who, { slateShareId: 'planShare', asPublished: true, ...how })).presentation
  const live = { live: true }, now = await plays(me, live), others = await Promise.all([[me], [me, { forPlayback: true }], [ben], [ben, live], [ben, { forPlayback: true }], [{ userId: null }, live], [{ userId: null }]].map((one) => plays(...one)))
  assert.deepEqual([said(now.viewpoints)[1], Boolean(now.viewpoints[1].lift)], ['Not for them yet', true])
  for (const deck of others) assert.deepEqual([said(deck.viewpoints)[1], Boolean(deck.viewpoints[1].lift)], [said(row.viewpoints)[1], false])
})

test('at their own public link the author has what visitors have, and is told that changes wait; visitors are told nothing', async () => {
  // (as the page asks: PresentPublishedSlate.jsx publishedDeck)
  const page = readFileSync('imports/ui/components/PresentPublishedSlate.jsx', 'utf8'), asked = Function('slateShareId', `return ${/forPlayer, (\{[^}]*\})\)/.exec(page)[1]}`)('planShare')
  const link = (who) => meteor.call('presentations.forPlayer', who, asked), nobody = { userId: null }
  for (const [name, { row, slate }] of Object.entries(BEFORE)) {
    await world(slate, row); await publish(await opened())
    const up = await link(nobody)
    assert.equal((await link(me)).waits, undefined, `${name}: nothing waits`)
    await type(1, 'Not for them yet')
    const own = await link(me), theirs = await link(nobody)
    assert.deepEqual(seenAs(own.presentation), seenAs(up.presentation), `${name}: its author`)
    assert.doesNotMatch(JSON.stringify(own.presentation), /Not for them yet/, name)
    assert.deepEqual([own.waits, 'waits' in theirs], [true, false], name)
    await publish(await opened())
    assert.deepEqual([(await link(me)).waits, said((await link(me)).presentation.viewpoints)[1]], [undefined, 'Not for them yet'], `${name}: published`)
  }
  // one that nobody published is nobody's to play at the link, nor its author's
  const { row, slate } = BEFORE['planned by the agent']
  await world(slate, row); await meteor.call('presentations.unpublish', me, { presentationId: 'p' }); await type(1, 'Not for them yet')
  for (const who of [me, nobody]) { const answer = await link(who); assert.deepEqual([answer.presentation ?? null, answer.waits], [null, undefined]) }
})

test('a mark of an earlier publishing is known: one the version before published in the meantime plays what that one wrote', async () => {
  const { row, slate } = BEFORE['planned by the agent']
  await world(slate, row); await publish(await opened()); await type(1, 'Not for them yet')
  // (the version before knows nothing of the mark, and leaves it where it is)
  await db.slatePresentations.updateOne({ _id: 'p' }, { $set: { snapshotGeneration: 'its own' } })
  assert.equal(said((await visitor()).viewpoints)[1], 'Not for them yet')
  assert.equal((await visitor()).stepWords, undefined)
  // taken down, nothing of it is left
  await meteor.call('presentations.unpublish', me, { presentationId: 'p' })
  assert.equal('publishedAs' in await raw(), false)
})

test('the names of steps, and who chose what of them, go to nobody with a published one; nor does the mark', async () => {
  const { row, slate } = BEFORE['planned by the agent']
  await world(slate, row); await raise(1); await type(1, 'By hand'); await publish(await opened())
  const kept = await raw()
  assert.ok(kept.viewpoints.every(({ sid }) => sid) && kept.viewpoints[1].hand && kept.viewpoints[1].lift.set)
  for (const who of [{ userId: null }, { userId: 'somebody' }, me]) {
    const { presentation } = await meteor.call('presentations.forPlayer', who, { slateShareId: 'planShare', asPublished: true })
    for (const steps of [presentation.viewpoints, presentation.direction?.steps ?? [], presentation.deck?.steps ?? []]) assert.ok(steps.every((step) => !('sid' in step) && !('hand' in step) && !['set', 'auto', 'chosen'].some((key) => key in (step.lift ?? {}))))
    assert.equal('publishedAs' in presentation, false)
    assert.equal(presentation.viewpoints[1].lift.turn, 45, 'the scene itself does')
  }
  assert.equal('publishedAs' in await mine(), false)
})

test('publishing it again for its author, while they changed it, is for them to do', async () => {
  const { row, slate } = BEFORE['planned by the agent']
  await world(slate, row)
  await db.users.insertOne({ _id: 'ben', orgId: 'A', teams: [{ orgId: 'A', owner: false, via: 'invite' }], profile: { firstName: 'Ben' }, emails: [{ address: 'ben@example.com', verified: true }] })
  await db.slateAccess.insertOne({ _id: 'g1', slateId: 'plan', userId: 'ben', owningUserId: 'own', orgId: 'A', type: 'private', slateAccessPermissionId: 'EDIT' })
  const ben = { userId: 'ben' }, was = await visitor()
  await type(1, 'Not for them yet')
  await assert.rejects(meteor.call('presentations.publishAgain', ben, { slateShareId: 'planShare' }), { error: 'presentation-changed-since' })
  assert.deepEqual(await visitor(), was)
  await meteor.call('presentations.publishAgain', me, { slateShareId: 'planShare' })
  assert.equal(said((await visitor()).viewpoints)[1], 'Not for them yet')
})

test('a copy of the slate comes with the presentation as visitors have it', async () => {
  const { row, slate } = BEFORE['planned by the agent']
  await world(slate, row); await publish(await opened()); await type(1, 'Not for them yet')
  const up = await deps.publishedPresentation('planShare')
  await db.slates.insertOne({ ...clone(slate), _id: 'copy', shareId: 'copyShare' })
  await deps.copyPresentation(up, { shareId: 'copyShare', sourceShareId: 'planShare', user: { _id: 'own', orgId: 'A' }, now: 30, whole: true })
  const copy = await db.slatePresentations.findOne({ slateShareId: 'copyShare' })
  assert.equal('stepWords' in copy, false)
  assert.deepEqual(said(copy.viewpoints), said(row.viewpoints))
  assert.doesNotMatch(JSON.stringify(copy), /Not for them yet/)
})

test('one published before the words of its steps were seen can be published again for them, unchanged', async () => {
  for (const [name, unseen] of [['one line typed', true], ['planned by the agent', true], ['planned by itself', undefined], ['in calm', undefined]]) {
    await world(BEFORE[name].slate, BEFORE[name].row)
    const row = await mine()
    assert.deepEqual([row.wordsUnseen, row.changedSince], [unseen, undefined], name)
    if (!unseen) continue
    await db.slatePresentations.updateOne({ _id: 'p' }, { $set: { showNarrative: false } })
    assert.equal((await mine()).wordsUnseen, undefined, `${name}: they are not shown at all`)
    await db.slatePresentations.updateOne({ _id: 'p' }, { $set: { showNarrative: true } })
    assert.deepEqual([publishOffer([row], 1).again, publishOffer([row], 1).label], [true, 'Publish again'], name)
    await publish(await opened())
    assert.equal((await mine()).wordsUnseen, undefined, `${name}: published again`)
    assert.equal((await visitor()).stepWords, true, name)
  }
})

test('Publish says that changes wait, and can be pressed', () => {
  const decks = [{ _id: 'a', version: 1, isPublished: true }, { _id: 'b', version: 2 }]
  assert.equal(publishOffer(decks, 1).again, undefined)
  assert.equal(changedHere(decks, 'a', { autoplayOnPublish: true }), decks, 'a setting is there at once')
  assert.equal(changedHere(decks, 'b', { viewpoints: [] }), decks, 'nobody visits that one')
  const now = changedHere(decks, 'a', { scenes: [{}] }), offer = publishOffer(now, 1)
  assert.deepEqual([offer.published, offer.again, offer.label], [true, true, 'Publish changes'])
  assert.match(offer.tooltip, /as you published it/)
  assert.equal(changedHere(now, 'a', { scenes: [{}] }), now)
})

test('a step somebody put in 3D is told once, with who and where; a turn, or other words, are not', async (t) => {
  const { row, slate } = BEFORE['planned by the agent'], told = []
  onLiftSaved((...what) => told.push(what))
  t.after(() => onLiftSaved(undefined))
  await world(slate, row)
  await type(1, 'Words'); assert.deepEqual(told, [])
  await raise(1); assert.deepEqual(told, [['own', 'planShare']])
  await raise(1); await type(2, 'More words'); assert.equal(told.length, 1)
  await raise(2); assert.equal(told.length, 2)
})

test('what the presenter wrote for a step is that step\'s by its name from Publish on, also of two steps over the same notes', async () => {
  const { row, slate } = BEFORE['planned by the agent'], { sid: _none, ...step } = row.viewpoints[1]
  const two = [row.viewpoints[0], { ...step, narrative: 'First of two' }, { ...step, narrative: 'Second of two' }, ...row.viewpoints.slice(2)].map(({ sid: _sid, ...one }) => one)
  await world(slate, { ...row, viewpoints: two, direction: { ...row.direction, steps: two.map(({ nodeIds, layout }) => ({ nodeIds, layout })) }, speakerNotes: [1, 2].map((at) => ({ at, key: stepKey(two[at]), text: `say ${at}` })) })
  await publish(await opened())
  const { viewpoints, speakerNotes } = await raw(), of = (words) => viewpoints.find(({ narrative }) => narrative === words).sid
  assert.deepEqual(speakerNotes.map(({ sid, text }) => [sid, text]), [[of('First of two'), 'say 1'], [of('Second of two'), 'say 2']])
})

test('of two steps over the same notes the first is taken out: what the presenter wrote for the other stays with it', async () => {
  const { row, slate } = BEFORE['planned by the agent'], { sid: _none, ...step } = row.viewpoints[1]
  const two = [row.viewpoints[0], { ...step, narrative: 'First of two' }, { ...step, narrative: 'Second of two' }, ...row.viewpoints.slice(2)].map(({ sid: _sid, ...one }) => one)
  await world(slate, { ...row, viewpoints: two, direction: { ...row.direction, steps: two.map(({ nodeIds, layout }) => ({ nodeIds, layout })) }, speakerNotes: [1, 2].map((at) => ({ at, key: stepKey(two[at]), text: `say ${at}` })) })
  const page = await opened(), [gone] = page.viewpoints.splice(1, 1)
  await update({ viewpoints: page.viewpoints, deletedViewpoint: { ...gone, at: 1 } })
  const now = await raw()
  assert.equal(said(now.viewpoints)[1], 'Second of two')
  assert.equal(notesForSteps(now.viewpoints, now.speakerNotes)[1], 'say 2')
})

for (const door of ['saved', 'published']) test(`a step taken out is back from a page that knows no names, and ${door}: what the presenter wrote for it is there again`, async () => {
  const { row, slate } = BEFORE['planned by the agent'], unnamed = (steps) => steps.map(({ sid: _sid, ...step }) => step)
  await world(slate, { ...row, speakerNotes: [{ at: 2, key: stepKey(row.viewpoints[2]), text: 'say 2' }] })
  const page = await opened(), whole = unnamed(page.viewpoints), [gone] = page.viewpoints.splice(2, 1)
  await update({ viewpoints: page.viewpoints, deletedViewpoint: { ...gone, at: 2 } })
  assert.ok(!notesForSteps((await raw()).viewpoints, (await raw()).speakerNotes).includes('say 2'), 'nobody else says them')
  await (door === 'saved' ? update({ viewpoints: whole, updatedViewpoint: { ...whole[2], at: 2 } }) : publish({ ...await opened(), viewpoints: whole }))
  const now = await raw()
  assert.deepEqual(now.viewpoints.map(stepKey), whole.map(stepKey))
  assert.deepEqual(notesForSteps(now.viewpoints, now.speakerNotes).map((text, k) => text && `${k}: ${text}`).filter(Boolean), ['2: say 2'])
})

test('a page of the version before moves a step in a style: it is moved as asked, or refused and nothing is written', async () => {
  // (such a page sends steps without names, in the order it has them, which after a plan of Slatebox\'s own is not the order the style plays)
  const words = ({ nodeIds, narrative }) => `${[nodeIds].flat().join(' ')}|${narrative || ''}`
  let moved = 0, refused = 0
  for (const [name, { row, slate }] of Object.entries(BEFORE)) {
    if (!row.deck) continue
    const list = row.viewpoints
    for (const [from, to] of [[2, 1], [1, 3], [list.length - 1, 1]]) {
      if (from >= list.length || to >= list.length) continue
      await world(slate, row)
      const was = await raw(), sent = clone(list), [one] = sent.splice(from, 1)
      sent.splice(to, 0, one)
      const told = await update({ viewpoints: sent, updatedViewpoint: { ...one, at: to }, before: clone(one) }).then(() => null, (error) => error), now = await raw()
      if (told) { refused += 1; assert.match(String(told.error), /^(presentation-changed|step-gone)$/, `${name} ${from} to ${to}: ${told}`); assert.deepEqual(now, was, name); continue }
      moved += 1
      assert.deepEqual(played(now).map(words).sort(), played(was).map(words).sort(), `${name} ${from} to ${to}: none added, none lost`)
      const at = played(now).findIndex((step) => words(step) === words(one)), next = played(now)[at - 1]
      if (sent.filter((step) => words(step) === words(one)).length === 1) assert.equal(next && words(next), words(sent[to - 1]), `${name} ${from} to ${to}: after the step it was put after`)
    }
  }
  assert.ok(moved > 10 && refused > 0, `${moved} moved, ${refused} refused`)
})

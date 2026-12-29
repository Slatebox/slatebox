// The feeds of a whole team end with the place and the right of the person they were opened for, also when no notice of the
// change comes; agent rows that left a page for want of an answer come back once there is one; and what shows the agents
// on a slate is empty once a link's end date passed. A read that fails is never a no: nothing ends on it, and a page is never
// sent the empty answer. On the real sharing rules, with the in-memory database
// (scripts/meteor-stubs.mjs) and a clock moved by hand.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({ service: {} }), execLimits: () => ({}), ensureExecCollections() {} }) // the sealed runner is not needed either
meteor.mock('server/learn/in-flight', {})

// The clock and the waits of the code under test, moved by hand; the regular pass is looked at every ten seconds, as it is live
let at = Date.now()
Date.now = () => at
const { db, Meteor } = meteor
const timers = new Set()
Meteor.setTimeout = (fn, ms) => { const one = { fn, at: at + ms }; timers.add(one); return one }
Meteor.clearTimeout = (one) => { timers.delete(one) }

await import('../web/app/server/publications.js')
const { presentationRights } = await import('../web/app/server/methods/creative-slates.js')
await import('../web/app/server/ideas/meteor.js')
await import('../web/app/server/voting/meteor.js')
const { ANSWER_MS, UNANSWERED_MS } = await import('../web/app/server/link-protection/live-recheck.mjs')
const { recheckSize } = await import('../web/app/server/link-protection/live-recheck-meteor.js')
const { regularPass } = await import('../web/app/server/link-protection/regular-pass-meteor.js')
const { setRecipeHooks } = await import('../web/app/server/recipes-hooks.mjs')
const { onlyKnown } = await import('../web/app/server/common/known-answer.mjs')
const { onceEach } = await import('../web/app/imports/api/common/once-each.mjs')
const { ASK_AGAIN_MS, createKeptFeed } = await import('../web/app/imports/ui/common/kept-feed.mjs')

// what each failed read here writes into the log
const { error: logged } = console
console.error = (...said) => { if (said[0]?.message !== 'not read') logged(...said) }

const settle = async () => { for (let i = 0; i < 40; i += 1) await new Promise((resolve) => { setImmediate(resolve) }) }
let look = at
async function pass(ms) {
  const until = at + ms
  await settle()
  for (;;) {
    const next = [...timers].sort((a, b) => a.at - b.at)[0]
    if (Math.min(next?.at ?? Infinity, look) > until) break
    if (next && next.at <= look) {
      at = Math.max(at, next.at)
      timers.delete(next)
      next.fn()
    } else {
      at = Math.max(at, look)
      look += 10_000
      regularPass.look().catch(() => {})
    }
    await settle()
  }
  at = until
}
const HALF_MINUTE = 31_000
// until the regular pass has just been
let passed = -Infinity
regularPass.also(() => { passed = at })
const justPassed = async () => { while (at - passed > 1000) await pass(1000) }
// (the stand-in's own wait goes by the clock, which stands still here)
const heard = async () => { await meteor.observed(0); await pass(60) }

const TEAM_LISTS = ['organizations', 'orgUsers', 'teamPeople', 'permissions', 'organizationSettings', 'iconPacks']
const PEOPLE_LISTS = ['orgUsers', 'teamPeople']
const open = async (userId, names) => Object.fromEntries(await Promise.all(names.map(async (name) => [name, await meteor.subscribe(name, { userId })])))
const ended = (pages) => Object.entries(pages).filter(([, page]) => page.stopped()).map(([name]) => name).sort()
const close = (pages) => Object.values(pages).forEach((page) => page.stop())

beforeEach(async (t) => {
  t.mock?.method(console, 'warn', () => {})
  meteor.resetDb()
  await db.organizations.insertOne({ _id: 'team1', name: 'Team' })
  await db.users.insertMany(['owner', 'ana', 'ben'].map((_id) => ({ _id, orgId: 'team1', teams: [{ orgId: 'team1' }], profile: { firstName: _id } })))
  await db.permissions.insertMany(['owner', 'ana', 'ben'].map((userId) => ({ _id: `p ${userId}`, userId, orgId: 'team1', claimId: 'canViewUsers' })))
  await db.organizationSettings.insertOne({ _id: 'set', orgId: 'team1', type: 'color' })
  await db.iconPacks.insertOne({ _id: 'pack', orgId: 'team1', visibility: 'org', name: 'Ours', userId: 'owner' })
})
afterEach(() => { comeBack(); timers.clear(); meteor.resetDb() })

for (const [how, notice] of [['heard', heard], ['with its notice lost', () => pass(HALF_MINUTE)]]) {
  test(`out of the team, ${how}: every feed of the team is over, and nobody else's`, async () => {
    const [ana, ben] = [await open('ana', TEAM_LISTS), await open('ben', TEAM_LISTS)]
    for (const name of TEAM_LISTS) assert.ok((await ana[name].now()).length > 0, `${name} sends something`)
    await pass(HALF_MINUTE)
    assert.deepEqual([ended(ana), ended(ben)], [[], []], 'nothing changed')
    await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'team2', teams: [{ orgId: 'team2' }] } })
    await notice()
    assert.deepEqual([ended(ana), ended(ben)], [[...TEAM_LISTS].sort(), []])
    // asked for again they are the new team's
    const again = await open('ana', TEAM_LISTS)
    assert.deepEqual((await again.organizations.now()).map((row) => row._id), [])
    assert.deepEqual((await again.teamPeople.now()).map((row) => row._id), [])
    close(again)
    close(ben)
    await settle()
    assert.equal(recheckSize().seats, 0, 'nothing is watched once it is closed')
  })

  test(`without the claim to see the team's people, ${how}: those lists are over, the others stay`, async () => {
    const [ana, ben] = [await open('ana', TEAM_LISTS), await open('ben', TEAM_LISTS)]
    await pass(1000)
    await db.permissions.deleteOne({ _id: 'p ana' })
    await notice()
    assert.deepEqual([ended(ana), ended(ben)], [[...PEOPLE_LISTS].sort(), []])
    const again = await open('ana', PEOPLE_LISTS)
    assert.deepEqual([await again.orgUsers.now(), await again.teamPeople.now()], [[], []])
    for (const pages of [ana, ben, again]) close(pages)
  })
}

for (const [how, notice] of [['heard', heard], ['with its notice lost', () => pass(HALF_MINUTE)]]) {
  test(`in the team by a class, then in full, and back, ${how}: the feeds of the team and of its look are over each time, and asked again they are the other`, async () => {
    await db.organizationSettings.insertOne({ _id: 'logo', orgId: 'team1', type: 'logo', value: { logoType: 'squareLogo', url: 'https://files.example/crest.png' } })
    const as = (role) => db.users.updateOne({ _id: 'ana' }, { $set: { teams: [{ orgId: 'team1', ...(role && { role }) }] } })
    const BOTH = ['organizationSettings', 'organizations']
    const now = async (page) => (await page.organizationSettings.now()).map((row) => row._id).sort()
    const record = async (page) => Object.keys((await page.organizations.now())[0]).filter((name) => !['_id', 'createdOn', 'name'].includes(name)).length > 0
    await db.organizations.updateOne({ _id: 'team1' }, { $set: { members: 3 } })
    await as('coteacher')
    let ana = await open('ana', BOTH)
    assert.deepEqual([await now(ana), await record(ana)], [['set'], false])
    for (const [role, rows] of [[null, ['logo', 'set']], ['student', ['set']]]) {
      await pass(1000)
      assert.deepEqual(ended(ana), [])
      await as(role)
      await notice()
      assert.deepEqual(ended(ana).sort(), BOTH)
      ana = await open('ana', BOTH)
      assert.deepEqual([await now(ana), await record(ana)], [rows, role === null])
    }
    close(ana)
  })
}

test('a person\'s place in their team is watched once, whatever they have open of it', async () => {
  const ana = await open('ana', TEAM_LISTS)
  assert.deepEqual([recheckSize().seats, recheckSize().watches], [1, 1])
  close(ana)
})

const EVERY = ['slates', 'slateAccess', 'users', 'permissions', 'projects', 'projectAccess', 'rosterIdentities', 'rosterClasses', 'rosterConnections', 'organizations', 'guestViews']
/** Every read of the database fails, or of these collections; what is watched already is still heard, as it is live. → the way back */
let comeBack = () => {}
function away(names = EVERY) {
  const fails = async () => { throw new Error('not read') }
  const cursor = { toArray: fails, next: fails, sort: () => cursor, limit: () => cursor, project: () => cursor }
  const kept = names.flatMap((name) => ['find', 'findOne'].map((read) => [name, read, db[name][read]]))
  for (const [name, read] of kept) db[name][read] = read === 'find' ? () => cursor : fails
  for (const one of names.flatMap((name) => meteor.observing(name))) {
    const { collection } = one.cursor
    const [, , find] = kept.find(([name, read]) => name === collection._name && read === 'find') ?? []
    if (find) one.cursor.collection = Object.create(collection, { raw: { value: { find } } })
  }
  comeBack = () => { for (const [name, read, fn] of kept) db[name][read] = fn }
  return comeBack
}

/** Something of theirs is written that takes nothing away. */
let given = 0
const touch = (userId) => db.permissions.insertOne({ _id: `other ${given += 1}`, userId, orgId: 'team1', claimId: `can${given}` })
/** The change is heard, and what is asked then is asked while these cannot be read. → the way back */
async function askedWhile(names, change, ms) {
  const back = away(names)
  let failed = 0
  for (const name of names) for (const read of ['find', 'findOne']) { const fails = db[name][read]; db[name][read] = (...given) => { failed += 1; return fails(...given) } }
  await change()
  await heard()
  await pass(ms)
  assert.ok(failed > 1, 'it was asked, and more than once')
  return back
}

test('two pages of one person open at the same moment: while nothing can be read no list of the team ends on either', async () => {
  const pages = await Promise.all([open('ana', TEAM_LISTS), open('ana', TEAM_LISTS)])
  await pass(1000)
  const back = await askedWhile(EVERY, () => touch('ana'), UNANSWERED_MS - 5000)
  assert.deepEqual(pages.map(ended), [[], []], 'not known is not a no')
  back()
  await pass(5000)
  assert.deepEqual(pages.map(ended), [[], []])
  for (const page of pages) close(page)
})

for (const [what, names] of [['every read', EVERY], ['reading the person', ['users']], ['reading their claims', ['permissions']], ['reading the rosters', ['rosterIdentities']]]) {
  test(`${what} fails while someone's place in their team is asked about: no list of the team ends, and each ends with the right after it`, async () => {
    const ana = await open('ana', TEAM_LISTS)
    await pass(1000)
    const back = await askedWhile(names, () => touch('ana'), UNANSWERED_MS - 5000)
    assert.deepEqual(ended(ana), [], 'not known is not a no')
    back()
    await pass(5000)
    assert.deepEqual(ended(ana), [])
    for (const name of TEAM_LISTS) assert.ok((await ana[name].now()).length > 0, `${name} is still there`)
    await pass(UNANSWERED_MS * 3)
    assert.deepEqual(ended(ana), [], 'an answer came: nothing is counted on from before it')
    await db.permissions.deleteOne({ _id: 'p ana' })
    await heard()
    assert.deepEqual(ended(ana), [...PEOPLE_LISTS].sort())
    close(ana)
  })
}

test('without an answer for longer than anything stays open on, the lists end; asked for then they fail, and are never empty', async () => {
  const ana = await open('ana', TEAM_LISTS)
  await pass(1000)
  const back = await askedWhile(EVERY, () => touch('ana'), UNANSWERED_MS * 3 + ANSWER_MS)
  assert.deepEqual(ended(ana), [...TEAM_LISTS].sort())
  for (const name of [...TEAM_LISTS, 'claims']) await assert.rejects(meteor.subscribe(name, { userId: 'ana' }), /not read/, name)
  back()
  const again = await open('ana', TEAM_LISTS)
  for (const name of TEAM_LISTS) assert.ok((await again[name].now()).length > 0, name)
  close(again)
})

test('the claim cannot be read as the lists of people are opened: they fail; someone without a team, or not signed in, is answered', async () => {
  for (const names of [['permissions'], ['rosterIdentities']]) {
    const back = away(names)
    for (const name of PEOPLE_LISTS) await assert.rejects(meteor.subscribe(name, { userId: 'ana' }), /not read/, name)
    back()
  }
  await db.users.insertOne({ _id: 'alone' })
  for (const userId of ['alone', 'gone', null]) {
    for (const name of TEAM_LISTS) {
      const page = await meteor.subscribe(name, { userId })
      assert.equal(name === 'organizations' || name === 'iconPacks' || page.ready, true, `${name} of ${userId}`)
      assert.deepEqual(await page.now(), [], `${name} of ${userId}`)
      page.stop()
    }
  }
})

// Meteor's client and Tracker, as far as a tracker's subscriptions go (ddp-client): what the server ends is told to onStop,
// and runs its reader again only if it was ready and ready() was read.
function client(feed) {
  let running = null
  class Dependency {
    constructor() { this.readers = new Set() }
    depend() { if (running) this.readers.add(running) }
    changed() { const { readers } = this; this.readers = new Set(); for (const one of readers) one() }
  }
  const open = new Map()
  const sent = []
  const subscribe = (name, callbacks) => {
    let sub = open.get(name)
    if (!sub) { sub = { ready: false, deps: new Dependency() }; open.set(name, sub); sent.push(name) }
    Object.assign(sub, callbacks)
    if (sub.ready) callbacks.onReady()
    return { ready() { sub.deps.depend(); return sub.ready } }
  }
  const nosub = (name, error) => { const sub = open.get(name); open.delete(name); if (sub.ready) sub.deps.changed(); sub.onStop(error) }
  const ready = (name) => { const sub = open.get(name); sub.ready = true; sub.onReady(); sub.deps.changed() }
  const seen = []
  const keptFeed = createKeptFeed({ subscribe, Dependency, setTimer: Meteor.setTimeout, random: () => 0 })
  const run = () => { running = run; seen.push(feed(keptFeed)); running = null }
  run()
  return { sent, seen, nosub, ready, open }
}

test('a list of the page that fails, or ends before it was there, is asked for again, each time later; one that ended is asked for at once', async () => {
  const page = client((keptFeed) => [keptFeed('team'), keptFeed('people')])
  page.ready('people')
  let asked = 2
  for (const wait of [...ASK_AGAIN_MS, ASK_AGAIN_MS.at(-1)]) {
    page.nosub('team', new Error('500'))
    await pass(wait - 1)
    assert.equal(page.sent.length, asked, 'not yet')
    await pass(1)
    assert.deepEqual([page.sent.length, page.sent.at(-1)], [asked += 1, 'team'], 'the other list is left as it is')
  }
  page.nosub('team') // ended by the server without an error, before it was ready
  await pass(ASK_AGAIN_MS.at(-1))
  assert.equal(page.sent.length, asked += 1)
  page.ready('team')
  assert.deepEqual(page.seen.at(-1), [true, true])
  page.nosub('team')
  assert.equal(page.sent.length, asked += 1, 'it was there: at once')
  page.nosub('team', new Error('500'))
  await pass(ASK_AGAIN_MS[0])
  assert.equal(page.sent.length, asked += 1, 'the waits begin anew once it was there')
  assert.equal(timers.size, 0)
})

async function rows() {
  await db.slates.insertOne({ _id: 'S', shareId: 'share', userId: 'owner', orgId: 'team1', sharingRevision: 1, nodes: [], options: { name: 'Plan', isPrivate: true } })
  await db.slateAccess.insertOne({ _id: 'g', slateId: 'S', type: 'private', userId: 'ben', owningUserId: 'owner', slateAccessPermissionId: 'EDIT', accessKey: 'k' })
  await db.aiContent.insertMany([{ _id: 'a1', aid: 'aid', userId: 'owner', slateShareId: 'share', aiDerived: true }, { _id: 'a2', aid: 'aid', userId: 'ben', slateShareId: 'share', aiDerived: true }])
  const page = await meteor.subscribe('aiContent', { userId: 'ben' }, 'aid')
  const now = async () => (await page.now()).map((row) => row._id).sort()
  assert.deepEqual(await now(), ['a1', 'a2'])
  return { page, now }
}
/** The questions go without an answer for longer than anything stays open on. */
async function unanswered(during) {
  const back = away()
  await db.slates.updateOne({ _id: 'S' }, { $inc: { sharingRevision: 1 } })
  await heard().catch(() => {})
  await pass(UNANSWERED_MS * 3 + ANSWER_MS)
  await during()
  back()
}

test('agent rows of other people that left without an answer are given back once there is one', async () => {
  const { page, now } = await rows()
  await unanswered(async () => assert.deepEqual(await now(), ['a2'], 'gone, and their own stay'))
  await pass(HALF_MINUTE)
  assert.deepEqual(await now(), ['a1', 'a2'])
  assert.equal(page.stopped(), false)
  // and they rest on the right as before
  await db.slateAccess.deleteOne({ _id: 'g' })
  await heard()
  assert.deepEqual(await now(), ['a2'])
  page.stop()
  await settle()
  assert.equal(recheckSize().seats, 0)
})

/** One read alone fails, the nth from now on. → { count(): how many there were, back() } */
function oneFails(nth) {
  const kept = EVERY.flatMap((name) => ['find', 'findOne'].map((read) => [name, read, db[name][read]]))
  let count = 0
  const fails = async () => { throw new Error('not read') }
  const cursor = { toArray: fails, next: fails, sort: () => cursor, limit: () => cursor, project: () => cursor }
  for (const [name, read, fn] of kept) db[name][read] = (...given) => ((count += 1) !== nth ? fn(...given) : read === 'find' ? cursor : fails())
  comeBack = () => { for (const [name, read, fn] of kept) db[name][read] = fn }
  return { count: () => count, back: comeBack }
}

test('any one read that fails while a right is asked about ends nothing: a team\'s lists, a slate\'s feeds, for a team\'s admin too', async () => {
  await db.slates.insertOne({ _id: 'S', shareId: 'share', userId: 'owner', orgId: 'team1', projectId: null, sharingRevision: 1, nodes: [], options: { name: 'Plan', isPrivate: true } })
  await db.permissions.insertOne({ _id: 'g', userId: 'ben', orgId: 'team1', claimId: 'admin' })
  await db.comments.insertOne({ _id: 'c', slateId: 'S', nodeId: 'n', createdByUserId: 'owner', text: 'Hello', timestamp: 1 })
  let reads = 1
  for (let nth = 1; nth <= reads; nth += 1) {
    const pages = { ...await open('ben', TEAM_LISTS), comments: await meteor.subscribe('comments', { userId: 'ben' }, { slateId: 'S' }) }
    await pass(1000)
    await touch('ben')
    await db.slates.updateOne({ _id: 'S' }, { $inc: { sharingRevision: 1 } })
    // the watches are told first, and read nothing: the questions' reads alone are counted
    for (const name of EVERY) for (const one of meteor.observing(name)) { const { collection } = one.cursor; const { find } = collection.raw; one.cursor.collection = Object.create(collection, { raw: { value: { find } } }) }
    const one = oneFails(nth)
    await heard()
    await pass(1000)
    one.back()
    await pass(5000)
    assert.deepEqual(ended(pages), [], `read ${nth} of ${one.count()}`)
    if (nth === 1) reads = one.count()
    close(pages)
  }
  assert.ok(reads >= 12, `${reads} reads`)
})

test('whether a slate opens for someone, asked again while one read fails: that is said, never a no', async () => {
  await db.slates.insertOne({ _id: 'S', shareId: 'share', userId: 'owner', orgId: 'team1', projectId: null, sharingRevision: 1, nodes: [], options: { name: 'Plan', isPrivate: true } })
  await db.slateAccess.insertOne({ _id: 'g', slateId: 'S', type: 'private', userId: 'ben', owningUserId: 'owner', slateAccessPermissionId: 'EDIT', accessKey: 'k' })
  const none = oneFails(0)
  assert.deepEqual(await onlyKnown(() => presentationRights('share', 'ben')), { opens: true })
  none.back()
  assert.ok(none.count() >= 4, `${none.count()} reads`)
  for (let nth = 1; nth <= none.count(); nth += 1) {
    const one = oneFails(nth)
    const answer = await onlyKnown(() => presentationRights('share', 'ben')).catch((error) => error.message)
    one.back()
    assert.equal(answer, 'not read', `read ${nth}`)
  }
})

// The same for what is open on a slate: whichever read it is that fails.
for (const [names, place] of [[['slates'], {}], [['users'], {}], [['slateAccess'], {}], [['permissions'], { by: 'claim' }], [['projects'], { by: 'project' }], [['projectAccess'], { by: 'project' }], [EVERY, {}]]) {
  test(`${names === EVERY ? 'every read' : `reading ${names}`} fails while someone's right to a slate is asked about: what they have open there stays, and ends with the right`, async () => {
    const byProject = place.by === 'project'
    await db.projects.insertOne({ _id: 'D', rootId: 'D', parentId: null, ownerId: 'owner', orgId: null, name: 'Plans', sharingRevision: 0 })
    await db.slates.insertOne({ _id: 'S', shareId: 'share', userId: 'owner', orgId: 'team1', projectId: byProject ? 'D' : null, sharingRevision: 1, nodes: [], options: { name: 'Plan', isPrivate: true } })
    const [table, right] = {
      claim: ['permissions', { _id: 'g', userId: 'ben', orgId: 'team1', claimId: 'admin' }],
      project: ['projectAccess', { _id: 'g', projectId: 'D', kind: 'user', userId: 'ben', role: 'editor', orgId: null }],
    }[place.by] ?? ['slateAccess', { _id: 'g', slateId: 'S', type: 'private', userId: 'ben', owningUserId: 'owner', slateAccessPermissionId: 'EDIT', accessKey: 'k' }]
    await db[table].insertOne(right)
    await db.comments.insertOne({ _id: 'c', slateId: 'S', nodeId: 'n', createdByUserId: 'owner', text: 'Hello', timestamp: 1 })
    const page = await meteor.subscribe('comments', { userId: 'ben' }, { slateId: 'S' })
    const share = await meteor.subscribe('slateAccess', { userId: 'owner' }, { slateId: 'S' })
    await pass(1000)
    const back = await askedWhile(names, () => db.slates.updateOne({ _id: 'S' }, { $inc: { sharingRevision: 1 } }), UNANSWERED_MS - 5000)
    assert.deepEqual([page.stopped(), share.stopped()], [false, false], 'not known is not a no')
    back()
    await pass(HALF_MINUTE)
    assert.deepEqual([(await page.now()).length, share.stopped()], [1, false])
    await db[table].deleteOne({ _id: 'g' })
    await db.slates.updateOne({ _id: 'S' }, { $inc: { sharingRevision: 1 } })
    await heard()
    await pass(2000)
    assert.deepEqual([page.stopped(), share.stopped()], [true, false])
    share.stop()
  })
}

test('agent rows that left without an answer stay away when the answer is no, and after the page closed nothing is asked', async () => {
  const one = await rows()
  await unanswered(async () => { await db.slateAccess.deleteOne({ _id: 'g' }) })
  await pass(HALF_MINUTE * 3)
  assert.deepEqual(await one.now(), ['a2'])
  one.page.stop()
  assert.equal(timers.size === 0 || recheckSize().seats === 0, true)
})

for (const name of ['agentPresence.forSlate', 'agentSuggestions.forSlate', 'creativeSlates.state', 'slates.presentationState', 'ideas.forSlate', 'votes.forSlate']) {
  test(`${name}: once a link's end date passed nothing of the slate stays on the page, though nothing marks it`, async () => {
    await justPassed() // the next one comes after the date
    const ends = new Date(at + 8_000)
    await db.slates.insertOne({ _id: 'S', shareId: 'share', userId: 'owner', orgId: 'team1', sharingRevision: 1, nodes: [], creative: { revision: 0, model: { kind: 'moon-gallery', hung: [] } }, options: { name: 'Plan', isUnlisted: true } })
    await db.slateAccess.insertOne({ _id: 'S', slateId: 'S', type: 'unlisted', userId: null, owningUserId: 'owner', slateAccessPermissionId: 'READ', accessKey: 'share', guard: { role: 'READ', expiresAt: ends } })
    await db.agentPresence.insertOne({ _id: 'p1', slateId: 'S', agentKey: 'a', label: 'Agent', status: 'live', targets: [], updatedAt: new Date(at), expiresAt: new Date(at + 86_400_000) })
    await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'team2', teams: [{ orgId: 'team2' }] } })
    const [ana, owner] = [await meteor.subscribe(name, { userId: 'ana' }, 'share'), await meteor.subscribe(name, { userId: 'owner' }, 'share')]
    // (the clock beside the agents' places is only the server's time)
    const rows = async (page) => (await page.now()).filter((row) => row._id !== 'clock').length
    await pass(5_000)
    assert.ok(await rows(ana) > 0 && await rows(owner) > 0, 'open to begin with')
    await pass(4_000)
    assert.equal(await rows(ana), 0)
    assert.ok(await rows(owner) > 0)
    // a later date brings it back, and it ends with that one
    await db.slateAccess.updateOne({ _id: 'S' }, { $set: { guard: { role: 'READ', expiresAt: new Date(at + 90_000) } } })
    await db.slates.updateOne({ _id: 'S' }, { $inc: { sharingRevision: 1 } })
    await heard()
    if (!/ideas|votes/.test(name)) { // (these ask by themselves once a minute, on a timer of their own)
      assert.ok(await rows(ana) > 0)
      await pass(80_000)
      assert.ok(await rows(ana) > 0)
      await pass(11_000)
      assert.equal(await rows(ana), 0)
    }
    ana.stop()
    owner.stop()
    await settle()
    assert.equal(recheckSize().seats, 0)
  })
}

test('agentPresence.forSlate: a slate its recipe opened to anyone with the link is empty at the next pass after the recipe closed it', async (t) => {
  t.after(() => setRecipeHooks({ publicView: async () => null }))
  await db.projects.insertOne({ _id: 'D', rootId: 'D', parentId: null, ownerId: 'owner', orgId: 'team1', name: 'Plans', sharingRevision: 0 })
  await db.slates.insertOne({ _id: 'S', shareId: 'share', userId: 'owner', orgId: 'team1', projectId: 'D', sharingRevision: 1, nodes: [], options: { name: 'Plan', isPrivate: true } })
  await db.agentPresence.insertOne({ _id: 'p1', slateId: 'S', agentKey: 'a', label: 'Agent', status: 'live', targets: [], updatedAt: new Date(at), expiresAt: new Date(at + 86_400_000) })
  let opens = true
  setRecipeHooks({ publicView: async () => (opens ? { repo: 'r' } : null) })
  const page = await meteor.subscribe('agentPresence.forSlate', {}, 'share')
  const rows = async () => (await page.now()).filter((row) => row._id !== 'clock').length
  await pass(HALF_MINUTE * 2)
  assert.equal(await rows(), 1)
  opens = false
  await pass(HALF_MINUTE)
  assert.equal(await rows(), 0)
  page.stop()
})

test('a row that is given again is acted on once', () => {
  const seen = []
  const added = onceEach((doc) => { seen.push(doc._id) })
  for (const _id of ['a', 'b', 'a']) added({ _id })
  assert.deepEqual(seen, ['a', 'b'])
  onceEach((doc) => { seen.push(doc._id) })({ _id: 'a' })
  assert.deepEqual(seen, ['a', 'b', 'a'], 'another observer starts anew')
  // (that the page uses it is read in the text: what it does with a row needs the whole canvas)
  const listener = readFileSync(new URL('../web/app/imports/ui/components/ai/AIContentListener.jsx', import.meta.url), 'utf8')
  assert.match(listener, /\.observe\(\{\n\s*added: onceEach\(async \(doc\) => \{/)
})

// A page asks for a list again at once when the server ended it after it was there (kept-feed.mjs): this does the same, and
// counts how often each list was asked for.
function page(userId, names) {
  const asked = Object.fromEntries(names.map((name) => [name, 0]))
  const pages = {}
  const ask = async (name) => { asked[name] += 1; pages[name] = await meteor.subscribe(name, { userId }) }
  return {
    asked,
    pages,
    async open() { for (const name of names) await ask(name) },
    // each list that ended is asked for again, until none ends any more
    async follow() {
      for (let round = 0; round < 10; round += 1) {
        const over = names.filter((name) => pages[name].stopped())
        if (!over.length) return
        for (const name of over) await ask(name)
        await heard()
      }
      throw new Error('the lists go on ending')
    },
    rows: async () => Object.fromEntries(await Promise.all(names.map(async (name) => [name, (await pages[name].now()).length]))),
    close: () => Object.values(pages).forEach((one) => one.stop()),
  }
}
const sees = (userId) => db.permissions.insertOne({ _id: `p ${userId}`, userId, orgId: 'team1', claimId: 'canViewUsers' })
const seesNot = (userId) => db.permissions.deleteOne({ _id: `p ${userId}` })
const PEOPLE_ROWS = { orgUsers: 2, teamPeople: 3 }

for (const [how, gap] of [['within 50 ms', 50], ['within 5 s', 5000]]) {
  test(`the right to see the team's people goes and comes back ${how}: the lists are there again without a reload`, async () => {
    const ana = page('ana', PEOPLE_LISTS)
    await ana.open()
    assert.deepEqual(await ana.rows(), PEOPLE_ROWS)
    await seesNot('ana')
    await heard()
    assert.deepEqual(ended(ana.pages), [...PEOPLE_LISTS].sort(), 'they end with the right')
    // asked for again while the right is away: nothing
    for (const name of PEOPLE_LISTS) ana.pages[name] = await meteor.subscribe(name, { userId: 'ana' })
    assert.deepEqual(await ana.rows(), { orgUsers: 0, teamPeople: 0 })
    await pass(gap)
    await sees('ana')
    await heard()
    await ana.follow()
    assert.deepEqual(await ana.rows(), PEOPLE_ROWS)
    ana.close()
  })
}

test('the team\'s row of each person says whether somebody got in to the account, a yes or no, and follows it', async () => {
  const account = (_id, more) => db.users.insertOne({ _id, orgId: 'team1', teams: [{ orgId: 'team1', owner: false }], profile: { firstName: _id }, emails: [{ address: `${_id}@work.invalid`, verified: false }], ...more })
  await account('newcomer', { services: { password: { enroll: { token: 'secret-e' } } } })
  await account('joined', { services: { password: { bcrypt: 'secret-b' } } })
  const ana = page('ana', ['teamPeople'])
  await ana.open()
  const row = async (id) => { const { _collection, ...sent } = (await ana.pages.teamPeople.now()).find((one) => one._id === id); return sent }
  assert.deepEqual(await row('joined'), { _id: 'joined', orgId: 'team1', isOrgOwner: false, isDisabled: false, isIn: true })
  assert.deepEqual(await row('newcomer'), { _id: 'newcomer', orgId: 'team1', isOrgOwner: false, isDisabled: false, isIn: false })
  assert.ok(!JSON.stringify(await ana.pages.teamPeople.now()).includes('secret'), 'nothing of how anybody signs in')
  await db.users.updateOne({ _id: 'newcomer' }, { $set: { 'services.resume.loginTokens': [{ when: new Date(at), hashedToken: 'secret-h' }] } })
  await heard()
  assert.equal((await row('newcomer')).isIn, true, 'while the page is open')
  ana.close()
  for (const _id of ['newcomer', 'joined']) await db.users.deleteOne({ _id })
})

test('the right to see the team\'s people is given while the page is open: the lists come', async () => {
  await seesNot('ana')
  const ana = page('ana', PEOPLE_LISTS)
  await ana.open()
  assert.deepEqual(await ana.rows(), { orgUsers: 0, teamPeople: 0 })
  await pass(HALF_MINUTE)
  assert.deepEqual(ended(ana.pages), [], 'nothing ends while the right stays away')
  await sees('ana')
  await heard()
  await ana.follow()
  assert.deepEqual(await ana.rows(), PEOPLE_ROWS)
  ana.close()
})

test('the right to see the team\'s people is taken: the lists are gone at once and stay gone, asked for a few times at most', async () => {
  const ana = page('ana', PEOPLE_LISTS)
  await ana.open()
  await seesNot('ana')
  await heard()
  await ana.follow()
  assert.deepEqual(await ana.rows(), { orgUsers: 0, teamPeople: 0 })
  const before = { ...ana.asked }
  await pass(40_000)
  await ana.follow()
  assert.deepEqual(await ana.rows(), { orgUsers: 0, teamPeople: 0 })
  const more = PEOPLE_LISTS.reduce((sum, name) => sum + ana.asked[name] - before[name], 0)
  assert.ok(more < 8, `asked for again ${more} times in 40 s`)
  assert.equal(more, 0)
  ana.close()
})

test('30 changes of a right in a row: every page holds its team\'s people at the end, asked for under 8 times each in 40 s', async () => {
  const [ana, ben] = [page('ana', PEOPLE_LISTS), page('ben', PEOPLE_LISTS)]
  await ana.open()
  await ben.open()
  for (let i = 0; i < 30; i += 1) {
    await (i % 2 ? sees('ana') : seesNot('ana'))
    await heard()
    await ana.follow()
  }
  // (the last change gave it back)
  const before = { ...ana.asked }
  await pass(40_000)
  await ana.follow()
  assert.deepEqual([await ana.rows(), await ben.rows()], [PEOPLE_ROWS, PEOPLE_ROWS])
  assert.deepEqual(ended(ben.pages), [], 'nobody else\'s list ends')
  const more = PEOPLE_LISTS.reduce((sum, name) => sum + ana.asked[name] - before[name], 0)
  assert.ok(more < 8, `asked for again ${more} times in 40 s`)
  ana.close()
  ben.close()
})

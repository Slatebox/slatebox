// What is open asks its rule again (web/app/server/link-protection/live-recheck.mjs): one watch for each person and slate,
// shared by all they have open; changes close together are one question; what names someone else is not theirs to ask
// about; and whoever may no longer read is out at once, whatever else waits. On a clock of its own.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import './meteor-stubs.mjs' // so that meteor-mutations.test.mjs can load the file under test with a part taken out

const { createLiveRecheck, LATER_MS, MARK_REST_MS, RECHECK_MAX_DELAY_MS, SOON_MS } = await import('../web/app/server/link-protection/live-recheck.mjs')

const settle = async () => { for (let i = 0; i < 30; i += 1) await new Promise((resolve) => { setImmediate(resolve) }) }

function world(options = {}) {
  let clock = 1_000_000
  const timers = new Set()
  const opened = [] // each watch opened, by key
  const tells = new Map()
  const slates = new Map([['S', { _id: 'S', userId: 'own', projectId: 'F' }]])
  const drives = new Map([['F', 'D'], ['D', 'D'], ['G', 'E'], ['E', 'E']])
  const asked = []
  const w = {
    slates, drives, opened, asked, may: new Set(['ana', 'ben', null]), end: null,
    tell: (key, said) => tells.get(key)?.(said),
    listening: () => [...tells.keys()].sort(),
    async pass(ms) {
      const until = clock + ms
      await settle()
      for (;;) {
        const next = [...timers].filter((one) => one.at <= until).sort((a, b) => a.at - b.at)[0]
        if (!next) break
        clock = Math.max(clock, next.at)
        timers.delete(next)
        next.fn()
        await settle()
      }
      clock = until
    },
  }
  const live = createLiveRecheck({
    async open(key, tell) {
      opened.push(key)
      await w.opening?.(key)
      tells.set(key, tell)
      return { stop: () => tells.delete(key) }
    },
    readSlate: async (id) => slates.get(id) ?? null,
    driveIdOf: async (id) => drives.get(id) ?? null,
    teamOf: async () => 'T',
    nextEnd: async () => w.end,
    setTimer: (fn, ms) => { const one = { fn, at: clock + ms }; timers.add(one); return one },
    clearTimer: (one) => { timers.delete(one) },
    now: () => clock,
    ...options,
  })
  /** Opens something as this person. → { ended, leave } */
  w.keep = (userId, name = 'reads', more = {}) => {
    const one = { ended: 0 }
    const kept = live.keep({
      slateId: 'S', userId, name, end: () => { one.ended += 1 },
      ask: async (slate) => { asked.push(`${userId} ${name}`); await w.asking?.(userId); return Boolean(slate) && (slate.userId === userId || w.may.has(userId)) }, ...more,
    })
    return Object.assign(one, kept)
  }
  w.open = async (userId, name, more) => { const one = w.keep(userId, name, more); let over = false; one.ready.then(() => { over = true }); await w.pass(10); assert.equal(over, true, 'open'); return one }
  w.size = live.size
  w.clock = () => clock
  return w
}

test('all a person has open on a slate is one watch, and one question a change; the slate\'s own watches are everyone\'s', async () => {
  const w = world()
  const five = ['1', '2', '3', '4', '5'].map(() => w.keep('ana'))
  await w.pass(10)
  assert.deepEqual(w.asked, ['ana reads'], 'opened together, asked once')
  assert.deepEqual([...w.opened].sort(), ['grants:D', 'named:S', 'person:ana', 'project:D', 'project:F', 'slate:S'])
  await w.open('ben')
  assert.deepEqual(w.opened.filter((key) => !key.startsWith('person:')).length, 5, 'nothing of the slate is watched twice')
  assert.equal(w.size().seats, 2)
  w.asked.length = 0
  w.tell('grants:D', { when: 'soon' })
  await w.pass(100)
  assert.deepEqual(w.asked.sort(), ['ana reads', 'ben reads'])
  w.may.delete('ana')
  w.tell('grants:D', { when: 'now', who: 'ana' })
  await w.pass(0)
  assert.deepEqual(five.map((one) => one.ended), [1, 1, 1, 1, 1], 'all five are over, once each')
  assert.deepEqual(w.listening(), ['grants:D', 'named:S', 'person:ben', 'project:D', 'project:F', 'slate:S'])
  w.keep('ben').leave()
  assert.equal(w.size().seats, 1, 'one left of two: still watched')
})

test('what is opened after it rests on the answer there is, until something is heard; another question is asked alone', async () => {
  let reads = 0
  const w = world()
  const { get } = w.slates
  w.slates.get = (id) => { reads += 1; return get.call(w.slates, id) }
  await w.open('ana')
  const [first, watched] = [reads, w.opened.length]
  const second = await w.open('ana')
  assert.deepEqual([w.asked, reads], [['ana reads'], first], 'nothing is read or asked for it')
  await w.open('ana', 'edits')
  assert.deepEqual([w.asked, reads, w.opened.length], [['ana reads', 'ana edits'], first + 1, watched])
  // one wants another answer than there is: it is asked for, not taken from the others
  const wrong = w.keep('ana', 'edits', { want: false })
  await w.pass(10)
  assert.equal(wrong.ended, 1)
  // heard, and not asked yet: what opens now does not rest on the old answer
  w.asked.length = 0
  w.may.delete('ana')
  w.tell('grants:D', { when: 'later' })
  const late = w.keep('ana')
  await w.pass(10)
  assert.deepEqual([second.ended, late.ended, w.size().seats], [1, 1, 0])
})

test('something heard while a question is being answered: what opens then does not rest on that answer', async () => {
  const w = world()
  await w.open('ben')
  let free = null
  w.asking = (who) => (who === 'ana' && !free ? new Promise((resolve) => { free = resolve }) : null)
  const ana = w.keep('ana')
  await w.pass(10)
  w.tell('grants:D', { when: 'later' })
  free()
  await settle()
  w.may.delete('ana')
  const late = w.keep('ana')
  await w.pass(10)
  assert.deepEqual([ana.ended, late.ended], [1, 1])
})

test('the owner\'s slate: once something is open that asks the owner too, what that rests on is watched', async () => {
  const w = world()
  w.may.add('own')
  await w.open('own')
  assert.deepEqual(w.listening(), ['slate:S'])
  const whole = await w.open('own', 'reads', { whole: true })
  assert.deepEqual(w.listening(), ['grants:D', 'named:S', 'person:own', 'project:D', 'project:F', 'slate:S'])
  assert.equal(whole.ended, 0)
})

test('a row that names someone else is nobody else\'s to ask about', async () => {
  const w = world()
  const ana = await w.open('ana')
  w.asked.length = 0
  for (let i = 0; i < 40; i += 1) { w.tell('grants:D', { when: 'now', who: `new${i}` }); await w.pass(100) }
  assert.deepEqual(w.asked, [])
  w.may.delete('ana')
  w.tell('grants:D', { when: 'now', who: 'ana' })
  await w.pass(0)
  assert.equal(ana.ended, 1)
})

test('changes close together are one question, and a project marked for each one let in is asked about once in a while', async () => {
  const w = world()
  await w.open('ana')
  w.asked.length = 0
  for (let i = 0; i < 30; i += 1) w.tell('grants:D', { when: 'soon' })
  await w.pass(SOON_MS)
  assert.equal(w.asked.length, 1)
  await w.pass(LATER_MS)
  w.asked.length = 0
  // thirty let in, 100 ms apart: each marks the project
  for (let i = 0; i < 30; i += 1) { w.tell('project:D', { when: 'later' }); await w.pass(100) }
  await w.pass(LATER_MS)
  assert.ok(w.asked.length >= 1 && w.asked.length <= 2, `${w.asked.length} times`)
  // a question that comes sooner answers what waited too
  w.asked.length = 0
  w.tell('project:D', { when: 'later' })
  w.tell('grants:D', { when: 'soon' })
  await w.pass(LATER_MS * 2)
  assert.equal(w.asked.length, 1)
})

test('a slate marked again and again is asked about at once, then once a second; a row that names them does not wait for it', async () => {
  const w = world()
  const ana = await w.open('ana')
  w.asked.length = 0
  w.tell('slate:S', { when: 'mark' })
  await w.pass(SOON_MS)
  assert.equal(w.asked.length, 1, 'the first at once')
  for (let i = 0; i < 9; i += 1) { w.tell('slate:S', { when: 'mark' }); await w.pass(100) }
  assert.equal(w.asked.length, 1)
  await w.pass(MARK_REST_MS)
  assert.equal(w.asked.length, 2, 'and what came after it is not forgotten')
  w.tell('slate:S', { when: 'mark' })
  w.may.delete('ana')
  w.tell('named:S', { when: 'now', who: 'ana' })
  await w.pass(0)
  assert.equal(ana.ended, 1)
})

test('while many wait to be asked, whoever was taken out is asked first', async () => {
  const w = world({ atOnce: 1 })
  const many = Array.from({ length: 50 }, (_, i) => `p${i}`)
  for (const who of [...many, 'ana']) w.may.add(who)
  const opened = []
  for (const who of [...many, 'ana']) opened.push(w.keep(who))
  await w.pass(2000)
  let free = null
  w.asking = () => new Promise((resolve) => { free = resolve })
  w.asked.length = 0
  w.tell('slate:S', { when: 'mark' })
  await w.pass(SOON_MS)
  assert.equal(w.size().waiting, 50)
  w.may.delete('ana')
  w.tell('grants:D', { when: 'now', who: 'ana' })
  assert.equal(w.size().waiting, 50, 'nobody waits twice')
  w.asking = null
  free()
  await settle()
  assert.equal(w.asked[1], 'ana reads', 'right after the one that was being asked')
  assert.equal(opened.at(-1).ended, 1)
  assert.equal(w.asked.length, 51, 'and everyone else too')
  assert.equal(opened.filter((one) => one.ended).length, 1)
})

test('what changed while it was being opened is not missed', async () => {
  for (const slow of ['slate:S', 'named:S', 'person:ana', 'project:F', 'project:D', 'grants:D']) {
    const w = world()
    // taken out after the watch was asked for and before it is there: nobody is told
    w.opening = async (key) => { if (key === slow) { await settle(); w.may.delete('ana'); await settle() } }
    const ana = w.keep('ana')
    await w.pass(10)
    for (let i = 0; i < 10; i += 1) await settle()
    assert.equal(ana.ended, 1, slow)
    assert.deepEqual([w.size().seats, w.listening()], [0, []])
  }
})

test('a slate that moves between being read and being watched is asked about where it is', async () => {
  const w = world()
  const places = []
  w.opening = async (key) => { if (key === 'slate:S') { await settle(); w.slates.set('S', { _id: 'S', userId: 'own', projectId: 'G' }) } }
  const ana = w.keep('ana', 'reads', { ask: async (slate) => { places.push(slate.projectId); return true } })
  await w.pass(10)
  for (let i = 0; i < 10; i += 1) await settle()
  assert.deepEqual(places, ['G'])
  assert.deepEqual(w.listening(), ['grants:E', 'named:S', 'person:ana', 'project:E', 'project:G', 'slate:S'])
  ana.leave()
  assert.deepEqual(w.listening(), [])
})

test('one that comes while the others are being asked is asked itself', async () => {
  const w = world()
  await w.open('ana')
  let free = null
  w.asking = () => new Promise((resolve) => { free = resolve })
  w.tell('grants:D', { when: 'soon' })
  await w.pass(SOON_MS)
  const late = w.keep('ana', 'edits')
  let ready = false
  late.ready.then(() => { ready = true })
  await w.pass(10)
  assert.equal(ready, false, 'the round before it does not count for it')
  w.asking = null
  free()
  await settle()
  assert.equal(ready, true)
  assert.ok(w.asked.includes('ana edits'))
})

test('a slate that moves is followed to its project, and the one it left says nothing about it', async () => {
  const w = world()
  const ana = await w.open('ana')
  w.slates.get('S').projectId = 'G'
  w.tell('slate:S', { when: 'soon' })
  await w.pass(SOON_MS)
  assert.deepEqual(w.listening(), ['grants:E', 'named:S', 'person:ana', 'project:E', 'project:G', 'slate:S'])
  // its folder goes to another project
  w.drives.set('G', 'D')
  w.tell('project:G', { when: 'soon' })
  await w.pass(SOON_MS)
  assert.deepEqual(w.listening(), ['grants:D', 'named:S', 'person:ana', 'project:D', 'project:G', 'slate:S'])
  w.slates.get('S').projectId = null
  w.may.delete('ana')
  w.tell('slate:S', { when: 'soon' })
  await w.pass(SOON_MS)
  assert.equal(ana.ended, 1)
  assert.deepEqual(w.listening(), [])
})

test('a slate in no project: a claim or a team its reader loses is asked about too', async () => {
  const w = world()
  w.slates.get('S').projectId = null
  const ana = await w.open('ana')
  assert.deepEqual(w.listening(), ['named:S', 'person:ana', 'slate:S'])
  w.may.delete('ana')
  w.tell('person:ana', { when: 'now' })
  await w.pass(0)
  assert.equal(ana.ended, 1)
})

test('the owner reads their own slate: only whose it is is watched, and once it is someone else\'s they are asked', async () => {
  const w = world()
  const own = await w.open('own')
  assert.deepEqual(w.listening(), ['slate:S'])
  // the Share window: the owner is asked too
  const manages = await w.open('own', 'manages', { whole: true, ask: async (slate) => slate?.userId === 'own' })
  assert.equal(w.listening().length, 6)
  manages.leave()
  w.slates.get('S').userId = 'ben'
  w.tell('slate:S', { when: 'soon' })
  await w.pass(SOON_MS)
  assert.equal(own.ended, 1)
})

test('what an editor is sent ends when they are a reader, and what a reader is sent when they are an editor', async () => {
  const w = world()
  const edits = new Set(['ana'])
  const one = (who, want) => w.open(who, 'edits', { ask: async () => edits.has(who), want })
  const reads = await w.open('ana')
  const [ana, ben] = [await one('ana', true), await one('ben', false)]
  w.tell('grants:D', { when: 'soon' })
  await w.pass(SOON_MS)
  assert.deepEqual([ana.ended, ben.ended], [0, 0])
  edits.delete('ana')
  edits.add('ben')
  w.tell('grants:D', { when: 'now', who: 'ana' })
  w.tell('grants:D', { when: 'now', who: 'ben' })
  await w.pass(0)
  assert.deepEqual([ana.ended, ben.ended, reads.ended], [1, 1, 0])
})

test('a link\'s end date: a moment after it, everyone there is asked; a far one is waited for a day at a time', async () => {
  const w = world()
  w.end = w.clock() + 60_000
  const visitor = await w.open(null)
  assert.deepEqual(w.listening(), ['grants:D', 'named:S', 'project:D', 'project:F', 'slate:S'])
  w.may.delete(null)
  await w.pass(59_000)
  assert.equal(visitor.ended, 0)
  await w.pass(1_100)
  assert.equal(visitor.ended, 1)
  const far = world()
  far.end = far.clock() + 400 * RECHECK_MAX_DELAY_MS
  await far.open('ana')
  far.asked.length = 0
  await far.pass(RECHECK_MAX_DELAY_MS)
  assert.equal(far.asked.length, 1)
})

test('not known is no: a question or a watch that fails ends what waits on it, and leaves nothing behind', async () => {
  const w = world()
  const ana = await w.open('ana')
  w.asking = () => { throw new Error('the database is away') }
  w.tell('grants:D', { when: 'soon' })
  await w.pass(SOON_MS)
  assert.equal(ana.ended, 1)
  w.asking = null
  w.opening = () => { throw new Error('the database is away') }
  const again = w.keep('ana')
  await w.pass(10)
  assert.equal(again.ended, 1)
  assert.deepEqual([w.size(), w.listening()], [{ seats: 0, watches: 0, waiting: 0, working: 0 }, []])
  // and the next one opens as if nothing had happened
  w.opening = null
  assert.equal((await w.open('ana')).ended, 0)
  // left while its watches are being set: they are let go
  const gone = world()
  let free = null
  gone.opening = () => new Promise((resolve) => { free = resolve })
  const left = gone.keep('ana')
  await gone.pass(10)
  left.leave()
  gone.opening = null
  free()
  await settle()
  assert.deepEqual([gone.size().seats, gone.size().watches, gone.listening()], [0, 0, []])
})

test('a deleted slate, a project and a person\'s projects', async () => {
  const w = world()
  const ana = await w.open('ana')
  w.slates.delete('S')
  w.tell('slate:S', { when: 'now' })
  await w.pass(0)
  assert.equal(ana.ended, 1)
  const roles = new Set(['ana'])
  const project = await w.open('ana', 'opens', { slateId: null, projectId: 'F', ask: async () => roles.has('ana') })
  assert.deepEqual(w.listening(), ['grants:D', 'person:ana', 'project:D', 'project:F'])
  const list = await w.open('ana', 'list', { slateId: null, ask: async () => roles.has('ana') })
  assert.deepEqual(w.listening(), ['given:ana', 'grants:D', 'person:ana', 'project:D', 'project:F', 'team:T'])
  roles.clear()
  w.tell('person:ana', { when: 'now' })
  await w.pass(0)
  assert.deepEqual([project.ended, list.ended, w.listening()], [1, 1, []])
})

test('a list of projects: the mark of each is heard, once in a while, and of a project another list of theirs adds', async () => {
  const w = world()
  const may = new Set(['D', 'E'])
  const list = (...projectIds) => w.open('ana', `list ${projectIds}`, { slateId: null, projectIds, ask: async () => { w.asked.push(projectIds.join()); return projectIds.every((id) => may.has(id)) } })
  const first = await list('D')
  assert.deepEqual(w.listening(), ['given:ana', 'person:ana', 'project:D', 'team:T'])
  const both = await list('D', 'E')
  assert.deepEqual(w.listening(), ['given:ana', 'person:ana', 'project:D', 'project:E', 'team:T'])
  w.asked.length = 0
  // a class filling up marks its project again and again
  for (let i = 0; i < 10; i += 1) { w.tell('project:E', { when: 'later' }); await w.pass(100) }
  await w.pass(LATER_MS)
  assert.deepEqual(w.asked.sort(), ['D', 'D,E'])
  may.delete('E')
  w.tell('project:E', { when: 'later' })
  await w.pass(LATER_MS)
  assert.deepEqual([first.ended, both.ended], [0, 1], 'each list is its own question')
  w.tell('given:ana', { when: 'now' })
  await w.pass(0)
  assert.deepEqual(w.listening(), ['given:ana', 'person:ana', 'project:D', 'team:T'])
  first.leave()
  assert.deepEqual(w.listening(), [])
})

test('the regular pass has one entry for each person and slate, where the slate is now, and none for its owner', async () => {
  const entries = new Set()
  const w = world({ regular: { add: async ({ slate, userId }, check) => { const one = { at: slate.projectId, userId, check }; entries.add(one); return () => entries.delete(one) } } })
  const ana = await w.open('ana')
  await w.open('ana', 'edits')
  await w.open('own')
  assert.deepEqual([...entries].map((one) => `${one.userId} ${one.at}`), ['ana F'])
  w.slates.get('S').projectId = 'G'
  w.tell('slate:S', { when: 'soon' })
  await w.pass(SOON_MS)
  assert.deepEqual([...entries].map((one) => `${one.userId} ${one.at}`), ['ana G'])
  // a change nobody was told of
  w.may.delete('ana')
  const [one] = entries
  one.check()
  await w.pass(SOON_MS)
  assert.equal(ana.ended, 1)
  assert.equal(entries.size, 0)
})

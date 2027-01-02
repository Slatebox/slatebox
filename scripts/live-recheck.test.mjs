// What is open asks its rule again (web/app/server/link-protection/live-recheck.mjs): one watch for each person and slate,
// shared by all they have open; changes close together are one question; what names someone else is not theirs to ask
// about; and whoever may no longer read is out at once, whatever else waits. On a clock of its own.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import './meteor-stubs.mjs' // so that meteor-mutations.test.mjs can load the file under test with a part taken out

const { ANSWER_MS, ASK_AGAIN_MS, AT_MOST, createLiveRecheck, HOLD_MS, LATER_MS, MARK_REST_MS, MOST_MS, PASS_AGAIN_MS, RECHECK_MAX_DELAY_MS, SOON_MS, UNANSWERED_MS } = await import('../web/app/server/link-protection/live-recheck.mjs')

const { createRegularPass } = await import('../web/app/server/link-protection/regular-pass.mjs')
const settle = async () => { for (let i = 0; i < 30; i += 1) await new Promise((resolve) => { setImmediate(resolve) }) }

function world(options = {}) {
  let clock = 1_000_000
  const timers = new Set()
  const opened = [] // each watch opened, by key
  const stopped = [] // and each let go
  const tells = new Map()
  const slates = new Map([['S', { _id: 'S', userId: 'own', projectId: 'F' }]])
  const drives = new Map([['F', 'D'], ['D', 'D'], ['G', 'E'], ['E', 'E']])
  const asked = []
  const w = {
    slates, drives, opened, stopped, asked, may: new Set(['ana', 'ben', null]), end: null,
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
  w.timer = (fn, ms) => { const one = { fn, at: clock + ms }; timers.add(one); return one }
  const live = createLiveRecheck({
    async open(key, tell) {
      opened.push(key)
      await w.opening?.(key)
      if (!tells.has(key)) tells.set(key, tell)
      return { stop: () => { stopped.push(key); if (tells.get(key) === tell) tells.delete(key) } }
    },
    readSlate: async (id) => slates.get(id) ?? null,
    driveIdOf: async (id) => drives.get(id) ?? null,
    teamOf: async () => 'T',
    nextEnd: async () => w.end,
    setTimer: w.timer,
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

const away = () => { throw new Error('the database is away') }
const silent = () => new Promise(() => {})

test('nothing is opened on a question or a watch that fails, and nothing is left behind', async () => {
  for (const broken of [away, silent]) {
    const w = world()
    w.asking = broken
    const first = w.keep('ana')
    // one that wants a no does not get one from a failure either
    const other = w.keep('ana', 'edits', { want: false })
    await w.pass(ANSWER_MS * 2)
    assert.deepEqual([first.ended, other.ended], [1, 1])
    w.asking = null
    w.opening = broken
    const again = w.keep('ana')
    await w.pass(ANSWER_MS)
    assert.equal(again.ended, 1)
    assert.deepEqual([w.size(), w.listening()], [{ seats: 0, watches: 0, waiting: 0, working: 0 }, []])
    // and the next one opens as if nothing had happened
    w.opening = null
    assert.equal((await w.open('ana')).ended, 0)
    // one more, while its question cannot be read: that one only
    w.asking = broken
    const late = w.keep('ana', 'edits')
    await w.pass(ANSWER_MS)
    assert.deepEqual([late.ended, w.size().seats], [1, 1])
  }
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

test('what is open stays while its question gets no answer for a moment, and ends when none comes in half a minute', async () => {
  // whatever the answer needs, failing or never coming back
  const parts = {
    question: (w, broken) => { w.asking = broken },
    slate: (w, broken) => { w.broken.readSlate = broken },
    project: (w, broken) => { w.broken.driveIdOf = broken },
    'end date': (w, broken) => { w.broken.nextEnd = broken },
    watch: (w, broken) => { w.opening = broken; if (broken) w.slates.get('S').projectId = w.slates.get('S').projectId === 'F' ? 'G' : 'F' },
  }
  const withParts = () => {
    const broken = {}
    let w = null
    const part = (name, or) => async (...args) => (broken[name] ? broken[name]() : or(...args))
    w = world({
      readSlate: part('readSlate', (id) => w.slates.get(id) ?? null),
      driveIdOf: part('driveIdOf', (id) => w.drives.get(id) ?? null),
      nextEnd: part('nextEnd', () => null),
    })
    return Object.assign(w, { broken })
  }
  for (const [name, breaks] of Object.entries(parts)) {
    for (const broken of [away, silent]) {
      const what = `${name}, ${broken === away ? 'failing' : 'silent'}`
      const w = withParts()
      const ana = await w.open('ana')
      const { size } = w
      breaks(w, broken)
      w.tell('slate:S', { when: 'soon' })
      await w.pass(500)
      breaks(w, null)
      await w.pass(ANSWER_MS + ASK_AGAIN_MS + 100)
      assert.equal(ana.ended, 0, what)
      w.asked.length = 0
      await w.pass(UNANSWERED_MS * 2)
      assert.deepEqual([ana.ended, w.asked], [0, []], `${what}: answered, and quiet after`)
      // for good
      breaks(w, broken)
      w.tell('slate:S', { when: 'soon' })
      await w.pass(UNANSWERED_MS - 100)
      assert.equal(ana.ended, 0, what)
      await w.pass(100 + SOON_MS)
      assert.equal(ana.ended, 1, what)
      await w.pass(ANSWER_MS)
      assert.deepEqual([size(), w.listening()], [{ seats: 0, watches: 0, waiting: 0, working: 0 }, []], what)
    }
  }
})

test('answers that are slow, or that fail now and then, end nothing', async () => {
  const w = world()
  const ana = await w.open('ana')
  let turn = 0
  w.asking = () => { turn += 1; if (turn % 3) away() }
  for (let i = 0; i < 30; i += 1) { w.tell('grants:D', { when: 'soon' }); await w.pass(UNANSWERED_MS / 6) }
  assert.equal(ana.ended, 0)
})

test('reads that all answer, but take more than half a minute together: over at half a minute', async () => {
  let slow = false
  const pause = () => (slow ? new Promise((resolve) => { w.timer(resolve, ANSWER_MS - 1000) }) : null)
  const w = world({ readSlate: async (id) => { await pause(); return w.slates.get(id) }, driveIdOf: async (id) => { await pause(); return w.drives.get(id) }, nextEnd: async () => { await pause(); return null } })
  const ana = await w.open('ana')
  slow = true
  w.asking = pause
  w.tell('grants:D', { when: 'now' })
  await w.pass(UNANSWERED_MS - 100)
  assert.equal(ana.ended, 0)
  await w.pass(100)
  assert.equal(ana.ended, 1)
})

test('a no ends what it is about at once, while another question of theirs gets no answer', async () => {
  const w = world()
  const reads = await w.open('ana')
  let stuck = false
  const edits = await w.open('ana', 'edits', { ask: async () => (stuck ? silent() : true) })
  stuck = true
  w.may.delete('ana')
  w.tell('grants:D', { when: 'now', who: 'ana' })
  await w.pass(0)
  assert.deepEqual([reads.ended, edits.ended], [1, 0])
  await w.pass(UNANSWERED_MS)
  assert.equal(edits.ended, 1)
})

test('as many questions as are asked at a time get no answer: the next in line is asked all the same', async () => {
  const w = world()
  const many = Array.from({ length: 20 }, (_, i) => `p${i}`)
  for (const who of many) w.may.add(who)
  const opened = await Promise.all(many.map(async (who) => w.keep(who)))
  const ana = w.keep('ana')
  await w.pass(100)
  w.asking = (who) => (who === 'ana' ? null : silent())
  for (const who of many) w.tell(`person:${who}`, { when: 'now' })
  await w.pass(0)
  assert.deepEqual([w.size().working, w.size().waiting], [8, 12])
  w.may.delete('ana')
  w.tell('person:ana', { when: 'now' })
  await w.pass(HOLD_MS * 3)
  assert.equal(ana.ended, 1)
  assert.equal(opened.filter((one) => one.ended).length, 0)
  w.asking = null
  await w.pass(ANSWER_MS + ASK_AGAIN_MS + 1000)
  assert.deepEqual([opened.filter((one) => one.ended).length, w.size()], [0, { seats: 20, watches: 25, waiting: 0, working: 0 }])
})

/** Many people, each with something open; how long a question takes is w.takes(userId) ms (0: at once). */
async function crowd(count) {
  const w = world()
  const people = Array.from({ length: count }, (_, i) => `p${i}`)
  let now = 0
  w.takes = () => 0
  w.most = 0
  w.asking = async (userId) => {
    now += 1
    w.most = Math.max(w.most, now)
    const ms = w.takes(userId)
    if (ms) await new Promise((resolve) => { w.timer(resolve, ms) })
    now -= 1
  }
  w.all = people.map((id) => { w.may.add(id); return w.keep(id) })
  await w.pass(100)
  w.most = 0
  w.ended = () => w.all.filter((one) => one.ended).length
  w.ask = () => { for (const one of w.all) one.check() }
  return w
}

test('while answers are quick, eight are asked at a time; while they are slow more are, up to a ceiling', async () => {
  const w = await crowd(100)
  w.takes = () => HOLD_MS / 2
  w.ask()
  await w.pass(5000)
  assert.equal(w.most, 8)
  w.takes = () => 5000
  w.ask()
  await w.pass(HOLD_MS * 2 + 10)
  assert.equal(w.most, AT_MOST, 'three times as many soon')
  await w.pass(30000)
  assert.equal(w.most, AT_MOST, 'and never more')
  assert.deepEqual([w.ended(), w.size().waiting, w.size().working], [0, 0, 0], 'and everyone had an answer')
})

test('the time in line is not time without an answer: whoever is asked again, behind many others, stays', async () => {
  const w = await crowd(AT_MOST * 3)
  let first = true
  w.takes = (userId) => { if (userId !== 'p0') return 5000; const ms = first ? ANSWER_MS * 2 : 100; first = false; return ms }
  w.asked.length = 0
  w.ask()
  await w.pass(ANSWER_MS + 100)
  assert.equal(w.asked.filter((one) => one === 'p0 reads').length, 1, 'no answer to the first question')
  for (let i = 0; i < 5; i += 1) { for (const one of w.all.slice(1)) one.check(); await w.pass(5000) } // the others go before it again and again
  assert.equal(w.asked.filter((one) => one === 'p0 reads').length, 1, 'more than half a minute after its question it stands in line')
  assert.equal(w.ended(), 0)
  await w.pass(MOST_MS - ANSWER_MS - 25000 - 200)
  assert.deepEqual([w.asked.filter((one) => one === 'p0 reads').length, w.ended()], [2, 0], 'asked again, answered, and still open')
})

test('no longer than a minute in all, though', async () => {
  const w = await crowd(AT_MOST * 6)
  w.takes = (userId) => (userId === 'p0' ? ANSWER_MS * 2 : 5000)
  w.ask()
  for (let at = 0; at < MOST_MS - 1000; at += 1000) { for (const one of w.all.slice(1)) one.check(); await w.pass(1000) }
  assert.equal(w.all[0].ended, 0)
  await w.pass(1000)
  assert.deepEqual([w.all[0].ended, w.ended()], [1, 1])
})

test('nobody at all gets an answer: who stands in line is over at half a minute too, and everyone within a minute; one answer and they wait on', async () => {
  const w = await crowd(AT_MOST * 10)
  w.takes = () => 1e9
  w.ask()
  await w.pass(UNANSWERED_MS - 100)
  assert.equal(w.ended(), 0)
  await w.pass(200)
  assert.ok(w.ended() >= AT_MOST * 7, `${w.ended()} over`)
  await w.pass(MOST_MS - UNANSWERED_MS)
  assert.deepEqual([w.ended(), w.size().seats], [w.all.length, 0])

  const x = await crowd(AT_MOST * 10)
  let count = 0
  x.takes = () => { count += 1; return count === AT_MOST * 2 ? 0 : 1e9 }
  x.ask()
  await x.pass(UNANSWERED_MS + HOLD_MS * 3)
  assert.equal(x.ended(), AT_MOST, 'only those asked half a minute ago: someone was answered since')
})

test('a watch that opens after its time is let go, and the one asked for since is kept', async () => {
  const w = world()
  const ana = await w.open('ana')
  const free = []
  w.opening = (key) => (key === 'grants:E' ? new Promise((resolve) => { free.push(resolve) }) : null)
  w.slates.get('S').projectId = 'G'
  w.tell('slate:S', { when: 'soon' })
  await w.pass(ANSWER_MS + 100)
  w.opening = null
  await w.pass(ASK_AGAIN_MS + 100)
  assert.equal(w.opened.filter((key) => key === 'grants:E').length, 2)
  const before = w.stopped.length
  free[0]()
  await settle()
  assert.deepEqual(w.stopped.slice(before), ['grants:E'], 'the late one')
  w.may.delete('ana')
  w.tell('grants:E', { when: 'now', who: 'ana' })
  await w.pass(0)
  assert.equal(ana.ended, 1)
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

// Something opened later, where others are open already, is asked about once by the next pass, and then no more.
test('something opened later is asked about at the next pass (a slate)', async () => {
  let w = null
  const rests = new Map()
  const regular = createRegularPass({ now: () => w?.clock() ?? 1_000_000, prints: async (seats) => new Map(seats.map((one) => [one, rests.get(one.ask.userId) ?? 'views'])) })
  w = world({ regular })
  const talks = new Set()
  const ask = (who) => async () => { w.asked.push(`${who} talks`); return talks.has(who) }
  const talk = (who) => w.open(who, 'talks', { ask: ask(who) })
  const halfMinute = async () => { w.asked.length = 0; await w.pass(30_000); regular.look(); await w.pass(SOON_MS); return [...w.asked].sort() }
  const reads = await w.open('ana')
  const ben = await w.open('ben')
  await settle()
  assert.deepEqual(await halfMinute(), [], 'nothing new, nobody asked')
  talks.add('ana')
  rests.set('ana', 'comments')
  const first = await talk('ana')
  talks.delete('ana')
  rests.delete('ana')
  assert.deepEqual(await halfMinute(), ['ana talks'], 'the new question alone')
  assert.deepEqual([first.ended, reads.ended, ben.ended], [1, 0, 0], 'only what rested on it')
  // who still may stays, and is asked that once; the same question again is nothing new
  talks.add('ana')
  const second = await talk('ana')
  assert.deepEqual(await halfMinute(), ['ana talks'], 'the new question alone')
  await talk('ana')
  assert.deepEqual([await halfMinute(), await halfMinute()], [[], []])
  assert.deepEqual([second.ended, reads.ended], [0, 0])
  // something else changed for them too: all they have open is asked
  await w.open('ana', 'edits', { ask: async () => { w.asked.push('ana edits'); return true } })
  rests.set('ana', 'moved')
  assert.deepEqual(await halfMinute(), ['ana edits', 'ana reads', 'ana talks'])
  // one that is still being asked as the pass reads is asked afresh
  await w.pass(26_000)
  let answer = null
  let may = true
  const slow = w.keep('ben', 'slow', { ask: () => { const yes = may; return answer === null ? new Promise((resolve) => { answer = () => resolve(yes) }) : Promise.resolve(yes) } })
  await settle()
  may = false
  await w.pass(4_000)
  regular.look()
  await settle()
  answer()
  await w.pass(SOON_MS)
  assert.deepEqual([slow.ended, ben.ended], [1, 0])
})

test('something opened later is asked about at the next pass (a team, a project, a list)', async () => {
  const places = [{ teamId: 'T' }, { projectId: 'F' }, { projectIds: ['D'] }]
  // heard: whether the page that waits for it has ended by then
  for (const [where, heard] of places.flatMap((one) => [[one, true], [one, false]])) {
    const p = withPrints()
    const open = (who, name, more) => p.w.open(who, name, { slateId: null, ...where, ...more })
    let sees = false
    const ask = async () => { p.w.asked.push('sees'); return sees }
    const isIn = await open('ana', 'is in', { ask: async () => true })
    // the page that is refused waits for it under the same name, and ends when it comes
    const refused = await open('ana', 'sees', { ask, want: false })
    await p.halfMinute()
    assert.deepEqual(await p.halfMinute(), [], 'nothing new, nobody asked')
    sees = true
    p.rests.set('ana', 'their role')
    if (heard) p.w.tell('person:ana', { when: 'now' })
    await p.w.pass(10)
    assert.equal(refused.ended, heard ? 1 : 0)
    const list = await open('ana', 'sees', { ask })
    assert.equal(isIn.ended, 0)
    sees = false
    p.rests.delete('ana')
    assert.ok((await p.halfMinute()).includes('sees'))
    assert.deepEqual([list.ended, isIn.ended], [1, 0], JSON.stringify(where))
    sees = true
    refused.leave()
    const again = await open('ana', 'sees', { ask })
    assert.ok((await p.halfMinute()).includes('sees'))
    assert.deepEqual([await p.halfMinute(), again.ended], [[], 0])
  }
})

test('the regular pass has one entry for each person and slate, its owner too, wherever the slate goes', async () => {
  const entries = new Set()
  const regular = { add: async ({ slate, userId, every }, check) => { const one = { slate, userId, every, check }; entries.add(one); return () => entries.delete(one) } }
  const w = world({ regular })
  const ana = await w.open('ana')
  await w.open('ana', 'edits')
  const own = await w.open('own')
  assert.deepEqual([...entries].map((one) => `${one.userId} ${one.slate._id} ${one.every()}`), ['ana S true', 'own S false'], 'ana has asked something new there since it was read')
  w.slates.get('S').projectId = 'G'
  w.tell('slate:S', { when: 'soon' })
  await w.pass(SOON_MS)
  assert.equal(entries.size, 2)
  const [first, second] = entries
  // changes nobody was told of
  w.may.delete('ana')
  first.check()
  await w.pass(SOON_MS)
  assert.deepEqual([ana.ended, own.ended, entries.size], [1, 0, 1])
  w.slates.get('S').userId = 'ben'
  second.check()
  await w.pass(SOON_MS)
  assert.deepEqual([own.ended, entries.size], [1, 0])
  // left before the pass has it
  let there = null
  const late = world({ regular: { add: (...args) => new Promise((resolve) => { there = () => resolve(regular.add(...args)) }) } })
  const left = await late.open('ana')
  left.leave()
  there()
  await settle()
  assert.equal(entries.size, 0)
  // one that could not be added is added with the next question
  let fails = true
  const w2 = world({ regular: { add: async (...args) => { if (fails) away(); return regular.add(...args) } } })
  await w2.open('ana')
  fails = false
  w2.tell('slate:S', { when: 'soon' })
  await w2.pass(SOON_MS)
  assert.equal(entries.size, 1)
})

test('in by something that marks nothing when it ends: every pass asks, for as long as that is so', async () => {
  let entry = null
  const w = world({ regular: { add: async (one, check) => { entry = { ...one, check }; return () => { entry = null } } } })
  let byLink = true
  const ask = async (slate, unmarked) => { unmarked(byLink); return true }
  const first = await w.open('ana', 'draws', { ask })
  assert.equal(entry.every(), true)
  // the one that was asked goes, another with the same question stays
  await w.open('ana', 'draws', { ask })
  await w.open('ana')
  first.leave()
  assert.equal(entry.every(), true)
  byLink = false
  entry.check()
  await w.pass(SOON_MS)
  assert.equal(entry.every(), false)
  // an answer that comes after its time says nothing any more
  const slow = world({ regular: { add: async (one) => { entry = one; return () => {} } } })
  let free = null
  await slow.open('ana', 'draws', { ask: async (slate, unmarked) => { if (free === false) await new Promise((resolve) => { free = resolve }); unmarked(!free); return true } })
  free = false
  slow.tell('slate:S', { when: 'soon' })
  await slow.pass(ANSWER_MS + SOON_MS)
  free()
  await settle()
  assert.equal(entry.every(), true)
})

test('what is open of a project, and a list of projects, are asked at every regular pass', async () => {
  let pass = null
  const w = world({ regular: { add: async () => () => {}, also: (fn) => { pass = fn } } })
  const roles = new Set(['ana'])
  const ask = async () => { w.asked.push('project'); return roles.has('ana') }
  const project = await w.open('ana', 'opens', { slateId: null, projectId: 'F', ask })
  const list = await w.open('ana', 'list', { slateId: null, projectIds: ['D'], ask })
  const slate = await w.open('ana')
  w.asked.length = 0
  let over = false
  Promise.resolve(pass()).then(() => { over = true })
  await w.pass(SOON_MS)
  assert.deepEqual([w.asked, over], [['project', 'project'], true])
  // taken out, and no notice of it came
  roles.clear()
  pass()
  await w.pass(SOON_MS)
  assert.deepEqual([project.ended, list.ended, slate.ended], [1, 1, 0])
})

/** A world whose pass reads what is open of projects together. rests: person → what theirs rests on. */
function withPrints() {
  const p = { rests: new Map(), reads: [], reading: null, there: null, pass: null }
  const w = world({
    regular: { add: async () => () => {}, also: (fn) => { p.pass = fn } },
    async prints(list) {
      p.reads.push(list.map((one) => `${one.userId} ${one.projectIds}`))
      await p.reading?.(list)
      return new Map(list.map((one) => [one, `${p.rests.get(one.userId) ?? ''} ${one.projectIds}`]))
    },
    answers: async () => p.there?.(),
  })
  const ask = (who) => async () => { w.asked.push(who); return w.may.has(who) }
  return Object.assign(p, {
    w,
    list: (who, ...projectIds) => w.open(who, `list ${projectIds}`, { slateId: null, projectIds, ask: ask(who) }),
    project: (who, projectId) => w.open(who, 'opens', { slateId: null, projectId, ask: ask(who) }),
    /** One regular pass, half a minute after the last. → whom it asked */
    async halfMinute() { p.reads.length = 0; w.asked.length = 0; await w.pass(30_000); const passed = p.pass().catch((error) => error.message); await w.pass(SOON_MS); p.said = await Promise.race([passed, settle().then(() => 'still reading')]); return [...w.asked].sort() },
  })
}

test('the pass reads what everything open of projects rests on in one go, and asks where that changed', async () => {
  const p = withPrints()
  const [ana, ben, other] = [await p.list('ana', 'D', 'E'), await p.project('ben', 'F'), await p.list('ben', 'D')]
  for (let i = 0; i < 3; i += 1) {
    assert.deepEqual(await p.halfMinute(), [], 'nothing changed')
    assert.deepEqual(p.reads, [['ana D,E', 'ben F', 'ben D']], 'one read')
  }
  // no notice of any of it comes
  p.rests.set('ana', 'moved')
  assert.deepEqual(await p.halfMinute(), ['ana'])
  assert.equal(ana.ended, 0, 'they still may')
  assert.deepEqual(await p.halfMinute(), [], 'and it is asked once')
  p.w.may.delete('ben')
  p.rests.set('ben', 'taken out')
  assert.deepEqual(await p.halfMinute(), ['ben', 'ben'])
  assert.deepEqual([ana.ended, ben.ended, other.ended], [0, 1, 1])
  ana.leave()
  // one whose answer rests on something that is not among what is read is asked every time, until it no longer does
  let elsewhere = true
  const cat = p.w.keep('ana', 'elsewhere', { slateId: null, projectId: 'G', ask: async (_none, unmarked) => { p.w.asked.push('elsewhere'); unmarked(elsewhere); return true } })
  await p.w.pass(10)
  assert.deepEqual(await p.halfMinute(), ['elsewhere'])
  elsewhere = false
  assert.deepEqual([await p.halfMinute(), await p.halfMinute()], [['elsewhere'], []])
  cat.leave()
  await p.halfMinute()
  assert.deepEqual(p.reads, [], 'nobody there: nothing is read')
})

test('what it rests on is read before the question it is opened on, so nothing between the two is missed', async () => {
  const p = withPrints()
  // taken out just after the reading, and no notice comes
  p.reading = async () => { p.reading = null; setImmediate(() => { p.rests.set('ana', 'taken out') }) }
  const ana = await p.list('ana', 'D')
  assert.equal(ana.ended, 0)
  p.w.may.delete('ana')
  assert.deepEqual(await p.halfMinute(), ['ana'])
  assert.equal(ana.ended, 1)
  // a reading that takes long is waited for
  for (const what of [{ projectId: 'F' }, { projectIds: ['D'] }]) {
    let read = null
    p.reading = () => new Promise((resolve) => { read = resolve })
    p.w.asked.length = 0
    const cat = p.w.keep('ben', 'waits', { slateId: null, ...what, ask: async () => { p.w.asked.push('ben'); return true } })
    await p.w.pass(1000)
    assert.deepEqual(p.w.asked, [])
    read()
    await p.w.pass(10)
    assert.deepEqual(p.w.asked, ['ben'])
    cat.leave()
    p.reading = null
  }
  // another list of theirs, with a project the first has not: it is read again, with that
  const ben = await p.list('ben', 'D')
  p.reads.length = 0
  await p.list('ben', 'D')
  assert.deepEqual(p.reads, [])
  await p.list('ben', 'E')
  assert.deepEqual(p.reads, [['ben D,E']])
  assert.deepEqual(await p.halfMinute(), [])
  assert.equal(ben.ended, 0)
})

test('those that open while others are being read are read together', async () => {
  const p = withPrints()
  const people = Array.from({ length: 300 }, (_, i) => `p${i}`)
  for (const who of people) p.w.may.add(who)
  const open = people.map((who) => p.w.keep(who, 'list', { slateId: null, projectIds: ['D'], ask: async () => true }))
  await p.w.pass(10)
  assert.ok(open.every((one) => one.ended === 0))
  assert.deepEqual(p.reads.map((list) => list.length), [1, 250, 49])
  await p.halfMinute()
  assert.deepEqual(p.reads.map((list) => list.length), [250, 50])
  // and no more than some thousand projects in one read
  const q = withPrints()
  const many = Array.from({ length: 900 }, (_, i) => `d${i}`)
  for (const who of ['ana', 'ben', null]) await q.list(who, ...many)
  await q.halfMinute()
  assert.deepEqual(q.reads.map((list) => list.length), [2, 1])
})

test('the database is away for a while: nobody is asked, nothing ends, and what changed meanwhile is found once it is back', async () => {
  for (const [how, away] of [['fails', async () => { throw new Error('away') }], ['never answers', () => new Promise(() => {})]]) {
    for (const seconds of [50, 75, 195]) {
      const p = withPrints()
      const all = [await p.list('ana', 'D', 'E'), await p.project('ana', 'F'), await p.list('ben', 'D')]
      p.reading = away
      p.there = away
      // every question would fail too
      p.w.asking = away
      p.w.asked.length = 0
      let tries = 0
      for (let at = 0; at < seconds; at += 30) { await p.halfMinute(); tries += p.reads.length; assert.deepEqual(p.w.asked, [], `${how} ${seconds}`) }
      assert.ok(tries >= 2 && tries <= 4 * Math.ceil(seconds / 30), `${tries} tries in ${seconds} s`)
      p.w.may.delete('ben')
      p.rests.set('ben', 'taken out')
      p.reading = null
      p.there = null
      p.w.asking = null
      await p.w.pass(2 * ANSWER_MS + PASS_AGAIN_MS + SOON_MS)
      assert.deepEqual(all.map((one) => one.ended), [0, 0, 1], `${how} ${seconds}`)
      assert.deepEqual(p.w.asked, ['ben'])
    }
  }
})

test('what it rests on could not be read when it opened: it opens, and the next pass asks it once', async () => {
  const p = withPrints()
  p.reading = async () => { throw new Error('away') }
  const ana = await p.list('ana', 'D')
  p.reading = null
  assert.deepEqual(await p.halfMinute(), ['ana'])
  assert.deepEqual(await p.halfMinute(), [])
  assert.equal(ana.ended, 0)
  // read for a second list, after the first was asked and something changed: that does not stand for the first
  p.reading = async () => { throw new Error('away') }
  const ben = await p.list('ben', 'D')
  p.reading = null
  p.w.may.delete('ben')
  p.rests.set('ben', 'taken out')
  await p.list('ben', 'D')
  await p.halfMinute()
  assert.equal(ben.ended, 1)
  p.reading = async () => { throw new Error('away') }
  await p.halfMinute()
  assert.equal(p.said, 'away', 'the regular pass is told')
})

test('the database answers, and what it rests on cannot be read twice in a row: everyone it was for is asked, as after a notice', async () => {
  for (const [how, broken, takes] of [['fails', async () => { throw new Error('not read') }, 0], ['never answers', () => new Promise(() => {}), ANSWER_MS]]) {
    const p = withPrints()
    const [ana, ben] = [await p.list('ana', 'D', 'E'), await p.project('ben', 'F')]
    p.w.may.delete('ben')
    p.reading = broken
    assert.deepEqual(await p.halfMinute(), [], `${how}: not after the first`)
    await p.w.pass(takes + PASS_AGAIN_MS + takes + SOON_MS)
    assert.deepEqual(p.w.asked.sort(), ['ana', 'ben'], how)
    assert.deepEqual([ana.ended, ben.ended], [0, 1], how)
    // and again as long as it cannot be read, so whoever is taken out later is found as well
    p.w.may.delete('ana')
    await p.w.pass(2 * (takes + PASS_AGAIN_MS) + SOON_MS)
    assert.equal(ana.ended, 1, how)
  }
  // a question that gets no answer either is over when any would be
  const p = withPrints()
  const ana = await p.list('ana', 'D')
  const cat = p.w.keep('cat', 'opens', { slateId: null, projectId: 'F', ask: async () => { await p.reading?.(); return true } })
  await p.w.pass(10)
  p.reading = async () => { throw new Error('not read') }
  await p.halfMinute()
  await p.w.pass(PASS_AGAIN_MS + UNANSWERED_MS - 1000)
  assert.deepEqual([ana.ended, cat.ended], [0, 0])
  await p.w.pass(1000 + SOON_MS)
  assert.deepEqual([ana.ended, cat.ended], [0, 1])
})

test('one reading that fails asks nobody, however often one fails between two that do not', async () => {
  const p = withPrints()
  await p.list('ana', 'D')
  for (let i = 0; i < 3; i += 1) {
    p.reading = async () => { throw new Error('not read') }
    assert.deepEqual(await p.halfMinute(), [])
    p.reading = null
    await p.w.pass(PASS_AGAIN_MS + SOON_MS)
    assert.deepEqual([p.w.asked, p.reads.length], [[], 2])
  }
  // away in between: that is not a second time
  p.reading = async () => { throw new Error('not read') }
  p.there = p.reading
  await p.halfMinute()
  p.there = null
  await p.w.pass(PASS_AGAIN_MS + SOON_MS)
  p.reading = null
  await p.w.pass(PASS_AGAIN_MS + SOON_MS)
  assert.deepEqual(p.w.asked, [])
})

test('some of it cannot be read: what was read counts, and only the others are asked', async () => {
  const people = Array.from({ length: 600 }, (_, i) => `p${i}`) // three readings, p0 in the first and p599 in the last
  for (const [broken, waits, others] of [[async () => { throw new Error('not read') }, 0, 250], [() => new Promise(() => {}), ANSWER_MS, 600]]) {
    const p = withPrints()
    for (const who of people) p.w.may.add(who)
    const open = people.map((who) => p.w.keep(who, 'list', { slateId: null, projectIds: ['D'], ask: async () => { p.w.asked.push(who); return p.w.may.has(who) } }))
    await p.w.pass(100)
    await p.halfMinute()
    p.reading = (list) => (list.some((one) => one.userId === 'p0') ? broken() : null)
    p.w.may.delete('p599')
    p.rests.set('p599', 'taken out')
    // one that fails is passed over; one that never answers is waited for, and none after it
    assert.deepEqual(await p.halfMinute(), waits ? [] : ['p599'])
    p.w.asked.length = 0
    await p.w.pass(waits + PASS_AGAIN_MS + waits + SOON_MS)
    assert.equal(p.w.asked.length, others)
    assert.deepEqual(people.filter((_, i) => open[i].ended), ['p599'])
  }
})

test('one that opened while the same was being asked for another stays like that one when the next question gets no answer', async () => {
  const w = world()
  let fails = false
  w.asking = async () => { if (fails) throw new Error('not read'); await new Promise((resolve) => { w.timer(resolve, 20) }) }
  const first = w.keep('ana')
  await w.pass(5)
  const second = w.keep('ana')
  await w.pass(100)
  assert.deepEqual(w.asked, ['ana reads'], 'one question for both')
  fails = true
  w.tell('person:ana', { when: 'now' })
  await w.pass(1000)
  assert.deepEqual([first.ended, second.ended], [0, 0])
  fails = false
  await w.pass(ASK_AGAIN_MS)
  w.may.delete('ana')
  w.tell('person:ana', { when: 'now' })
  await w.pass(100)
  assert.deepEqual([first.ended, second.ended], [1, 1])
})

// One change stream for every open page's slate (web/app/server/link-protection/slate-marks.mjs): who is asked, what a lost
// stream does, and a database without streams. The last tests run on a real MongoDB replica set.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSlateMarks, markStages } from '../web/app/server/link-protection/slate-marks.mjs'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'

const tick = () => new Promise((done) => { setImmediate(done) })
const update = (id, ...names) => ({ operationType: 'update', documentKey: { _id: id }, names })

// a collection whose streams the test feeds and breaks
function streams() {
  const opened = []
  return {
    opened,
    watch(stages, options) {
      const queue = []
      let wake = () => {}
      const one = { options, closed: false, send: (...changes) => { queue.push(...changes); wake() }, fail: (error) => { queue.push(error); wake() }, close: async () => { one.closed = true; wake() },
        async* [Symbol.asyncIterator]() {
          while (!one.closed) {
            while (queue.length) { const next = queue.shift(); if (next instanceof Error) throw next; yield next }
            await new Promise((go) => { wake = go })
          }
        } }
      opened.push(one)
      return one
    },
  }
}

function world(more = {}) {
  const collection = streams()
  const asked = []
  const errors = []
  let clock = 0
  const marks = createSlateMarks({ collection, clusterTime: async () => { clock += 1; return clock }, observe: async () => { throw new Error('no observer here') }, wait: async () => {}, onError: (error) => errors.push(error.message), ...more })
  const follow = (name, slateId, fields = ['sharingRevision']) => marks.follow(slateId, fields, () => { asked.push(name) })
  return { collection, asked, errors, marks, follow }
}

test('a change asks only the pages that follow that slate and that field, and a page that closed is asked nothing', async () => {
  const { collection, asked, marks, follow } = world()
  const ana = await follow('ana', 's1')
  const ben = await follow('ben', 's1')
  await follow('eve', 's2')
  const boards = await follow('boards', 's1', ['boards', 'options.isPublic'])
  assert.equal(collection.opened.length, 1, 'one stream for all of them')
  collection.opened[0].send(update('s1', 'sharingRevision'), update('s3', 'sharingRevision'))
  await tick()
  assert.deepEqual(asked.splice(0), ['ana', 'ben'])
  ben.stop()
  collection.opened[0].send(update('s1', 'sharingRevision'), update('s1', 'boards.main.cards'), update('s1', 'options'), update('s1', 'options.isPrivate'))
  await tick()
  assert.deepEqual(asked.splice(0), ['ana', 'boards', 'boards'], 'something inside a followed field counts, and so does what holds it')
  for (const operationType of ['delete', 'replace']) collection.opened[0].send({ operationType, documentKey: { _id: 's2' }, names: [] })
  await tick()
  assert.deepEqual(asked.splice(0), ['eve', 'eve'], 'a slate that goes, or is written whole')
  assert.deepEqual(marks.size(), { slates: 2, pages: 3 })
  ana.stop()
  boards.stop()
  assert.deepEqual(marks.size(), { slates: 1, pages: 1 }, 'a slate nobody has open is forgotten')
  await assert.rejects(follow('x', 's1', ['options.name']), /not among the followed fields/)
  await marks.stop()
})

test('a page is told which of its own fields changed, that the slate went, or that anything may have; a slate moved to another project is heard', async () => {
  const { collection, marks } = world()
  const told = []
  await marks.follow('s1', ['sharingRevision', 'projectId', 'options.isPrivate'], (said) => { told.push(said) })
  const [stream] = collection.opened
  stream.send(update('s1', 'sharingRevision', 'boards.main.cards'), update('s1', 'projectId'), update('s1', 'options'), { operationType: 'replace', documentKey: { _id: 's1' }, names: [] }, { operationType: 'delete', documentKey: { _id: 's1' }, names: [] })
  await tick()
  assert.deepEqual(told.splice(0), [{ gone: false, names: ['sharingRevision'] }, { gone: false, names: ['projectId'] }, { gone: false, names: ['options'] }, { gone: false, names: null }, { gone: true, names: null }])
  stream.fail(new Error('gone'))
  await tick()
  assert.deepEqual(told, [{ gone: false, names: null }], 'after a lost stream nothing is known of what changed')
  assert.match(markStages()[1].$project.names.$filter.cond.$regexMatch.regex, /\bprojectId\b/)
  await marks.stop()
})

test('one page whose question fails keeps nobody else from being asked', async () => {
  const { collection, asked, errors, marks, follow } = world()
  await marks.follow('s1', ['sharingRevision'], () => { throw new Error('at once') })
  await marks.follow('s1', ['sharingRevision'], async () => { throw new Error('later') })
  await follow('ana', 's1')
  collection.opened[0].send(update('s1', 'sharingRevision'), update('s1', 'sharingRevision'))
  await tick()
  assert.deepEqual(asked, ['ana', 'ana'])
  assert.deepEqual(errors.sort(), ['at once', 'at once', 'later', 'later'])
  await marks.stop()
})

test('a lost stream is opened again, and every page is asked once it is: what changed in between was not heard', async () => {
  const { collection, asked, errors, marks, follow } = world()
  await follow('ana', 's1')
  await follow('eve', 's2')
  collection.opened[0].fail(new Error('gone'))
  await tick()
  assert.equal(collection.opened.length, 2)
  assert.equal(collection.opened[0].closed, true)
  assert.equal(collection.opened[1].options.startAtOperationTime, 2, 'from a moment before they are asked')
  assert.deepEqual(asked.splice(0), ['ana', 'eve'])
  assert.deepEqual(errors, ['gone'])
  collection.opened[1].send(update('s2', 'sharingRevision'))
  await tick()
  assert.deepEqual(asked, ['eve'], 'and it is heard again')
  await marks.stop()
  assert.equal(collection.opened[1].closed, true)
})

test('after a lost stream the pages are asked a few at a time, and one that closed meanwhile is not', async () => {
  const { collection, marks } = world()
  let now = 0
  let most = 0
  const asked = []
  const waiting = []
  const pages = []
  for (let i = 0; i < 40; i += 1) {
    pages.push(await marks.follow(`s${i}`, ['sharingRevision'], async () => {
      asked.push(i)
      now += 1
      most = Math.max(most, now)
      await new Promise((done) => { waiting.push(done) })
      now -= 1
    }))
  }
  collection.opened[0].fail(new Error('gone'))
  await tick()
  pages[39].stop()
  while (waiting.length) { waiting.shift()(); await tick() }
  assert.equal(most, 8)
  assert.equal(asked.length, 39)
  assert.equal(asked.includes(39), false)
  await marks.stop()
})

test('a page that closes while its own observer is being set up leaves none behind', async () => {
  let give
  const observer = { stopped: false, stop() { observer.stopped = true } }
  const { marks } = world({ clusterTime: async () => null, observe: () => new Promise((done) => { give = () => done(observer) }) })
  const following = marks.follow('s1', ['sharingRevision'], () => {})
  await tick()
  await marks.stop()
  give()
  await following
  assert.equal(observer.stopped, true)
})

test('a database without change streams: each page has its own observer, and it is stopped with the page', async () => {
  const observed = []
  const observe = async (slateId, fields, onChange) => { const one = { slateId, fields, onChange, stopped: false, stop() { one.stopped = true } }; observed.push(one); return one }
  // told at once: no cluster time
  const alone = world({ clusterTime: async () => null, observe })
  const ana = await alone.follow('ana', 's1')
  await alone.follow('eve', 's2')
  assert.deepEqual(observed.map((one) => [one.slateId, one.fields]), [['s1', ['sharingRevision']], ['s2', ['sharingRevision']]])
  assert.equal(alone.collection.opened.length, 0)
  ana.stop()
  assert.deepEqual(observed.map((one) => one.stopped), [true, false])
  // told by the stream itself, after pages had begun to follow
  observed.length = 0
  const late = world({ observe })
  await late.follow('ana', 's1')
  late.collection.opened[0].fail(Object.assign(new Error('only on replica sets'), { code: 40573 }))
  await tick(); await tick()
  assert.deepEqual(observed.map((one) => one.slateId), ['s1'])
  assert.deepEqual(late.asked, ['ana'])
  await late.follow('eve', 's2')
  assert.deepEqual(observed.map((one) => one.slateId), ['s1', 's2'])
  assert.equal(late.collection.opened.length, 1, 'not tried again')
})

test('no page watches slates with an observer of its own', () => {
  for (const file of ['link-protection/live-recheck-meteor.js', 'presence/publication.js', 'agents/suggestions-publication.js']) {
    const source = readFileSync(new URL(`../web/app/server/${file}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /\bSlates\.find\(/, file)
    assert.match(source, /followSlate\(/, file)
  }
  const boards = readFileSync(new URL('../web/app/server/methods/creative-slates.js', import.meta.url), 'utf8')
  assert.doesNotMatch(boards.slice(boards.indexOf('async function publishPresentationState')), /\bSlates\.find\(/)
})

const PORT = 'SLATEBOX_TEST_WORKSHOP_MONGO_PORT'
const skip = replicaSetUnavailable(PORT)
let mongo
before(async () => { if (!skip) mongo = await openReplicaSet(PORT) })
after(async () => { await mongo?.close() })

test('on MongoDB: followed fields are heard by name alone, in a transaction too, and nothing else is', { skip }, async () => {
  const db = mongo.client.db(`slate_marks_${process.pid}`)
  const slates = db.collection('slates')
  const ids = Array.from({ length: 300 }, (_, i) => `s${i}`)
  await slates.insertMany(ids.map((_id) => ({ _id, options: { name: 'Plan', isPrivate: true }, nodes: 'x'.repeat(2000), boards: { main: { cards: [1] } } })))
  const errors = []
  const marks = createSlateMarks({ collection: slates, clusterTime: async () => (await db.command({ ping: 1 })).operationTime, observe: async () => { throw new Error('no observer here') }, onError: (error) => errors.push(error) })
  const asked = []
  const until = async (count) => { for (let i = 0; asked.length < count && i < 200; i += 1) await new Promise((done) => { setTimeout(done, 25) }); await new Promise((done) => { setTimeout(done, 60) }); return asked.splice(0).sort() }
  try {
    await marks.follow('s1', ['sharingRevision'], () => { asked.push('mark') })
    await marks.follow('s1', ['boards', 'options.isPrivate'], () => { asked.push('board') })
    await slates.updateMany({}, { $inc: { sharingRevision: 1 } })
    assert.deepEqual(await until(1), ['mark'])
    await slates.updateOne({ _id: 's1' }, { $set: { nodes: 'y', 'options.name': 'New' } })
    await slates.updateOne({ _id: 's1' }, { $set: { 'boards.main.cards.0': 2 } })
    assert.deepEqual(await until(1), ['board'])
    await slates.updateOne({ _id: 's1' }, { $unset: { 'options.isPrivate': '' } })
    assert.deepEqual(await until(1), ['board'])
    await slates.updateOne({ _id: 's1' }, { $set: { options: { name: 'Whole' } } })
    assert.deepEqual(await until(1), ['board'])
    await slates.updateOne({ _id: 's1' }, { $set: { boards: Array.from({ length: 400 }, (_, i) => `card ${i}`) } })
    assert.deepEqual(await until(1), ['board'])
    await slates.updateOne({ _id: 's1' }, [{ $set: { boards: { $slice: ['$boards', 200] } } }])
    assert.deepEqual(await until(1), ['board'], 'an array cut short')
    await mongo.client.withSession((session) => session.withTransaction(async () => { await slates.updateMany({ _id: { $in: ['s1', 's2'] } }, { $inc: { sharingRevision: 1 } }, { session }) }))
    assert.deepEqual(await until(1), ['mark'])
    await slates.deleteOne({ _id: 's1' })
    assert.deepEqual(await until(2), ['board', 'mark'])
    const one = slates.watch(markStages(), { startAtOperationTime: (await db.command({ ping: 1 })).operationTime })
    await slates.updateOne({ _id: 's2' }, { $inc: { sharingRevision: 1 } })
    const heard = await one.next()
    await one.close()
    assert.deepEqual(Object.keys(heard).sort(), ['_id', 'documentKey', 'names', 'operationType'], 'nothing of the slate itself')
    assert.deepEqual(errors, [])
  } finally { await marks.stop(); await db.dropDatabase() }
})

test('on MongoDB: a page is told that the slate was only marked, moved to another project, written whole, or is gone', { skip }, async () => {
  const db = mongo.client.db(`slate_marks_told_${process.pid}`)
  const slates = db.collection('slates')
  await slates.insertOne({ _id: 's1', projectId: 'a', sharingRevision: 1, options: { isPrivate: true }, boardSeq: 1 })
  const marks = createSlateMarks({ collection: slates, clusterTime: async () => (await db.command({ ping: 1 })).operationTime, observe: async () => { throw new Error('no observer here') } })
  const told = []
  const until = async () => { for (let i = 0; !told.length && i < 200; i += 1) await new Promise((done) => { setTimeout(done, 25) }); await new Promise((done) => { setTimeout(done, 60) }); return told.splice(0) }
  try {
    await marks.follow('s1', ['sharingRevision', 'userId', 'projectId', 'options.isPrivate'], (said) => { told.push(said) })
    await slates.updateOne({ _id: 's1' }, { $inc: { sharingRevision: 1, boardSeq: 1 } })
    assert.deepEqual(await until(), [{ gone: false, names: ['sharingRevision'] }])
    await slates.updateOne({ _id: 's1' }, { $set: { projectId: 'b' } })
    assert.deepEqual(await until(), [{ gone: false, names: ['projectId'] }])
    await slates.replaceOne({ _id: 's1' }, { projectId: 'c' })
    assert.deepEqual(await until(), [{ gone: false, names: null }])
    await slates.deleteOne({ _id: 's1' })
    assert.deepEqual(await until(), [{ gone: true, names: null }])
  } finally { await marks.stop(); await db.dropDatabase() }
})

test('after a lost stream, a few questions that never come back do not wedge everyone(): the rest are still asked', async () => {
  const { collection, errors, marks } = world({ within: 40 })
  const asked = []
  for (let i = 0; i < 8; i += 1) await marks.follow(`h${i}`, ['sharingRevision'], () => new Promise(() => {})) // AT_ONCE questions that hang
  for (let i = 0; i < 10; i += 1) { const name = `ok${i}`; await marks.follow(`s${i}`, ['sharingRevision'], () => { asked.push(name) }) }
  collection.opened[0].fail(new Error('gone')) // the stream is lost, so everyone is asked
  // both are waited for: the first question given up frees a worker that asks all ten at once, before the other seven are due
  const late = () => errors.filter((e) => e === 'no answer in time').length
  for (let i = 0; (asked.length < 10 || late() < 8) && i < 100; i += 1) await new Promise((r) => { setTimeout(r, 20) }) // eslint-disable-line no-await-in-loop
  assert.equal(asked.length, 10, 'the answering pages are all asked, though eight questions never came back')
  assert.equal(late(), 8, 'each hanging question timed out instead of holding a worker')
  await marks.stop()
})

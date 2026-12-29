// Whose turn it is to have a picture read or drawn (server/common/picture-turns.mjs): one at a time, people in turn, a wait
// that ends, and a turn that is always given back.
// Run: node --test scripts/picture-turns.test.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { roomAtRest, spareBytes } from '../web/app/server/common/memory-room.mjs'
import { turns } from '../web/app/server/common/picture-turns.mjs'

const later = (ms = 0) => new Promise((next) => { setTimeout(next, ms) })

test('one person with sixty pictures holds up nobody else', async () => {
  const line = turns()
  const order = []
  let now = 0
  const work = (name) => async () => { now += 1; assert.equal(now, 1, 'one at a time'); await later(); order.push(name); now -= 1 }
  const all = Array.from({ length: 60 }, (_, i) => line({ who: 'busy' }, work(`busy ${i}`)))
  all.push(line({ who: 'Ana' }, work('Ana 0')), line({ who: 'Ana' }, work('Ana 1')), line({ who: 'Ben' }, work('Ben 0')))
  await Promise.all(all)
  assert.deepEqual(order.slice(0, 8), ['busy 0', 'busy 1', 'Ana 0', 'Ben 0', 'busy 2', 'Ana 1', 'busy 3', 'busy 4'])
  assert.equal(order.length, 63)
})

test('a turn is given back whatever the work does', async () => {
  const line = turns()
  await assert.rejects(line({}, async () => { throw new Error('no') }), /no/)
  await assert.rejects(line({}, () => { throw new Error('at once') }), /at once/)
  assert.equal(await line({}, () => 'next'), 'next')
})

test('files in hand and the work running share one room: a large one waits until it fits, smaller ones go first', async () => {
  const line = turns({ room: 100, copies: 2, waitMs: 1000 })
  const order = [], busy = { code: 'busy' }
  let most = 0, files = 0, work = 0
  const run = (name, bytes, need) => {
    files += bytes * 2
    const done = line({ who: name, bytes, need }, async () => { work += need; most = Math.max(most, files + work); await later(2); order.push(name); work -= need; files -= bytes * 2 })
    done.catch(() => { files -= bytes * 2 })
    return done
  }
  await Promise.all([run('small 1', 5, 20), run('large', 5, 85), run('small 2', 5, 20), run('small 3', 5, 20)])
  assert.deepEqual(order, ['small 1', 'small 2', 'small 3', 'large'])
  assert.ok(most <= 100, `${most}`)
  await assert.rejects(run('never', 5, 95), busy, 'more than there is, alone')
  // only large ones: the last to come go, the others are done one after the other, and nothing is stuck
  order.length = most = 0
  const said = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => run(`large ${i}`, 5, 70)))
  assert.deepEqual(said.map((s) => s.status === 'fulfilled'), [true, true, true, false, false, false, false, false])
  assert.ok(said.slice(3).every((s) => s.reason.code === 'busy'))
  assert.deepEqual(order, ['large 0', 'large 1', 'large 2'])
  assert.ok(most <= 100, `${most}`)
  // they came while a small one was read, and none fits beside the others: the same
  const mixed = await Promise.allSettled([run('small', 1, 5), ...Array.from({ length: 5 }, (_, i) => run(`large ${i}`, 5, 70))])
  assert.deepEqual(mixed.map((s) => s.status === 'fulfilled'), [true, true, true, true, false, false])
  // one that ends its wait makes room for the next
  let end
  const first = line({ bytes: 5, need: 10 }, () => new Promise((go) => { end = go }))
  const gone = assert.rejects(line({ bytes: 40, need: 10, waitMs: 10 }, () => assert.fail('it never ran')), busy)
  await gone
  end()
  await first
  assert.equal(await line({ bytes: 5, need: 90 }, () => 'all of it'), 'all of it', 'nothing is still counted')
})

test('one the server has no memory for holds up nobody, and is told so though others wait', async () => {
  const line = turns({ large: 60, room: 100, spare: () => 50, checkMs: 5, aloneMs: 100, holdMs: 20, waitMs: 2000 })
  const from = Date.now()
  const heavy = line({ who: 'a', bytes: 5, need: 80 }, () => assert.fail('it never ran')).catch((error) => ({ code: error.code, alone: !!error.alone, ms: Date.now() - from }))
  const took = []
  let going = true
  const others = []
  void (async () => { for (let i = 0; going; i += 1) { const at = Date.now(); for (const who of [`p${i}`, `q${i}`]) others.push(line({ who, bytes: 10, need: 40 }, () => later(5)).then(() => took.push(Date.now() - at), (error) => took.push(error.code))); await later(20) } })()
  const said = await heavy
  going = false
  await Promise.all(others)
  assert.deepEqual([said.code, said.alone], ['busy', false])
  assert.ok(said.ms >= 100 && said.ms < 500, `${said.ms} ms`)
  assert.ok(took.length > 4 && Math.max(...took) < 90, `${took}`) // (and none was refused)
  // the time without room is counted anew once there was some
  let left = 50
  const two = turns({ large: 60, room: 100, spare: () => left, checkMs: 5, aloneMs: 200, waitMs: 5000 }), order = []
  const all = ['b', 'a'].map((who) => two({ who, need: 80 }, async () => { order.push(who); left = 50; await later(150) }))
  await later(100)
  left = 90 // b goes; when it is done there is no room once more
  await later(200)
  assert.deepEqual(order, ['b'])
  left = 90
  await Promise.all(all)
  assert.deepEqual(order, ['b', 'a'])
})

test('one that found no memory says whether another was being read', async () => {
  const why = (error) => [error.code, !!error.noRoom]
  const line = turns({ large: 60, spare: () => 50, checkMs: 5, aloneMs: 40, waitMs: 1000 })
  const heavy = (who) => line({ who, need: 80 }, () => assert.fail('it never ran')).catch(why)
  assert.deepEqual(await heavy('a'), ['busy', true], 'alone')
  assert.deepEqual(await Promise.all(['a', 'b', 'c'].map(heavy)), Array(3).fill(['busy', true]), 'several, and none is read')
  // another is being read until its wait is over
  const one = turns({ large: 60, spare: () => 50, checkMs: 5, aloneMs: 40 })
  let end
  const reading = () => new Promise((done) => { end = done })
  const first = one({ who: 'a', need: 10 }, reading)
  assert.deepEqual(await one({ who: 'b', need: 80, waitMs: 30 }, () => assert.fail('it never ran')).catch(why), ['busy', false])
  end()
  await first
  // another is read beside it when its time without room is over
  const two = turns({ running: 2, large: 60, spare: () => 50, checkMs: 5, aloneMs: 60, waitMs: 1000 })
  const from = Date.now()
  const said = two({ who: 'b', need: 80 }, () => assert.fail('it never ran')).catch(why)
  await later(20)
  const other = two({ who: 'a', need: 10 }, reading)
  await later(60)
  await two({ who: 'c', need: 1 }, () => {}) // (whoever comes has the line looked at)
  assert.deepEqual(await said, ['busy', false])
  assert.ok(Date.now() - from < 900, 'not for having waited too long')
  end()
  await other
})

test('no more of one person at once than atOnce, and others go meanwhile', async () => {
  const line = turns({ running: 10, atOnce: 2 })
  let mine = 0, most = 0
  const all = Array.from({ length: 5 }, () => line({ who: 'a' }, async () => { mine += 1; most = Math.max(most, mine); await later(20); mine -= 1 }))
  const from = Date.now()
  await line({ who: 'b' }, () => {})
  assert.ok(Date.now() - from < 15)
  await Promise.all(all)
  assert.equal(most, 2)
})

test('a large one also waits until the server has that much memory left; one that is alone does not wait for ever', async () => {
  let left = 50
  const line = turns({ large: 60, spare: () => left, checkMs: 5, aloneMs: 40, waitMs: 1000 })
  const order = []
  const large = line({ who: 'a', need: 80 }, () => order.push('large'))
  await line({ who: 'b', need: 55 }, () => order.push('small'))
  await later(15)
  assert.deepEqual(order, ['small'], 'smaller ones are read meanwhile')
  left = 90
  await large
  assert.deepEqual(order, ['small', 'large'])
  left = 50
  const at = Date.now()
  await assert.rejects(line({ need: 80 }, () => assert.fail('it never ran')), (error) => error.code === 'busy' && !error.alone, 'another time there may be')
  assert.ok(Date.now() - at >= 40 && Date.now() - at < 300)
  await assert.rejects(turns({ large: 60, spare: () => left, atRest: () => 70 })({ need: 80 }, () => assert.fail('it never ran')), { code: 'busy', alone: true }, 'never here: said at once')
  assert.equal(await line({ need: 10 }, () => 'next'), 'next')
  // many that come in together are all counted before the first starts, whatever was left when it came
  left = 90
  let started = 0
  const together = Array.from({ length: 3 }, () => { const one = line({ need: 80 }, async () => { started += 1; await later(1) }); left -= 20; return one })
  await later(15)
  assert.equal(started, 0)
  left = 90
  await Promise.all(together)
  assert.equal(started, 3)
  // as the system says it, in a container with a limit, and where there is none
  const at2 = mkdtempSync(join(tmpdir(), 'memory-room-'))
  for (const [name, said] of Object.entries({ 'memory.max': '1000\n', 'memory.current': '700\n', 'memory.stat': 'anon 500\ninactive_file 100\nactive_file 5\n' })) writeFileSync(join(at2, name), said)
  assert.equal(spareBytes(at2), 402.5) // (half of what it reads often)
  writeFileSync(join(at2, 'memory.max'), 'max\n')
  assert.equal(spareBytes(at2), Infinity)
  assert.equal(spareBytes(join(at2, 'nowhere')), Infinity)
  assert.deepEqual([roomAtRest(at2), roomAtRest(join(at2, 'nowhere'))], [Infinity, Infinity])
  writeFileSync(join(at2, 'memory.max'), String(1536 * 1024 * 1024))
  assert.equal(roomAtRest(at2), 736 * 1024 * 1024)
})

test('a large one passed over for long is next, and nothing new comes in that would keep it out', async () => {
  const line = turns({ room: 100, holdMs: 40, waitMs: 2000 })
  const order = [], ran = [] // ran: when those that ran before the large one had come
  const small = (i) => { const came = Date.now(); return line({ who: `s${i}`, bytes: 10, need: 10 }, async () => { if (!order.includes('large')) ran.push(came); await later(6); order.push('small') }).catch((error) => order.push(error.code)) }
  const all = [small(0)]
  await later(1)
  all.push(line({ who: 'large', bytes: 10, need: 85 }, async () => { order.push('large') }))
  const asked = Date.now()
  // small ones keep coming, faster than they are done
  for (let i = 1; i < 60 && !order.includes('large'); i += 1) { all.push(small(i)); await later(3) }
  await Promise.all(all)
  const at = order.indexOf('large')
  assert.ok(at > 0, 'it ran')
  assert.ok(Math.max(...ran) - asked < 40, `one that came ${Math.max(...ran) - asked} ms after it ran before it`)
  assert.ok(order.slice(0, at).includes('busy'), 'what came then was told to come again')
  // the largest there may be fits alone, its own file counted; past that it is not a matter of waiting
  assert.equal(await line({ bytes: 10, need: 90 }, () => 'done'), 'done')
  await assert.rejects(line({ bytes: 10, need: 91 }, () => assert.fail('it never ran')), { code: 'busy', alone: true })
})

test('a wait ends, and what waits has a limit: for one person, and for all by count, pixels and bytes', async () => {
  const line = turns({ each: { count: 2, pixels: 100 }, all: { count: 4, pixels: 150, bytes: 50 }, waitMs: 1000 })
  let done
  const first = line({ who: 'a' }, () => new Promise((end) => { done = end }))
  const busy = { code: 'busy' }
  const late = assert.rejects(line({ who: 'b', waitMs: 20 }, () => assert.fail('it never ran')), busy)
  await assert.rejects(line({ who: 'b', waitMs: 0 }, () => {}), busy)
  await late
  const waiting = [line({ who: 'a', pixels: 60 }, () => 'a1')]
  await assert.rejects(line({ who: 'a', pixels: 60 }, () => {}), busy, 'their pixels')
  waiting.push(line({ who: 'a', pixels: 10 }, () => 'a2'))
  await assert.rejects(line({ who: 'a' }, () => {}), busy, 'their count')
  waiting.push(line({ who: 'b', pixels: 70 }, () => 'b1'))
  await assert.rejects(line({ who: 'c', pixels: 20 }, () => {}), busy, 'all pixels')
  await assert.rejects(line({ who: 'c', bytes: 51 }, () => {}), busy, 'all bytes')
  waiting.push(line({ who: 'c', bytes: 50 }, () => 'c1'))
  await assert.rejects(line({ who: 'd' }, () => {}), busy, 'all by count')
  done('first')
  assert.deepEqual([await first, ...await Promise.all(waiting)], ['first', 'a1', 'a2', 'b1', 'c1'])
  assert.equal(await line({ who: 'd', pixels: 1e9, bytes: 1e9 }, () => 'free again'), 'free again', 'nothing of it is still counted')
})

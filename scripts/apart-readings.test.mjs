// Reading a repository's files beside the app (web/app/server/apart): one process each with its limits, a fair queue,
// the pipe between the two, and the words when a reading does not finish.
// Run: node --import ./scripts/one-engine.mjs --test scripts/apart-readings.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ApartError, runApart } from '../web/app/server/apart/child.mjs'
import { createComponentReader } from '../web/app/server/apart/components.mjs'
import { createDiagramReader, isLarge } from '../web/app/server/apart/diagrams.mjs'
import { READING, ReadingError, freeMb, readApart, readingError } from '../web/app/server/apart/readings.mjs'
import { createRoom, readersRoom } from '../web/app/server/apart/room.mjs'
import { bytesFrame, frame, frameReader } from '../web/app/server/apart/talk.mjs'
import { createTurns } from '../web/app/server/apart/turns.mjs'
import { turns as turnsOfPictures } from '../web/app/server/common/picture-turns.mjs'
import { componentFiles, componentView, componentViewFromFiles } from '../web/app/imports/api/common/security/views.mjs'
import { FILES, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { extract as extractPage } from '../web/app/imports/api/common/architecture/extract/pages.mjs'
import { securityDraw } from '../web/app/server/actions/slate-security.mjs'
import { canonicalFromModel, diagramPlans, parseMermaid } from '../web/app/imports/api/common/mermaid/index.mjs'
import { parseOutline } from '../web/app/imports/api/common/mermaid/outline.mjs'
import { DiagramImportError } from '../web/app/server/diagram-import/index.mjs'
import { takeApart } from '../web/app/server/diagram-import/take-apart.mjs'
import { createFileReader } from '../web/app/server/apart/files.mjs'
import { components, diagrams, files } from './repo-reading-program.mjs'
import { applyPlanToJSON, DEFAULT_FONTS } from 'slateboxjs/operations'

const says = (body) => `const answer = (x) => process.stdout.write(JSON.stringify(x), () => process.exit(0)); ${body}`
const soon = (ms = 5) => new Promise((resolve) => { setTimeout(resolve, ms) })
const turnsOf = (most = 9, perPerson = 9) => ({ living: createTurns({ most: 9, perPerson: 9 }), working: createTurns({ most, perPerson }) })
const read = (program, options = {}) => readApart(program, { person: 'ana', turns: turnsOf(), spare: () => 9999, ...options, limits: { ...READING, ...options.limits } })

test('private/apart/components.cjs is made from the source as it is now (node scripts/repo-reading-program.mjs --write)', () => {
  assert.equal(components.recorded(), components.stamp())
  assert.ok(components.sources().some((f) => f.endsWith('architecture/model.mjs')) && !components.sources().some((f) => f.includes('/enterprise/')))
})

test('a reader has no environment, no files, no other programs and, unless asked for, no network', async () => {
  process.env.SLATEBOX_TEST_SECRET = 'x'
  const got = await read(says(`
    const tried = (fn) => { try { fn(); return 'allowed' } catch (e) { return e.code } }
    const site = require('node:net').connect(9, '127.0.0.1')
    site.once('error', (e) => answer({ ok: true, value: { net: e.code, env: Object.keys(process.env).filter((k) => !k.startsWith('__CF') && k !== 'SHLVL'),
      read: tried(() => require('node:fs').readFileSync('/etc/hosts')), run: tried(() => require('node:child_process').spawnSync('true')) } }))`))
  delete process.env.SLATEBOX_TEST_SECRET
  assert.deepEqual(got, { net: 'ERR_ACCESS_DENIED', env: [], read: 'ERR_ACCESS_DENIED', run: 'ERR_ACCESS_DENIED' })
})

test('a reading gives its memory to a picture that wants it, and none starts until the picture is done', async () => {
  const pictures = turnsOfPictures({ large: 60, room: 100, spare: () => 9999, checkMs: 200 })
  const spare = () => freeMb({ wanted: pictures.wantsMemory, container: () => 9999, meminfo: () => '' })
  const waits = says('setInterval(() => {}, 1000)'), quick = says('answer({ ok: true, value: 7 })')
  let done
  const holding = new Promise((resolve) => { done = resolve })
  const ended = assert.rejects(read(waits, { spare }), { code: 'reading_no_room' })
  await soon(150)
  await pictures({ need: 40 }, () => soon(120)) // (an ordinary one leaves it be)
  let running = false
  const gone = ended.then(() => assert.equal(running, false, 'it ended before the picture began'))
  const heavy = pictures({ need: 80 }, () => { running = true; return holding })
  await gone
  await assert.rejects(read(quick, { spare, limits: { roomMs: 0 } }), { code: 'reading_no_room' })
  const later = read(quick, { spare })
  await soon(300)
  assert.equal(running, true)
  await assert.rejects(read(quick, { spare, limits: { roomMs: 0 } }), { code: 'reading_no_room' }, 'nor while it is being read')
  done()
  await heavy
  assert.equal(await later, 7)
})

test('a reader is counted with all it may take from the moment it may start, so that several never fill the server together', async () => {
  const room = createRoom()
  const ask = (needMb, waitMs = 0) => room.take({ needMb, mostMb: 420, waitMs, spare: () => 600 })
  // two that ask at the same moment do not both see the same free memory
  const [one, two] = await Promise.allSettled([ask(192), ask(192)])
  assert.deepEqual([one.status, two.reason?.code, room.owed()], ['fulfilled', 'no_room', 420])
  const memory = one.value.watching(() => 200)
  assert.equal(memory(1), 200)
  assert.equal(room.owed(), 220, 'what it holds is no longer free, and is not counted twice')
  await assert.rejects(ask(384), { code: 'no_room' }, 'one that needs more waits')
  const next = await ask(192)
  assert.equal(room.owed(), 640)
  one.value.end()
  next.end()
  assert.equal(room.owed(), 0)
  // a reading takes its place in the count as it starts, notes what it holds, and leaves it however it ends
  let held = 0
  const reading = read(says('setTimeout(() => answer({ ok: true, value: 7 }), 400)'), { room, spare: () => 600, memoryOf: () => held })
  await soon(100)
  assert.equal(room.owed(), READING.rssMb)
  held = 400
  await soon(150)
  assert.equal(room.owed(), READING.rssMb - 400)
  assert.equal(await reading, 7)
  assert.equal(room.owed(), 0)
  await assert.rejects(read(() => { throw new Error('no program') }, { room }))
  assert.deepEqual([room.owed(), readersRoom.owed()], [0, 0])
  // maps of repositories are in the same count
  const maps = readFileSync(new URL('../web/app/server/repo-map/meteor.js', import.meta.url), 'utf8')
  assert.match(maps, /freeMb\(\) - readersRoom\.owed\(\)/)
  assert.match(maps, /await readersRoom\.take\([\s\S]*scanApart\(source, at, \{ spare: freeMb, memoryOf: mine\.watching\(rssOf\) \}\)[\s\S]*mine\.end\(\)/)
})

test('a reading past its limits ends, in words that say what to do, and is not one to try again', async () => {
  const ended = async (program, options) => {
    const error = await read(program, options).then(() => null, (e) => e)
    assert.ok(error instanceof ReadingError && error.forPeople)
    return [error.code, error.status, error.message]
  }
  assert.deepEqual(await ended('for(;;){}', { limits: { hardMs: 300 } }), ['reading_too_slow', 422, 'This repository takes too long to read. Leave out some of its paths, then run this again.'])
  assert.deepEqual(await ended(says('const b = "a".repeat(65536); const go = () => { while (process.stdout.write(b)); process.stdout.once("drain", go) }; go()'), { limits: { answerBytes: 1e6 } }),
    ['reading_too_large', 422, 'This repository is too large to read at once. Leave out some of its paths, then run this again.'])
  assert.equal((await ended(says('const a = []; for (;;) a.push(new Array(1e5).fill(Math.random()))'), { limits: { heapMb: 32 } }))[0], 'reading_too_large')
  assert.equal((await ended(says('setInterval(() => {}, 1000)'), { memoryOf: () => READING.rssMb + 1 }))[0], 'reading_too_large')
})

test('one the system ended, one that stopped, and one with no memory for it are to be tried again', async () => {
  const code = async (program, options) => read(program, options).then(() => null, (e) => [e.code, e.status])
  let pid = 0
  assert.deepEqual(await code(says('setInterval(() => {}, 1000)'), { memoryOf: (p) => { if (!pid) process.kill(pid = p, 'SIGKILL'); return 0 } }), ['reading_failed', 503])
  assert.deepEqual(await code(says('throw new Error("no")')), ['reading_failed', 503])
  assert.deepEqual(await code(says('setInterval(() => {}, 1000)'), { spare: () => READING.needMb - 1, limits: { roomMs: 0 } }), ['reading_no_room', 503])
  let asked = 0
  assert.deepEqual(await code(says('setInterval(() => {}, 1000)'), { spare: () => (asked++ ? READING.spareMb - 1 : 9999) }), ['reading_no_room', 503], 'the app needs it back')
})

test('a small machine says how much memory it has free', () => {
  assert.equal(freeMb({ container: () => 500, meminfo: () => 'MemTotal:  1000000 kB\nMemAvailable:     102400 kB\n' }), 100)
  assert.equal(freeMb({ container: () => 50, meminfo: () => 'MemAvailable:     102400 kB\n' }), 50)
  assert.equal(freeMb({ container: () => Infinity, meminfo: () => { throw new Error('not Linux') } }), Infinity)
})

test('the file being read is named when its name is plain, else by its kind', () => {
  const slow = new ApartError('too_large', 'out of time at one thing')
  assert.equal(readingError(slow, { path: 'src/a b.go' }).message, 'src/a b.go takes too long to read. Add it to the paths to leave out, then run this again.')
  assert.equal(readingError(slow, { path: 'src/<b>.go' }).message, 'A .go file takes too long to read. Add it to the paths to leave out, then run this again.')
  assert.match(readingError(new ApartError('too_large', 'out of time'), { path: 'last.go' }).message, /^This repository takes too long/, 'its whole time: not one file')
  const own = new Error('mine')
  assert.equal(readingError(own), own)
})

test('a run that is stopped takes its reading with it', async () => {
  const stop = new AbortController()
  const reading = read('for(;;){}', { signal: stop.signal })
  setTimeout(() => stop.abort(new Error('canceled')), 100)
  await assert.rejects(reading, /canceled/)
  await assert.rejects(read('for(;;){}', { signal: AbortSignal.abort(new Error('canceled')) }), /canceled/)
})

test('turns go around the people waiting, at most one of each at work', async () => {
  const turns = createTurns({ most: 2, perPerson: 1, waitMs: 5000 })
  const order = []
  const back = []
  const ask = (person) => turns.take(person).then((done) => { order.push(person); back.push(done) })
  ask('ana'); ask('ana'); ask('ana'); ask('bo'); ask('cy'); ask('cy')
  await soon()
  assert.deepEqual(order, ['ana', 'bo'])
  for (let i = 0; i < 4; i += 1) {
    back[i]()
    back[i]() // (given back once, however often it is said)
    await soon()
  }
  assert.deepEqual(order.slice(2).sort(), ['ana', 'ana', 'cy', 'cy'])
  assert.notEqual(order[2], order[3], 'the others are asked before the same person again')
  for (const done of back) done()
  assert.deepEqual(turns.state(), { taken: 0, waiting: 0 })
})

test('where only so many may wait, one more is told at once that it is busy', async () => {
  const turns = createTurns({ most: 1, perPerson: 1 })
  const queue = { most: 3, perPerson: 2 }
  const done = await turns.take('ana', { queue })
  const waiting = ['ana', 'ana', 'bo'].map((person) => turns.take(person, { queue }))
  await assert.rejects(turns.take('ana', { queue }), { code: 'busy' })
  await assert.rejects(turns.take('cy', { queue }), { code: 'busy' })
  assert.deepEqual(turns.state(), { taken: 1, waiting: 3 })
  done()
  await Promise.all(waiting.map(async (one) => (await one)()))
  assert.deepEqual(turns.state(), { taken: 0, waiting: 0 })
})

test('a program is put together once it is its turn', async () => {
  const turns = turnsOf(1, 1)
  const others = await turns.living.take('bo')
  const mine = await turns.working.take('bo')
  let made = 0
  const reading = read(async () => { made += 1; return says('answer({ ok: true, value: 7 })') }, { turns })
  await soon(30)
  assert.equal(made, 0)
  mine()
  others()
  assert.deepEqual([await reading, made], [7, 1])
})

test('a wait for a turn ends after its time, or with its run', async () => {
  const turns = createTurns({ most: 1, perPerson: 1 })
  const done = await turns.take('ana')
  await assert.rejects(turns.take('bo', { waitMs: 20 }), { code: 'busy' })
  const stop = new AbortController()
  const waiting = turns.take('bo', { signal: stop.signal })
  stop.abort()
  await assert.rejects(waiting, { code: 'stopped' })
  assert.deepEqual(turns.state(), { taken: 1, waiting: 0 })
  done()
  assert.equal(readingError(Object.assign(new Error('busy'), { code: 'busy' })).status, 503)
})

test('frames come whole from any pieces, and too much of them ends it', () => {
  const sent = Buffer.concat([...frame({ a: 'é'.repeat(300) }), ...bytesFrame(7, Buffer.from('xyz')), ...bytesFrame(7, Buffer.alloc(0)), ...frame({ b: 1 })])
  for (const size of [1, 3, 64, sent.length]) {
    const got = []
    const feed = frameReader({ onMessage: (m) => got.push(m), onBytes: (id, b) => got.push([id, String(b)]) })
    for (let i = 0; i < sent.length; i += size) feed(sent.subarray(i, i + size))
    assert.deepEqual(got, [{ a: 'é'.repeat(300) }, [7, 'xyz'], [7, ''], { b: 1 }])
  }
  for (const limit of [{ most: 100 }, { total: 100 }]) {
    let over = 0
    const feed = frameReader({ onMessage: () => {}, onTooMuch: () => { over += 1 }, ...limit })
    feed(sent)
    feed(sent)
    assert.equal(over, 1)
  }
})

test('its clock stands still while it waits for the app, and starts again for each thing', async () => {
  const talk = (each) => (pipe, { pause, resume, at }) => {
    pipe.on('data', () => {
      at('src/a.go')
      pause()
      setTimeout(() => { resume(); pipe.write('x') }, each)
    })
  }
  const asks = (n, then) => says(`const { createReadStream, writeSync } = require('node:fs'); const pipe = createReadStream(null, { fd: 3, autoClose: false }); let n = 0; pipe.on('data', () => { if (++n < ${n}) writeSync(3, '?'); else { ${then} } }); writeSync(3, '?')`)
  assert.equal(await read(asks(3, 'answer({ ok: true, value: n })'), { talk: talk(300), limits: { hardMs: 800, stretchMs: 600 } }), 3)
  await assert.rejects(read(asks(1, 'for(;;){}'), { talk: talk(1), limits: { stretchMs: 1000 } }), { code: 'reading_too_slow', message: /^src\/a\.go takes too long/ })
})

test('answers that come back together share the one turn a person has', async () => {
  const turns = turnsOf(2, 1)
  const got = await read(says('setInterval(() => {}, 1000)'), { turns, talk(pipe, { end, rest, again }) {
    rest()
    rest()
    Promise.all([again(), again()]).then(() => again()).then(() => end(Object.assign(new Error('both'), { taken: turns.working.state() })), end)
  } }).catch((error) => error)
  assert.deepEqual([got.message, got.taken], ['both', { taken: 1, waiting: 0 }])
  assert.deepEqual(turns.working.state(), { taken: 0, waiting: 0 })
})

test('a wait for a turn that its reading ends says how the reading ended', async () => {
  const turns = turnsOf(1, 1)
  let waited = null
  const ended = await read(says('setTimeout(() => process.exit(3), 300)'), { turns, talk(pipe, { rest, again }) {
    rest()
    const others = turns.working.take('bo')
    waited = again().then(() => null, (error) => error).finally(async () => (await others)())
  } }).catch((error) => error)
  assert.deepEqual([ended.code, ended.status], ['reading_failed', 503])
  assert.equal(await waited, ended)
  const stop = new AbortController()
  const stopped = read(says('setInterval(() => {}, 1000)'), { turns, signal: stop.signal, talk(pipe, { rest, again }) {
    rest()
    const others = turns.working.take('bo')
    waited = again().then(() => null, (error) => error).finally(async () => (await others)())
    setTimeout(() => stop.abort(new Error('canceled')), 20)
  } })
  await assert.rejects(stopped, /canceled/)
  assert.match((await waited).message, /canceled/)
})

test('a component view of files read apart is the view read here', async () => {
  const program = async () => readFileSync(fileURLToPath(new URL('../web/app/private/apart/components.cjs', import.meta.url)), 'utf8')
  const reader = createComponentReader({ program, turns: turnsOf() })
  const files = Object.entries(FILES).map(([path, text]) => ({ path, text }))
  const at = { repo: REPO, sha: 'a'.repeat(40) }
  assert.deepEqual(componentView({ ...(await reader(componentFiles(files), { repo: REPO, person: 'ana' })), ...at }), componentViewFromFiles(files, at))
  assert.match(readFileSync(new URL('../web/app/server/actions/mount.js', import.meta.url), 'utf8'), /deps\.readComponents = createComponentReader\(/)
})

// Long files with much space in them, or one piece over and over: [path, its start, the piece]. Each is a matter of moments.
const LONG = Object.freeze([
  ['a.js', 'import', '\n'], ['b.js', 'export', ' '], ['a.py', 'from', ' '], ['b.py', '', "@a.route('/a',methods=["], ['a.go', 'import (', '\n'], ['A.java', 'import a', '\n'],
  ['a.rs', 'pub(a', '\n'], ['a.rb', 'require', '\n'], ['config/routes.rb', 'resource', '\n'], ['main.tf', 'resource "a"', '\n'], ['b.tf', 'module "a" {\nsource', '\n'],
  ['a.proto', '', 'service a {rpc a('], ['.env.example', 'export', '\n'], ['setup.cfg', 'package_dir =', ' '],
])
test('long files of every kind are read in moments', () => {
  const files = LONG.map(([path, start, piece]) => [path, start + piece.repeat(40000 / piece.length)])
  const reader = new URL('../web/app/imports/api/common/security/files-model.mjs', import.meta.url).href
  const ran = spawnSync(process.execPath, ['--input-type=module', '-e', `import { modelOfFiles } from ${JSON.stringify(reader)}
    let text = ''; for await (const piece of process.stdin) text += piece
    for (const file of JSON.parse(text)) { modelOfFiles([file]); console.log(file[0]) }`], { input: JSON.stringify(files), timeout: 20000, encoding: 'utf8' })
  assert.deepEqual(ran.stdout.trim().split('\n'), LONG.map(([path]) => path), ran.stderr)
})

test('a page is named by the words of its title, with a space before the closing quote or none', () => {
  for (const title of ['T t', '"T t"', "'T t'", '"T t "', "'T t ' ", '"T t\t"']) assert.equal(extractPage('docs/a.md', `---\ntitle: ${title}\n---\n`).page.title, 'T t', title)
})

test('files that take too long are said so in words for the one who sent them, and nothing is drawn', async () => {
  const program = async () => 'for (;;) {}'
  const reader = createComponentReader({ program, turns: turnsOf(), spare: () => 9999, limits: { ...READING, hardMs: 200 } })
  const draw = (deps) => securityDraw.handler({ kind: 'person', userId: 'ana' }, { what: 'architecture', files: [{ path: 'docker-compose.yml', text: 'services: {}' }] }, { deps, mode: 'save', now: () => 0 })
  await assert.rejects(draw({ readComponents: reader, loadUser: async (id) => ({ _id: id }) }), (error) => {
    assert.deepEqual([error.status, error.code, error.message], [422, 'reading_too_slow', 'These files took too long to read. Send fewer or smaller ones.'])
    return true
  })
  // one person has a place at a time and a few may wait; the next is told at once
  const busy = createComponentReader({ program, turns: turnsOf(1, 1), spare: () => 9999, limits: { ...READING, hardMs: 400, queue: { most: 1, perPerson: 1 } } })
  const asked = await Promise.allSettled([1, 2, 3].map(() => busy([['a.js', '']], { person: 'ana' })))
  assert.deepEqual(asked.map((one) => one.reason.code), ['reading_too_slow', 'reading_too_slow', 'reading_busy'])
})

const committed = (name) => async () => readFileSync(fileURLToPath(new URL(`../web/app/private/apart/${name}`, import.meta.url)), 'utf8')
const plan = (tasks) => 'gantt\n' + Array.from({ length: tasks }, (_, i) => `${i % 10 ? '' : `section Part ${i / 10}\n`}Task ${i} : t${i}, ${i ? `after t${i - 1}` : '2026-01-01'}, 3d`).join('\n')
const plain = (value) => JSON.parse(JSON.stringify(value))
const flow = (notes, lines, step = 7) => 'flowchart LR\n' + Array.from({ length: lines }, (_, i) => `n${i % notes}[Note ${i % notes}] -->|to| n${(i * step + 1) % notes}`).join('\n')

test('private/apart/diagrams.cjs is made from the source as it is now (node scripts/repo-reading-program.mjs --write)', () => {
  assert.equal(diagrams.recorded(), diagrams.stamp())
  assert.ok(!diagrams.sources().some((f) => f.includes('/enterprise/')))
})

test('a diagram laid out apart is the diagram laid out here: new, on a slate, an outline, and synced', async () => {
  const lay = createDiagramReader({ program: committed('diagrams.cjs'), turns: turnsOf() })
  const text = flow(60, 90)
  const er = 'erDiagram\n' + Array.from({ length: 80 }, (_, i) => `E${i % 50} ||--o{ E${(i * 3 + 1) % 50} : has`).join('\n')
  const onSlate = { existingIds: ['n1', 'E2'], existingConnectorIds: [], origin: { x: 900, y: 40 }, noteStyle: { fontFamily: `${DEFAULT_FONTS[2]}, serif`, backgroundColor: '#ff0000' } }
  for (const [mermaid, options] of [[text, { origin: { x: 0, y: 0 } }], [text, onSlate], [er, onSlate], [plan(70), onSlate]]) {
    assert.ok(isLarge(parseMermaid(mermaid)))
    assert.deepEqual(plain(await lay({ source: { mermaid }, options }, { person: 'ana' })), plain(diagramPlans(parseMermaid(mermaid), options)))
  }
  const outline = 'one\n  two\n  three'
  assert.deepEqual(plain(await lay({ source: { outline, title: 'Plan' }, options: {} }, { person: 'ana' })), plain(diagramPlans(parseOutline(outline, { title: 'Plan' }), {})))
  const across = parseOutline(Array.from({ length: 60 }, (_, i) => `${i % 6 ? '  ' : ''}idea ${i}`).join('\n'))
  across.relations = Array.from({ length: 130 }, (_, i) => ({ from: `idea${i % 60 + 1}`, to: `idea${(i * 7 + 3) % 60 + 1}`, text: 'see' }))
  assert.ok(isLarge(across))
  assert.deepEqual(plain(await lay({ source: { model: across }, options: onSlate }, { person: 'ana' })), plain(diagramPlans(across, onSlate)))
  const slate = diagramPlans(parseMermaid(text)).plans.reduce((now, plan) => applyPlanToJSON(now, plan, { userMessage: 'x', requireMatches: true }).slate, { options: {}, nodes: [] })
  const next = flow(66, 100)
  const touched = { n1: ['text'], n2: ['deleted'] }
  const there = await lay({ source: { mermaid: next }, sync: { current: slate, base: text, touched } }, { person: 'ana' })
  assert.ok(there.created.length && there.plans.length)
  assert.deepEqual(plain(there), plain(diagramPlans(parseMermaid(next), { sync: { current: slate, base: canonicalFromModel(parseMermaid(text)), touched } })))
})

test('a small diagram, a small plan and a mind map are laid out where they are asked for', () => {
  for (const text of [flow(40, 60), plan(50), 'mindmap\n  root\n' + '    idea\n'.repeat(300)]) assert.equal(isLarge(parseMermaid(text)), false)
  for (const text of [flow(80, 90), plan(70), 'gantt\n' + 'task :2026-01-01, 3d\n'.repeat(130)]) assert.equal(isLarge(parseMermaid(text)), true)
  assert.equal(isLarge({ type: 'mindmap', root: {}, relations: Array(130).fill({}) }), true, 'lines across a mind map')
})

test('a diagram that cannot be laid out says why, in the diagram\'s own words', async () => {
  const lay = (program, { plan, ...options } = {}) => createDiagramReader({ program: async () => program, turns: turnsOf(), spare: () => 9999, ...options, limits: { ...READING, ...options.limits } })({ source: { mermaid: 'flowchart LR\na-->b' } }, { person: 'ana', plan }).then(() => null, (e) => [e.name, e.code, e.status, e.message])
  const nested = 'flowchart LR\n' + Array.from({ length: 49 }, (_, i) => `subgraph s${i}\nx${i}`).join('\n') + '\nend'.repeat(49)
  const here = (() => { try { return diagramPlans(parseMermaid(nested)) } catch (e) { return [e.code, e.status, e.message] } })()
  const there = await createDiagramReader({ program: committed('diagrams.cjs'), turns: turnsOf() })({ source: { mermaid: nested }, options: {} }, { person: 'ana' }).then(() => null, (e) => [e.code, e.status, e.message])
  assert.deepEqual(there, here)
  assert.deepEqual(await lay('for(;;){}', { limits: { hardMs: 300 } }), ['MermaidError', 'mermaid_too_large', 422, 'This diagram takes too long to lay out. Split it into smaller diagrams.'])
  assert.equal((await lay('for(;;){}', { plan: true, limits: { hardMs: 300 } }))[3], 'This plan takes too long to lay out. Split it into smaller plans.')
  assert.deepEqual(await lay('', { spare: () => 1, limits: { roomMs: 0 } }), ['ReadingError', 'reading_no_room', 503, 'This diagram could not be laid out right now. Try again in a few minutes.'])
  assert.match(readFileSync(new URL('../web/app/server/actions/mount.js', import.meta.url), 'utf8'), /deps\.layOutDiagram = createDiagramReader\(/)
})

test('a large diagram waits while pictures have the memory, and one they ended is laid out after them', async () => {
  const text = flow(60, 90)
  const wanted = plain(diagramPlans(parseMermaid(text), {}))
  let free = 0
  let begun = 0
  const lay = (limits = {}) => createDiagramReader({
    program: async () => {
      begun += 1
      // (the first is still at work when a picture comes)
      return begun === 1 && limits.hold ? 'setInterval(() => {}, 1000)' : committed('diagrams.cjs')()
    }, turns: turnsOf(), spare: () => free, limits: { ...READING, roomMs: 8000, ...limits },
  })({ source: { mermaid: text }, options: {} }, { person: 'ana' })
  // waiting: nothing starts until the pictures are done
  setTimeout(() => { assert.equal(begun, 0); free = 9999 }, 700)
  assert.deepEqual(plain(await lay()), wanted)
  assert.equal(begun, 1)
  // ended by a picture midway: begun again once it is done
  begun = 0
  setTimeout(() => { assert.equal(begun, 1); free = 0 }, 300)
  setTimeout(() => { free = 9999 }, 900)
  assert.deepEqual(plain(await lay({ hold: true })), wanted)
  assert.equal(begun, 2)
  // for as long as it may wait, and not a second time over
  free = 0
  const from = Date.now()
  await assert.rejects(lay({ roomMs: 1200 }), { code: 'reading_no_room', status: 503 })
  assert.ok(Date.now() - from < 3000)
  // the wait the app gives it is longer than one for a picture (picture-turns.mjs aloneMs, holdMs)
  assert.match(readFileSync(new URL('../web/app/server/apart/diagrams.mjs', import.meta.url), 'utf8'), /roomMs: 30000/)
})

test('everyone else is answered while a reading works', async () => {
  let last = performance.now()
  let longest = 0
  const reading = read('for(;;){}', { limits: { hardMs: 1200 } }).catch(() => {})
  await soon(100)
  last = performance.now()
  const probe = setInterval(() => {
    longest = Math.max(longest, performance.now() - last)
    last = performance.now()
  }, 5)
  await reading
  clearInterval(probe)
  assert.ok(longest < 500, `${longest} ms`)
})

test('the runner of a reader needs nothing of who starts it', async () => {
  await assert.rejects(runApart('process.exit(3)', { limits: READING }), { code: 'failed' })
})

const brought = (path) => readFileSync(new URL(`./fixtures/diagram-import/${path}`, import.meta.url))
// a value that is not there is left out on the way; bytes come back as bytes
const told = (value) => JSON.parse(JSON.stringify(value, function (key, was) { return Buffer.isBuffer(this[key]) ? `bytes ${this[key].toString('base64')}` : was }))
const filesHere = (options) => createFileReader({ program: committed('files.cjs'), turns: turnsOf(), spare: () => 9999, ...options })

test('private/apart/files.cjs is made from the source as it is now (node scripts/repo-reading-program.mjs --write)', () => {
  assert.equal(files.recorded(), files.stamp())
  assert.ok(!files.sources().some((f) => f.includes('/enterprise/')))
})

test('a file read apart is the file read here: every kind, its pictures, and a document', async () => {
  const reader = filesHere()
  const names = ['', 'pictures/'].flatMap((dir) => readdirSync(new URL(`./fixtures/diagram-import/${dir}`, import.meta.url), { withFileTypes: true }).filter((one) => one.isFile()).map((one) => dir + one.name))
  const kinds = new Set()
  let pictures = 0
  for (const path of names) {
    const bytes = brought(path)
    const file = { fileName: path, name: 'Plan', maxBytes: 20 * 1024 * 1024 }
    let here
    try { here = takeApart(bytes, file) } catch (error) {
      await assert.rejects(reader(bytes, file, { person: 'ana' }), { name: error.name, code: error.code, message: error.message }, path)
      continue
    }
    const there = await reader(bytes, file, { person: 'ana' })
    kinds.add(there.format)
    assert.deepEqual(told(there), told(here), path)
    pictures += JSON.stringify(there).split('"type":"Buffer"').length - 1
  }
  assert.ok(kinds.size >= 10, [...kinds].join())
  assert.ok(pictures > 4, `${pictures}`)
  assert.deepEqual(await reader(Buffer.from('# Plan\n\nShip it'), { document: true, maxBytes: 1000 }, { person: 'ana' }), { source: { kind: 'text', text: '# Plan\n\nShip it' } })
  const pdf = Buffer.from('%PDF-1.7 a page')
  assert.deepEqual(await reader(pdf, { document: true, maxBytes: 1000 }, { person: 'ana' }), takeApart(pdf, { document: true, maxBytes: 1000 }))
  assert.deepEqual(await reader(Buffer.from('a word'), { fileName: 'x.bin' }, { person: 'ana' }), { format: null })
})

test('a file that is damaged, too slow or too large is refused in plain words, and one with no turn or memory is to be tried again', async () => {
  const reader = filesHere()
  await assert.rejects(reader(Buffer.from('{ not json'), { format: 'excalidraw' }, { person: 'ana' }), (error) => error instanceof DiagramImportError && error.code === 'diagram_invalid')
  await assert.rejects(reader(Buffer.alloc(0), { format: 'excalidraw' }, { person: 'ana' }), { code: 'diagram_empty' })
  const file = Buffer.from('a -> b')
  const limits = { ...READING, roomMs: 0, hardMs: 700 }
  const slow = filesHere({ program: () => 'for(;;){}', limits })
  await assert.rejects(slow(file, { format: 'dot' }, { person: 'ana' }), { code: 'diagram_too_large', message: 'The file takes too long to read. Split it into smaller files.' })
  const large = filesHere({ program: () => 'process.abort()', limits })
  await assert.rejects(large(file, { format: 'dot' }, { person: 'ana' }), { code: 'diagram_too_large', message: 'The file is too large to read at once. Split it into smaller files.' })
  const logged = []
  const broken = filesHere({ log: (error) => logged.push(error.cause.message), program: () => `process.stdout.write(JSON.stringify({ ok: false, code: 'diagram_invalid', message: 'No.', unforeseen: 'reading dot: TypeError: x' }), () => process.exit(0))` })
  await assert.rejects(broken(file, { format: 'dot' }, { person: 'ana' }), { name: 'DiagramImportError', code: 'diagram_invalid', message: 'No.' })
  assert.deepEqual(logged, ['reading dot: TypeError: x'], 'what no test foresaw is in the server log')
  const full = filesHere({ limits, spare: () => 100 })
  await assert.rejects(full(file, { format: 'dot' }, { person: 'ana' }), { code: 'reading_no_room', status: 503, message: 'This server has too little free memory to read the file right now. Try again in a few minutes.' })
})

test('every import hands its file to that reader, and nothing else on the server reads one in its own thread', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const source = (file) => readFileSync(`${root}/${file}`, 'utf8')
  for (const [file, line] of [
    ['web/app/server/actions/mount.js', 'deps.takeApart = takeFileApart'],
    ['enterprise/server/index.js', 'createCanvaImport(() => started?.canva ?? null, { takeApart: (...file) => started.takeFileApart(...file)'],
    ['enterprise/server/meteor.js', "import { takeFileApart } from '/server/apart/meteor'"],
    ['enterprise/server/meteor.js', 'return { service, zoomInstall, takeFileApart,'],
    ['enterprise/server/recipes/meteor.js', 'takeApart: takeFileApart'],
  ]) assert.ok(source(file).includes(line), file)
  // (chat-files reads in the page worker, a thread of its own: common/page-pool.mjs)
  const own = ['web/app/server/diagram-import/', 'web/app/server/chat-files/diagram-words.mjs']
  const readers = ['web/app/server', 'enterprise/server'].flatMap((dir) => readdirSync(`${root}/${dir}`, { recursive: true }).map((file) => `${dir}/${file}`))
    .filter((file) => /\.m?js$/.test(file) && !own.some((one) => file.startsWith(one)) && /\breadDiagram\(|import \{[^}]*\bimportFile\b[^}]*\} from '[^']*diagram-import\//.test(source(file)))
  assert.deepEqual(readers, [])
})

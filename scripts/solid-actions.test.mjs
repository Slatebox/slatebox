// solids.check, solids.picture and solids.export: found by an agent in describe, called through exec, REST and the app,
// over the real worker thread (private/solid/worker.cjs). The worked example in solids.check's own text is run as it is
// written, and its STEP and DXF files are read back. The thread's limits hold a slate that would never end, and every
// refusal names the note and what to do.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { buildClientManifest, buildServedClient, describeClient, renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildOpenApi } from '../web/app/server/actions/openapi.mjs'
import { serverMemory, serverSpare, usedShare } from '../web/app/server/common/memory-room.mjs'
import { createSolidRunner, heaviestNotes, noteNamed, SOLID_WORK, SolidBusy, SolidRefused, SolidTooSmall } from '../web/app/server/common/solid-worker.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { localLimits } from '../packages/slatebox-mcp/src/exec/local-runner.js'
import { solidNote, solidWorld, WORKER } from './solid-world.mjs'

const NAMES = ['solids.check', 'solids.export', 'solids.picture']
const EXAMPLE = createAppRegistry({ deps: {}, solids: true }).get('solids.check').description

// ---- found, and only while 3D is on ---------------------------------------------------------------

test('off: no list, contract, client or description has a word of solids; on: all of them have the three', () => {
  const off = createAppRegistry({ deps: {}, solids: false })
  const manifest = buildClientManifest(off)
  assert.deepEqual(off.list().filter((action) => action.id.startsWith('solids.')), [])
  assert.doesNotMatch(JSON.stringify([describeClient(manifest), manifest.areas, manifest.makes, Object.keys(buildOpenApi(off).paths)]), /solids|3D/)
  const on = createAppRegistry({ deps: {}, solids: true })
  assert.deepEqual(on.list().map((action) => action.id).filter((id) => id.startsWith('solids.')).sort(), NAMES)
  const { paths } = buildOpenApi(on)
  for (const path of ['/slates/{shareId}/solids', '/slates/{shareId}/solids/export', '/slates/{shareId}/solids/picture']) assert.ok(paths[path]?.get, path)
})

test('on: describe finds them by the words people use, says what they make, and none is a typed tool of its own', () => {
  const registry = createAppRegistry({ deps: {}, solids: true })
  const manifest = buildClientManifest(registry)
  // ("STEP" and "3d print" find the first twelve methods that speak of steps or of printing, as before 3D: the index, below,
  // names the file and the print)
  for (const q of ['3D', 'STL', 'CNC', 'extrude', 'laser cut', 'cad', 'DXF', 'glb'])
    assert.ok(describeClient(manifest, { q }).methods.some((method) => NAMES.includes(method.name)), q)
  const index = describeClient(manifest)
  assert.match(index.areas.find((area) => area.area === 'solids').purpose, /STEP/)
  assert.match(index.makes.at(-1).label, /3D print/)
  assert.deepEqual(index.makes.at(-1), { id: 'solid', label: 'Make a part or a model in 3D (CAD, laser cut, 3D print, games)', say: 'Make a bracket with two 5 mm holes and give me a STEP file', methods: ['slates.applyOperations', 'solids.check', 'solids.export'] })
  const typed = renderExecTool(manifest).typed.map((tool) => tool.method)
  for (const id of NAMES) assert.equal(typed.includes(id), false, id)
  // …nor one that a published slatebox-mcp would list from this server
  assert.doesNotMatch(JSON.stringify(buildServedClient(registry).typed.map((tool) => tool.name)), /solid/)
})

// ---- the bracket, from describe's own words -------------------------------------------------------

/** The example's operations, read out of the text an agent gets. */
function exampleOperations(text) {
  const from = text.indexOf('operations: [') + 'operations: '.length
  const list = text.slice(from, text.indexOf(', and hole2 the same', from)) + ']'
  const operations = new Function(`return ${list}`)()
  const [x, y] = text.match(/hole2 the same at x: (\d+), y: (\d+)/).slice(1).map(Number)
  return [...operations, { ...structuredClone(operations.at(-1)), ids: ['hole2'], x, y }]
}
/** Each corner and circle of a DXF written in mm: [[x, y]…], [[x, y, r]…]. */
function dxfShapes(text) {
  const pairs = text.split(/\r?\n/).reduce((all, line, i, lines) => (i % 2 ? all : [...all, [line.trim(), lines[i + 1]?.trim()]]), [])
  const shapes = []
  for (const [code, value] of pairs.slice(pairs.findIndex(([, each]) => each === 'ENTITIES'))) {
    if (code === '0') shapes.push({ kind: value, at: [] })
    else if (code === '10') shapes.at(-1)?.at.push([Number(value)])
    else if (code === '20') shapes.at(-1)?.at.at(-1)?.push(Number(value))
    else if (code === '40' && shapes.length) shapes.at(-1).r = Number(value)
  }
  return shapes
}

test('an agent with describe and exec alone makes the bracket from an empty slate, looks at it, and gets a STEP and a DXF of the right size', async (t) => {
  const w = await solidWorld(t)
  w.put('part')
  const agent = await w.principalFor()
  const manifest = buildClientManifest(w.registry)
  const text = describeClient(manifest, { methods: ['solids.check'] }).methods[0].summary
  const out = await w.exec.service.run({ principal: agent, intent: 'a bracket', code: `
    const shareId = 'part'
    const { revision } = await slatebox.slates.get({ shareId })
    const edit = await slatebox.slates.applyOperations({ shareId, expectedRevision: revision, plan: { message: 'A bracket', operations: ${JSON.stringify(exampleOperations(text))} } })
    const check = await slatebox.solids.check({ shareId, for: 'cad' })
    const picture = await slatebox.solids.picture({ shareId, view: 'corner', width: 640 })
    const step = await slatebox.solids.export({ shareId, format: 'step' })
    const dxf = await slatebox.solids.export({ shareId, format: 'dxf' })
    const inches = await slatebox.solids.export({ shareId, format: 'dxf', inch: true, ids: 'foot,hole2' })
    return { edit, check, picture, step, dxf, inches }` })
  assert.equal(out.status, 'completed', JSON.stringify(out.error))
  const { edit, check, picture, step, dxf, inches } = out.result
  assert.equal(edit.outcome, 'suggested', 'an agent a person has not let edit directly')
  assert.deepEqual([check.ok, check.size, check.bodies, check.partCount], [true, { x: 60, y: 40, z: 3, unit: 'mm' }, 1, 1])
  // an L of 60 x 10 and 10 x 30, less two holes of 5
  assert.ok(Math.abs(check.parts[0].volume - (900 - 2 * Math.PI * 6.25) * 3) < 1e-6)
  for (const each of [check, picture, step, dxf]) assert.deepEqual(each.includesWaiting, { suggestions: 4 })
  assert.equal(step.warnings.at(-1).code, 'includes_waiting')
  const files = {}
  for (const [name, made] of Object.entries({ picture, step, dxf, inches })) {
    assert.match(made.fileName, /-draft\.(png|step|dxf)$/)
    const answer = await fetch(made.url)
    assert.equal(answer.status, 200, name)
    assert.equal(answer.headers.get('content-type'), made.mimeType)
    assert.match(answer.headers.get('content-disposition'), /^attachment; /)
    files[name] = Buffer.from(await answer.arrayBuffer())
    assert.equal(files[name].length, made.bytes)
  }
  assert.equal(files.picture.toString('latin1', 1, 4), 'PNG')
  assert.deepEqual([files.picture.readUInt32BE(16), files.picture.readUInt32BE(20)], [picture.width, picture.height])
  assert.equal(picture.width, 640)
  const points = [...files.step.toString().matchAll(/CARTESIAN_POINT\('[^']*',\(([^)]*)\)\)/g)].map(([, at]) => at.split(',').map(Number))
  for (const [axis, side] of [60, 40, 3].entries()) {
    const values = points.map((point) => point[axis])
    assert.ok(Math.abs(Math.max(...values) - Math.min(...values) - side) < 0.001, `axis ${axis}`)
  }
  assert.equal([...files.step.toString().matchAll(/CYLINDRICAL_SURFACE\('[^']*',#\d+,2\.5\)/g)].length > 1, true, 'two holes of 5 mm')
  const shapes = dxfShapes(files.dxf.toString())
  assert.deepEqual(shapes.filter((shape) => shape.kind === 'CIRCLE').map((shape) => shape.r), [2.5, 2.5])
  const corners = shapes.filter((shape) => shape.kind === 'LWPOLYLINE').flatMap((shape) => shape.at)
  for (const [axis, side] of [60, 40].entries()) assert.ok(Math.abs(Math.max(...corners.map((at) => at[axis])) - Math.min(...corners.map((at) => at[axis])) - side) < 0.001)
  assert.ok(Math.abs(dxfShapes(files.inches.toString()).find((shape) => shape.kind === 'CIRCLE').r - 2.5 / 25.4) < 1e-5)
  // nothing was saved: the stored slate has nothing to make a file of
  await assert.rejects(w.registry.run(agent, 'solids.export', { shareId: 'part', format: 'step', saved: true }), (error) => error.status === 422 && error.details.issues[0].code === 'nothing_solid')
  assert.equal(w.slate('part').nodes.length, 0)
})

test('a pin in a pocket: the file holds the pocket as deep and the pin as high as they are drawn, and the pin stands on the floor', async (t) => {
  const w = await solidWorld(t), box = (id, at, side, more) => solidNote(id, { xPos: at, yPos: at, width: side, height: side, ...more })
  // in mm: a plate 40 x 40 x 10, a pocket 20 x 20 and 4 deep, and in it a pin 6 x 6, over the plate's surface and under it
  for (const [high, name] of [[12, 'tall'], [3, 'low']]) {
    w.put(name, [box('plate', 0, 400, { solidKind: 'add', solidBase: 0, solidThickness: 100 }), box('pocket', 100, 200, { solidKind: 'cut', solidDepth: 40 }), box('pin', 170, 60, { solidKind: 'add', solidThickness: high * 10 })], { options: { space3d: { v: 1, mmPerUnit: 0.1, unit: 'mm' } } })
    const { body: check } = await w.registry.run(w.owner, 'solids.check', { shareId: name, for: 'cad' })
    assert.deepEqual(check.parts.map(({ volume }) => Math.round(volume)).sort((a, b) => b - a), [40 * 40 * 10 - 20 * 20 * 4, 36 * high], name)
    const { body: { url } } = await w.registry.run(w.owner, 'solids.export', { shareId: name, format: 'stl' }), stl = Buffer.from(await (await fetch(url)).arrayBuffer())
    let six = 0; const heights = new Set()
    for (let i = 0; i < stl.readUInt32LE(80); i++) {
      const [a, b, c] = [12, 24, 36].map((from) => [0, 4, 8].map((k) => stl.readFloatLE(84 + i * 50 + from + k)))
      six += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])
      for (const [, , z] of [a, b, c]) heights.add(+z.toFixed(3))
    }
    assert.ok(Math.abs(six / 6 - (14400 + 36 * high)) < 0.1, `${name}: ${six / 6} mm3`)
    assert.deepEqual([...heights].sort((a, b) => a - b), [...new Set([0, 6, 10, 6 + high])].sort((a, b) => a - b), name)
  }
})

test('what waits counts whole: an agent\'s own change and removal of saved notes too, and nobody else\'s', async (t) => {
  const w = await solidWorld(t)
  w.put('plate', [solidNote('plate', { width: 400, height: 300, text: 'Plate' }), solidNote('bore', { xPos: 50, yPos: 50, vectorPath: 'ellipse', width: 40, height: 40 }), solidNote('spare', { xPos: 600 })], { options: { space3d: { v: 1, mmPerUnit: 0.1, thickness: 20 } } })
  const [agent, other] = [await w.principalFor(), await w.principalFor(undefined, 'owner')]
  const read = async (who, input = {}) => (await w.registry.run(who, 'solids.check', { shareId: 'plate', ...input })).body
  assert.equal((await read(agent)).partCount, 3)
  await w.registry.run(agent, 'slates.applyOperations', { shareId: 'plate', expectedRevision: 0, plan: { message: 'A hole', operations: [
    { kind: 'update_nodes', target: { ids: ['bore'] }, changes: { solid: { kind: 'cut' } } }, { kind: 'delete_nodes', target: { ids: ['spare'] } }] } })
  const mine = await read(agent)
  assert.deepEqual([mine.partCount, mine.includesWaiting], [1, { suggestions: 2 }])
  assert.ok(Math.abs(mine.parts[0].volume - (1200 - Math.PI * 4) * 2) < 1e-6)
  for (const [who, input] of [[agent, { saved: true }], [other, {}], [w.owner, {}]]) {
    const saved = await read(who, input)
    assert.deepEqual([saved.partCount, saved.includesWaiting], [3, null])
  }
  await assert.rejects(read(agent, { ids: 'plate,spare,nope' }), (error) => error.code === 'note_not_found' && /spare, nope/.test(error.message) && error.details.noteIds.length === 2)
})

// ---- refusals -------------------------------------------------------------------------------------

test('a refusal names the note and the remedy, over REST too; its operations put it right as they are; details hold no one\'s words', async (t) => {
  const w = await solidWorld(t)
  const words = 'Lid "9" <b>'
  w.put('lid', [solidNote('lid', { text: words, width: 300, height: 200 }), solidNote('deep', { xPos: 40, yPos: 40, vectorPath: 'ellipse', width: 50, height: 50, text: 'Pocket', solidKind: 'cut', solidDepth: 90 })], { options: { space3d: { v: 1, thickness: 30 } } })
  const { token } = await w.mint()
  const get = async (path) => { const answer = await fetch(w.origin + '/api/v1/slates/' + path, { headers: { authorization: `Bearer ${token}` } }); return { status: answer.status, body: await answer.json() } }
  const none = await get('lid/solids/export?format=step')
  assert.equal(none.status, 422)
  assert.equal(none.body.error.code, 'solid_refused')
  assert.ok(none.body.error.details.issues.some((issue) => issue.code === 'scale_needed'))
  const refused = await get('lid/solids/export?format=step&mmPerUnit=0.1')
  assert.equal(refused.status, 422)
  assert.match(refused.body.error.message, /“Pocket”/)
  const { issues, content } = refused.body.error.details
  assert.equal(issues[0].code, 'depth_too_deep')
  assert.deepEqual(issues[0].noteIds.includes('deep'), true)
  assert.doesNotMatch(JSON.stringify(issues), /Pocket|Lid/)
  assert.equal(content.messages.length, issues.length)
  // its fix, sent as it is by the agent that was refused
  const fixed = await fetch(`${w.origin}/api/v1/slates/lid/operations`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'idempotency-key': 'fix-1' }, body: JSON.stringify({ expectedRevision: 0, plan: { message: 'Put right', operations: issues[0].fix.operations } }) })
  assert.equal(fixed.status, 202, await fixed.text())
  const made = await get('lid/solids/export?format=step&mmPerUnit=0.1')
  assert.equal(made.status, 200, JSON.stringify(made.body))
  assert.deepEqual(made.body.size, { x: 30, y: 20, z: 3, unit: 'mm' })
  assert.match(made.body.fileName, /^lid_lid-draft\.step$/)
  assert.equal((await get('lid/solids?for=cut&mmPerUnit=0.25')).body.size.x, 75)
  assert.equal((await get('lid/solids/picture?view=top&width=400')).body.width, 400)
  assert.equal((await get('lid/solids?mmPerUnit=wide')).status, 400)
  assert.equal((await get('theirs-not/solids')).status, 404)
})

test('only who may read the slate; a token without slates:read, none', async (t) => {
  const w = await solidWorld(t)
  w.put('secret', [solidNote('a')], { options: { isPrivate: true } })
  const stranger = await w.principalFor(undefined, 'other')
  for (const id of NAMES) {
    const input = { shareId: 'secret', ...(id === 'solids.export' && { format: 'glb' }) }
    await assert.rejects(w.registry.run(stranger, id, input), (error) => [403, 404].includes(error.status), id)
    await assert.rejects(w.registry.run({ kind: 'person', userId: 'other', scopes: ['slates:read'] }, id, input), { status: 404 }, id)
    await assert.rejects(w.registry.run(await w.principalFor(['slates:write']), id, input), { status: 403 }, id)
  }
})

test('checks have an hour\'s count of their own, and files share the exports\'', async (t) => {
  const w = await solidWorld(t)
  w.put('a', [solidNote('a')])
  const asked = []
  w.deps.exportQuota = { take: async (key, [{ count }]) => { asked.push([key, count]); return asked.length > 3 ? { allowed: false, retryAfter: 60 } : { allowed: true } } }
  await w.registry.run(w.owner, 'solids.check', { shareId: 'a' })
  await w.registry.run(w.owner, 'solids.picture', { shareId: 'a', width: 320 })
  await w.registry.run(w.owner, 'solids.export', { shareId: 'a', format: 'glb' })
  assert.deepEqual(asked, [['solids:owner', 240], ['export:owner', 60], ['export:owner', 60]])
  await assert.rejects(w.registry.run(w.owner, 'solids.check', { shareId: 'a' }), (error) => error.status === 429 && error.retryAfter === 60)
})

// ---- a server short of memory -----------------------------------------------------------------------

const BY_HAND = 'open the slate and press 3D: there it is checked, and its files are made, in your browser.'
const SHORT = `This server is short of memory for 3D work right now. Try again in a minute, or ${BY_HAND}`
const SMALL = `This server has 1 GB of memory. 3D work here needs 2 GB. Without it, ${BY_HAND}`
const GB = 1024 ** 3

test('an agent\'s script on a server short of memory hears why, with the real limits, and long before its own time is over', async (t) => {
  // every wait there is ends while a script still runs, here and on the command line
  for (const wallMs of [EXEC_LIMITS.wallMs, localLimits().wallMs]) assert.ok(SOLID_WORK.waitMs <= wallMs - 5000 && SOLID_WORK.timeoutMs + SOLID_WORK.settleMs <= wallMs - 5000)
  const w = await solidWorld(t)
  w.put('s', [solidNote('a', { width: 200, height: 100 })], { options: { space3d: { v: 1, mmPerUnit: 0.1, thickness: 20 } } })
  const code = `const heard = []
    for (const [name, input] of [['check', {}], ['export', { format: 'step' }]])
      try { await slatebox.solids[name]({ shareId: 's', ...input }) } catch (error) { heard.push([error.status, error.code, error.message, error.retryAfter ?? null]) }
    return heard`
  // a server too small for it says so for good (501, nothing about later); one that is large enough and full now, to try again (503)
  // [whose server, its memory, what is in use, what is free] → [status, code, the words, retryAfter], the most each may take
  for (const [what, server, heard, most] of [
    ['1 GB of your own', { own: true, memory: () => GB, used: () => 0.7 }, [501, 'solids_off', SMALL, null], 5000],
    ['1 GB of your own, its share just low enough', { own: true, memory: () => GB, used: () => 0.55, spare: () => 460 * 1024 ** 2 }, [501, 'solids_off', SMALL, null], 5000],
    ['1.5 GB of your own', { own: true, memory: () => 1.5 * GB, used: () => 0.7 }, [501, 'solids_off', SMALL.replace('1 GB', '1.5 GB'), null], 5000],
    ['a larger one of your own', { own: true, memory: () => 2 * GB, used: () => 0.9 }, [503, 'busy', SHORT, 60], 12_500],
    ['Slatebox Cloud', { own: false, memory: () => 1.5 * GB, used: () => 0.9 }, [503, 'busy', SHORT, 60], 12_500],
  ]) {
    w.deps.solids = createSolidRunner({ ...WORKER, ...server })
    const began = Date.now(), run = await w.exec.service.run({ principal: await w.principalFor(), intent: 'a file', code })
    assert.equal(run.status, 'completed', `${what}: ${JSON.stringify(run.error)}`)
    assert.deepEqual(run.result, [heard, heard], what)
    assert.ok(Date.now() - began < 2 * most, `${what}: ${Date.now() - began} ms`)
  }
})

test('the app\'s own runner knows whose server it is, and its thread takes over none of the server\'s start flags', async (t) => {
  const at = mkdtempSync(join(tmpdir(), 'solid-server-'))
  t.after(() => rmSync(at, { recursive: true, force: true }))
  for (const [name, said] of Object.entries({ 'memory.max': `${GB}\n`, 'memory.current': '0\n', 'memory.stat': '' })) writeFileSync(join(at, name), said)
  // a start flag that any thread which takes it over fails on
  const flag = `data:text/javascript,import { isMainThread } from 'node:worker_threads'; if (!isMainThread) throw new Error('took over a start flag')`
  const code = `
    import { writeFileSync } from 'node:fs'
    const { meteor } = await import('./scripts/meteor-stubs.mjs')
    const { MEMORY } = await import('./web/app/server/common/memory-room.mjs')
    MEMORY.at = process.env.AT
    meteor.Meteor.settings.public = JSON.parse(process.env.PUBLIC)
    const { solidRunner } = await import('./web/app/server/solids/runner.js')
    const ask = () => solidRunner.run({ op: 'check', slate: { options: {}, nodes: [] } }).then(() => 'answered', (error) => error.message)
    const free = await ask()
    writeFileSync(process.env.AT + '/memory.current', String(${GB} * 0.7))
    const short = await ask()
    writeFileSync(process.env.AT + '/memory.current', '0')
    console.log(JSON.stringify([free, short]))
    process.exit(0)`
  for (const [settings, words] of [[{ env: 'selfhost' }, SMALL], [{ env: 'selfhost', edition: 'cloud' }, SHORT]]) {
    const { stdout } = await promisify(execFile)(process.execPath, ['--no-warnings', '--import', './scripts/one-engine.mjs', '--import', flag, '--input-type=module', '-e', code],
      { cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, NODE_OPTIONS: '', NODE_TEST_CONTEXT: '', AT: at, PUBLIC: JSON.stringify(settings) } })
    assert.deepEqual(JSON.parse(stdout.trim().split('\n').at(-1)), ['answered', words], JSON.stringify(settings))
  }
})

// ---- the thread's limits --------------------------------------------------------------------------

/** A stand-in for the worker file: this code answers. */
function standIn(t, code) {
  const dir = mkdtempSync(join(tmpdir(), 'solid-worker-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'worker.cjs')
  writeFileSync(file, `const { parentPort } = require('node:worker_threads'); parentPort.once('message', (asked) => { ${code} })`)
  return file
}
const long = 'M0 0' + ' L1 1'.repeat(3000)
const heavy = { options: {}, nodes: [solidNote('gear', { text: 'Gear wheel', vectorPath: long + ' L2 2'.repeat(9) }), solidNote('logo', { text: '', svgContent: long }), solidNote('small', { text: 'Small' })] }
const plain = { options: {}, nodes: [solidNote('a', { text: 'A' }), solidNote('b')] }
const refusal = (promise) => promise.then(() => assert.fail('was answered'), (error) => { assert.ok(error instanceof SolidRefused, String(error)); return error.issues[0] })

test('a slate that never ends is stopped, the notes that cost most are named, and the server goes on answering meanwhile', async (t) => {
  const run = createSolidRunner({ ...WORKER, file: standIn(t, 'for (;;) {}'), limits: { timeoutMs: 700 } }).run
  const delay = monitorEventLoopDelay({ resolution: 5 })
  delay.enable()
  const issue = await refusal(run({ op: 'write', slate: heavy, options: { format: 'step' } }))
  delay.disable()
  assert.ok(delay.max / 1e6 < 250, `the loop waited ${delay.max / 1e6} ms`)
  assert.deepEqual([issue.code, issue.level, issue.noteIds], ['too_complex', 'stop', ['gear', 'logo']])
  assert.equal(issue.message, '“Gear wheel” and the note logo take too long to work out in 3D. Simplify their outlines or artwork, set solid.kind to flat on them, or pass ids to leave them out.')
  const all = await refusal(run({ op: 'check', slate: plain }))
  assert.equal(all.message, 'The 2 notes together take too long to work out in 3D. Pass ids to work on some of them at a time.')
})

test('data nested thousands deep is refused in words, and names the note that has it', async () => {
  let deep = []
  for (let i = 0; i < 20_000; i += 1) deep = [deep]
  const issue = await refusal(createSolidRunner(WORKER).run({ op: 'check', slate: { options: {}, nodes: [plain.nodes[0], solidNote('deep', { text: 'Deep', odd: deep })] } }))
  assert.deepEqual([issue.code, issue.level, issue.noteIds], ['too_complex', 'stop', ['deep']])
  assert.match(issue.message, /^“Deep” holds data nested too deep/)
})

test('a slate that eats memory is stopped the same way, on the thread\'s heap and off it', async (t) => {
  for (const [name, code] of [['heap', 'const all = []; for (;;) all.push({ a: Math.random(), b: [all.length] })'], ['arrays', 'const all = []; for (;;) { const a = new Uint8Array(1 << 22); a.fill(1); all.push(a) }']]) {
    const began = Date.now()
    const issue = await refusal(createSolidRunner({ ...WORKER, file: standIn(t, code), limits: { heapMb: 64, outsideMb: 64, timeoutMs: 15_000 } }).run({ op: 'write', slate: heavy, options: {} }))
    assert.equal(issue.code, 'too_complex', name)
    assert.ok(Date.now() - began < 12_000, `${name}: by its memory, not its time`)
  }
})

test('a file past the limit is refused with its size, the note that fills it, and what is smaller', async () => {
  const { run } = createSolidRunner({ ...WORKER, limits: { fileBytes: 1500 } })
  const slate = { options: { space3d: { v: 1, mmPerUnit: 0.1 } }, nodes: [solidNote('a', { vectorPath: 'ellipse', text: 'Knob' })] }
  const issue = await refusal(run({ op: 'write', slate, options: { format: 'stl', name: 'x' } }))
  assert.equal(issue.code, 'too_large')
  assert.match(issue.message, /over the 0 MB limit\. It holds 1 notes?: pass ids .* 3MF is much smaller/)
})

test('an engine that breaks is a refusal that names the part it broke on', async (t) => {
  const quiet = console.error
  console.error = () => {}
  t.after(() => { console.error = quiet })
  const { run } = createSolidRunner({ ...WORKER, file: standIn(t, `parentPort.postMessage({ failed: 'Not a closed mesh', noteIds: ['a', 'b'] })`) })
  const issue = await refusal(run({ op: 'write', slate: plain, options: {} }))
  assert.deepEqual([issue.code, issue.noteIds], ['too_complex', ['a', 'b']])
  assert.match(issue.message, /^“A” \(with the note b\) could not be made into a solid\. Simplify/)
})

test('where a server may do two at once: one of each person\'s; a few wait, and past them it says to try again', async (t) => {
  const { run } = createSolidRunner({ ...WORKER, file: standIn(t, 'setTimeout(() => parentPort.postMessage({ answer: { at: Date.now() } }), 150)'), limits: { atOnce: 2, waiting: 4, waitingEach: 2 } })
  const ask = (key) => run({ key, op: 'check', slate: plain })
  const began = Date.now()
  const mine = [ask('ann'), ask('ann'), ask('ann')]
  await assert.rejects(ask('ann'), (error) => error instanceof SolidBusy && error.retryAfter > 0)
  const bens = await ask('ben')
  assert.ok(bens.at - began < 1000)
  const answers = await Promise.all(mine)
  assert.ok(answers[1].at - answers[0].at >= 140 && answers[2].at - answers[1].at >= 140, 'one after the other')
})

// A stand-in that never ends on a slate named bad, and answers any other after a moment.
const FAIR = `if (asked.slate.options.bad) for (;;) {}
  setTimeout(() => parentPort.postMessage({ answer: { at: Date.now() } }), 20)`
const bad = (n) => ({ options: { bad: n }, nodes: [solidNote('z')] })

test('where a server may do two at once, two people whose slates never end keep nobody waiting longer than one of their questions runs', async (t) => {
  const timeoutMs = 2000, { run } = createSolidRunner({ ...WORKER, file: standIn(t, FAIR), limits: { timeoutMs, atOnce: 2, waitingEach: 3 } })
  const hostile = []
  for (const key of ['m1', 'm2']) for (let i = 0; i < 3; i++) hostile.push(run({ key, op: 'check', slate: bad(`${key}${i}`) }).then(() => 'answered', (error) => error.name))
  await new Promise((resolve) => setTimeout(resolve, 100))
  // twice: as the first two are running, and again with the rest of theirs still waiting
  for (let round = 0; round < 2; round++) {
    const waited = await Promise.all(['a', 'b', 'c', 'd'].map(async (key) => { const began = Date.now(); await run({ key, op: 'check', slate: plain }); return Date.now() - began }))
    assert.ok(Math.max(...waited) < timeoutMs + 1200, `round ${round}: ${waited.join(', ')} ms`)
    // and once they are known to take all of their time, one thread is never theirs
    if (round) assert.ok(Math.max(...waited) < timeoutMs * 0.75, `round ${round}: ${waited.join(', ')} ms`)
  }
  assert.deepEqual([...new Set(await Promise.all(hostile))], ['SolidRefused'])
})

test('one at a time on a server, and one of each person\'s in line', async (t) => {
  const { run, limits } = createSolidRunner({ ...WORKER, used: () => 0.5, file: standIn(t, 'const began = Date.now(); setTimeout(() => parentPort.postMessage({ answer: { began, at: Date.now() } }), 150)') })
  assert.deepEqual([limits.atOnce, limits.waitingEach], [1, 1])
  // started with as much in use as may be, one thread's most still fits a server of 1,536 MiB
  assert.ok(1536 * limits.memoryMost + limits.heapMb + limits.youngMb + limits.outsideMb <= 1536)
  const ask = (key) => run({ key, op: 'check', slate: plain })
  const all = [ask('ann'), ask('ann'), ask('ben')]
  await assert.rejects(ask('ann'), (error) => error instanceof SolidBusy && error.retryAfter > 0 && /^Your last 3D question is still waiting/.test(error.message))
  const done = await Promise.all(all)
  const spans = done.toSorted((a, b) => a.began - b.began)
  for (let i = 1; i < spans.length; i++) assert.ok(spans[i].began >= spans[i - 1].at, 'never two at the same moment')
  assert.ok(done[2].at < done[1].at, 'ben, who had nothing yet, before ann\'s second')
})

test('nothing starts while the server is short of memory: it waits, and past its time it is told so, and what to do', async (t) => {
  let share = 0.57
  const options = { ...WORKER, used: () => share, file: standIn(t, 'parentPort.postMessage({ answer: Date.now() })'), limits: { settleMs: 100, shortMs: 700, checkMs: 30 } }
  const { run } = createSolidRunner(options)
  const ask = (key) => run({ key, op: 'check', slate: plain })
  setTimeout(() => { share = 0.56 }, 250)
  const began = Date.now()
  assert.ok(await ask('ann') - began >= 240, 'as soon as there is room, not before')
  share = 0.9
  const late = Date.now()
  await assert.rejects(ask('ann'), (error) => error instanceof SolidBusy && error.retryAfter === 60 && error.message === SHORT)
  assert.ok(Date.now() - late >= 690 && Date.now() - late < 1500)
  // somebody's own server of 1 GB is told what helps; their larger one, and a small one of Slatebox Cloud, only to wait
  await Promise.all([[true, GB, SMALL], [true, 1.9 * GB, SHORT], [false, 1.5 * GB, SHORT]].map(([own, bytes, words]) =>
    assert.rejects(createSolidRunner({ ...options, own, memory: () => bytes }).run({ key: 'ann', op: 'check', slate: plain }), { name: words === SMALL ? 'SolidTooSmall' : 'SolidBusy', message: words })))
  // the small one at once, and a wait of a moment is enough where what was let go of comes back in it
  const mine = createSolidRunner({ ...options, own: true, memory: () => GB, limits: { ...options.limits, settleMs: 200, shortMs: 60_000 } })
  const asked = Date.now()
  await assert.rejects(mine.run({ key: 'ann', op: 'check', slate: plain }), (error) => error instanceof SolidTooSmall && error.message === SMALL && !('retryAfter' in error))
  assert.ok(Date.now() - asked < 600, 'at once')
  setTimeout(() => { share = 0.5 }, 60)
  assert.ok(await mine.run({ key: 'ann', op: 'check', slate: plain }))
  // low enough a share is not enough where less is free than one thread may take
  share = 0.5
  let free = 671 * 1024 ** 2
  const tight = createSolidRunner({ ...options, spare: () => free })
  await assert.rejects(tight.run({ key: 'ann', op: 'check', slate: plain }), { message: SHORT })
  free = 672 * 1024 ** 2
  assert.ok(await tight.run({ key: 'ann', op: 'check', slate: plain }))
  share = 0.2
  assert.ok(await ask('ann') > late, 'its place in the line is free again')
})

test('how much of a server\'s memory is in use, as its container says it', (t) => {
  const at = mkdtempSync(join(tmpdir(), 'solid-memory-'))
  t.after(() => rmSync(at, { recursive: true, force: true }))
  assert.equal(usedShare(join(at, 'nowhere')), 0)
  for (const [name, said] of Object.entries({ 'memory.max': '1000\n', 'memory.current': '700\n', 'memory.stat': 'anon 500\ninactive_file 100\nactive_file 0\n' })) writeFileSync(join(at, name), said)
  assert.ok(Math.abs(usedShare(at) - 0.6) < 1e-9)
  const where = { at, machine: join(at, 'meminfo') }
  writeFileSync(where.machine, 'MemTotal:           1000 kB\nMemFree:              10 kB\nMemAvailable:        300 kB\n')
  assert.deepEqual([serverSpare(where), serverMemory(where)], [400, 1000], 'its own limit decides')
  writeFileSync(join(at, 'memory.max'), 'max\n')
  assert.equal(usedShare(at), 0)
  // without one, the machine's memory does
  assert.deepEqual([serverSpare(where), serverMemory(where)], [300 * 1024, 1000 * 1024])
  const nowhere = { at, machine: join(at, 'nowhere') }
  assert.deepEqual([serverSpare(nowhere), serverMemory(nowhere)], [Infinity, Infinity])
})

test('a full room is not closed to someone with nothing waiting: whoever has most waiting gives a place up', async (t) => {
  const { run } = createSolidRunner({ ...WORKER, file: standIn(t, FAIR), limits: { timeoutMs: 900, atOnce: 1, waiting: 4, waitingEach: 3 } })
  const told = []
  const ask = (key, slate) => run({ key, op: 'check', slate }).then(() => told.push(`${key} answered`), (error) => told.push(`${key} ${error.name}`))
  const all = [ask('m1', bad(0)), ask('m1', bad(1)), ask('m1', bad(2)), ask('m1', bad(3)), ask('m2', bad(4))]
  all.push(ask('ann', plain), ask('ben', plain))
  await Promise.all(all)
  assert.deepEqual(told.filter((one) => /ann|ben/.test(one)), ['ann answered', 'ben answered'])
  assert.equal(told.filter((one) => one === 'm1 SolidBusy').length, 2)
})

test('a slate that ran out of time is refused at once for as long as it is the same, whoever asks', async (t) => {
  const { run } = createSolidRunner({ ...WORKER, file: standIn(t, 'if (asked.op !== "write" || asked.options.format === "step") for (;;) {}\nparentPort.postMessage({ answer: { op: asked.op } })'), limits: { timeoutMs: 500 } })
  // (a timer may ring a millisecond early by the wall clock: Node counts whole milliseconds)
  const FULL = 500 - 1
  const timed = async (asked) => { const began = Date.now(), issue = await refusal(run(asked)); return [Date.now() - began, issue] }
  const [first, why] = await timed({ key: 'ann', op: 'check', slate: heavy })
  const [again, same] = await timed({ key: 'ben', op: 'check', slate: structuredClone(heavy) })
  assert.ok(first >= FULL && again < 100, `${first}, then ${again} ms`)
  assert.deepEqual(same, why)
  // after a check nothing more is tried on it, at any scale; a changed slate, or some of its notes, is asked afresh
  assert.ok((await timed({ key: 'ann', op: 'write', slate: heavy, options: { format: 'stl', space: { mmPerUnit: 3 } } }))[0] < 100)
  assert.ok((await timed({ key: 'ann', op: 'check', slate: heavy, options: { ids: ['small'] } }))[0] >= FULL)
  assert.ok((await timed({ key: 'ann', op: 'check', slate: { ...heavy, options: { name: 'edited' } } }))[0] >= FULL)
  // one kind of file that takes too long does not keep the others from being made, until a second one does
  assert.ok((await timed({ op: 'write', slate: plain, options: { format: 'step' } }))[0] >= FULL)
  assert.ok((await timed({ op: 'write', slate: plain, options: { format: 'step' } }))[0] < 100)
  assert.deepEqual(await run({ op: 'write', slate: plain, options: { format: 'stl' } }), { op: 'write' })
  assert.ok((await timed({ op: 'check', slate: plain }))[0] >= FULL)
  assert.ok((await timed({ op: 'write', slate: plain, options: { format: 'stl' } }))[0] < 100)
})

test('a thread is always given back: one that will not start, dies, answers nonsense or is asked what cannot be sent', async (t) => {
  const quiet = console.error
  console.error = () => {}
  t.after(() => { console.error = quiet })
  const limits = { timeoutMs: 700, atOnce: 1 }
  const file = standIn(t, `const what = asked.slate.options.what
    if (what === 'exit') process.exit(3)
    if (what === 'throw') throw new Error('broke')
    if (what === 'hang') for (;;) {}
    parentPort.postMessage(what === 'nonsense' ? { issues: 5 } : what === 'failed' ? { failed: 'x', noteIds: 7 } : { answer: 'fine' })`)
  const { run } = createSolidRunner({ ...WORKER, file, limits })
  for (const what of ['exit', 'throw', 'nonsense', 'failed', 'hang']) {
    // its words are not words: naming the note must not break either
    await assert.rejects(run({ op: 'check', slate: { options: { what }, nodes: [solidNote('a', { text: { toString: 5 }, vectorPath: 'M'.repeat(3000) })] } }), undefined, what)
    assert.equal(await run({ op: 'check', slate: plain }), 'fine', `after ${what}`)
  }
  await assert.rejects(run({ op: 'check', slate: plain, options: { for: () => {} } }))
  assert.equal(await run({ op: 'check', slate: plain }), 'fine')
  const gone = createSolidRunner({ ...WORKER, file: 'not a path', limits })
  for (let i = 0; i < 3; i++) await assert.rejects(gone.run({ op: 'check', slate: plain }), (error) => !(error instanceof SolidBusy))
})

test('the notes that cost most, and how a note is named in a sentence', () => {
  assert.deepEqual(heaviestNotes(heavy).map((node) => node.options.id), ['gear', 'logo'])
  assert.deepEqual(heaviestNotes(heavy, ['logo', 'small']).map((node) => node.options.id), ['logo'])
  assert.deepEqual(heaviestNotes(plain), [])
  assert.equal(noteNamed(solidNote('n1', { text: '  two\nlines \u202e' })), '“two lines”')
  assert.equal(noteNamed(solidNote('n1', { text: 'x'.repeat(60) })), `“${'x'.repeat(39)}…”`)
  assert.equal(noteNamed(solidNote('n1')), 'the note n1')
  assert.match(EXAMPLE, /Flat parts, no bends or toolpaths\. Words are not in files yet\./)
})

test('one everyday word finds what makes, checks, draws or presents a slate in 3D, only where 3D is on', async () => {
  const [{ createAppRegistry }, { buildClientManifest, describeClient }] = await Promise.all([import('../web/app/server/actions/index.mjs'), import('../web/app/server/actions/client-render.mjs')])
  const [on, off] = [true, false].map((solids) => buildClientManifest(createAppRegistry({ solids })))
  const ids = new Map(on.methods.map((method) => [method.name, method.id]))
  const found = (manifest, q) => describeClient(manifest, { q }).methods.map(({ name }) => ids.get(name))
  const words = {
    'solids.check': ['three-dimensional', 'fabrication', 'manufacturing', 'printer', 'CAD', 'CNC'], 'solids.export': ['fabrication', 'manufacturing', 'printer', 'laser', '3MF', 'USDZ'],
    'solids.picture': ['isometric'], 'presentations.setLift': ['three-dimensional', 'cinematic', 'lift'],
  }
  for (const [id, asks] of Object.entries(words)) for (const q of asks) {
    assert.ok(found(on, q).includes(id), `${q} finds ${id}`)
    assert.equal(found(off, q).includes(id), false)
  }
})

test('an ask of several words that says 3D finds the 3D methods first; with 3D off no ask finds one', async () => {
  const { describeClient: packaged } = await import('../packages/slatebox-mcp/src/describe.js')
  const [on, off] = [true, false].map((solids) => buildClientManifest(createAppRegistry({ deps: {}, solids })))
  const id = new Map(on.methods.map((method) => [method.name, method.id]))
  const asked = (manifest, q, by = describeClient) => by(manifest, { q }).methods.map(({ name }) => id.get(name) ?? name)
  const in3d = (name) => name.startsWith('solids.') || name === 'presentations.setLift'
  const says = { 'present in 3D': 'presentations.setLift', 'Can I present this in 3D?': 'presentations.setLift', 'lift the boxes off the slide': 'presentations.setLift', 'CAD file': 'solids.export', 'make a 3D model of the slate': 'solids.export', 'export an STL for a 3D printer': 'solids.export' }
  for (const [q, method] of Object.entries(says)) {
    assert.equal(asked(on, q)[0], method, q)
    assert.deepEqual(asked(on, q, packaged), asked(on, q), `${q}: the package answers alike`)
    assert.equal(asked(off, q).some(in3d), false, `${q}, 3D off`)
  }
  for (const q of ['move a note', 'share the slate with my team', 'a slide deck', 'download as a PDF']) assert.deepEqual(asked(on, q), asked(off, q), `${q}: 3D changes nothing in it`)
})

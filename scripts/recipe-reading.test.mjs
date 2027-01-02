// The recipes that read a repository's files, run in a process of their own (enterprise/server/recipes/reading): the
// same answers, rows, events, log lines and counts as a run here, the app's own refusals handed on as they were, and a
// reading that does not finish ends its run in words. The recipes' own suites run through it too: test:recipe-reading.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-reading.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { AsyncLocalStorage } from 'node:async_hooks'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import architecture from '../enterprise/recipes/github-architecture/index.mjs'
import infrastructure from '../enterprise/recipes/github-infrastructure/index.mjs'
import pullRequests from '../enterprise/recipes/github-pr-impact/index.mjs'
import mermaidSync from '../enterprise/recipes/github-mermaid-sync/index.mjs'
import { mergeDiagram, placeDiagram, readDiagramFile } from '../enterprise/recipes/github-mermaid-sync/file.mjs'
import { BudgetExceeded } from '../enterprise/server/recipes/budgets.mjs'
import { isRetryable } from '../enterprise/server/recipes/queue.mjs'
import { createRepoReader } from '../enterprise/server/recipes/reading/host.mjs'
import program from '../enterprise/server/recipes/reading/generated/program.mjs'
import { createTarReader, readTarball, writeTarball } from '../enterprise/server/recipes/vendors/github/tar.mjs'
import { READING } from '../web/app/server/apart/readings.mjs'
import { createTurns } from '../web/app/server/apart/turns.mjs'
import { validate } from '../web/app/server/actions/schema.mjs'
import { canonicalGraph } from '../web/app/imports/api/common/mermaid/index.mjs'
import { FILES, PUSH_NEW_EDGE, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createTestContext, memoryLedger, testBudget } from './fakes/github-recipe-context.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { recipes } from './repo-reading-program.mjs'

const turnsOf = () => ({ living: createTurns({ most: 4, perPerson: 2 }), working: createTurns({ most: 2, perPerson: 1 }) })
const readerOf = (options = {}) => createRepoReader({ program: async () => program, turns: turnsOf(), spare: () => 9999, ...options })
// a reader whose process runs this instead: what it says of the file it is at, then what it does
const doing = (body, limits = {}, more = {}) => readerOf({ ...more, limits: { ...READING, ...limits }, program: async () => `
  const pipe = require('node:fs').createReadStream(null, { fd: 3, autoClose: false })
  const send = (m) => { const b = Buffer.from(JSON.stringify(m)); const h = Buffer.alloc(5); h.writeUInt32BE(b.length); h[4] = 1; require('node:fs').writeSync(3, Buffer.concat([h, b])) }
  pipe.once('data', () => { ${body} }); pipe.on('end', () => process.exit(0))` })
const plain = (value) => JSON.parse(JSON.stringify(value))
const here = { run: (recipe, ctx) => recipe.run(ctx) }

test('reading/generated/program.mjs is made from the source as it is now (node scripts/repo-reading-program.mjs --write)', () => {
  assert.equal(recipes.recorded(), recipes.stamp())
  assert.deepEqual([...program.matchAll(/\brequire\("([^"]+)"\)/g)].map((m) => m[1]).sort(), ['node:fs', 'node:zlib'], 'no engine, no network, no other programs (node:fs is for its pipe: it may open no file)')
  assert.deepEqual([...program.matchAll(/createReadStream\)?\(([^,]*),/g)].map((m) => m[1]), ['null'], 'and opens none by a name')
  assert.doesNotMatch(program, /new Function\(|\beval\(/)
})

/** Three runs in a row (first, unchanged, after a push), or one for a pull request: everything each leaves behind. */
async function runs(recipe, by, { config = {}, steps }) {
  const github = createFakeGithub()
  github.addRepo(REPO, { files: FILES })
  const ledger = memoryLedger()
  const out = []
  let cursor = {}
  for (const { trigger = { kind: 'manual' }, before = async () => {} } of steps) {
    await before(github)
    const ai = (request) => (request.purpose === 'pr_summary' ? { bullets: ['The ledger is read by the API.'] } : null)
    const t = createTestContext({ github, config: { repos: [REPO], ...config }, ledger, cursor, trigger, ai, instance: { id: 'i1' } })
    const answer = await by.run(recipe, t.ctx, { person: 'ana' })
    cursor = t.state.cursor
    out.push({ answer, cursor, log: t.log, events: t.events, used: t.budget.used, asked: t.aiCalls, rows: [...ledger.rows].map(([key, row]) => [key, { ...row, at: 0 }]), calls: github.calls.length })
  }
  assert.ok(out.every(({ answer }) => answer.desired.slates.length), 'each run draws something')
  return plain(out)
}
const pushed = [{}, {}, { trigger: { kind: 'vendor', event: 'github.push', repo: REPO }, before: async (github) => github.commit(REPO, { changes: PUSH_NEW_EDGE }) }]
const pulled = [{
  trigger: { kind: 'manual', input: { repo: REPO, number: 1 } },
  async before(github) {
    github.repos.get(REPO).branches.set('feature', github.repos.get(REPO).branches.get('main'))
    github.commit(REPO, { branch: 'feature', changes: PUSH_NEW_EDGE })
    github.openPull(REPO, { number: 1, title: 'Read the ledger', body: 'As asked.', head: 'feature' })
  },
}]
for (const [name, recipe, options] of [
  ['architecture', architecture, { steps: pushed }],
  ['architecture with no agent', architecture, { steps: pushed, config: { labels: false, readDocs: true } }],
  ['architecture on a pull request', architecture, { steps: pulled, config: { prComments: true, pullRequests: { minFiles: 1 } } }],
  ['infrastructure', infrastructure, { steps: pushed }],
  ['pull request impact', pullRequests, { steps: pulled, config: { minFiles: 1 } }],
])
  test(`${name}: the same answer, rows, events, log lines and counts as a run here`, async () => {
    assert.deepEqual(await runs(recipe, readerOf(), options), await runs(recipe, here, options))
  })

test('infrastructure with clouds: the projects, subscriptions and regions picked reach each cloud from the reader too, and what runs there is drawn', async () => {
  const live = [
    { provider: 'gcp', projects: ['shop-prod', 'shop-dev'], regions: ['us-central1'] },
    { provider: 'azure', subscriptions: ['0b1f6471-1bf0-4dda-aec3-cb9272f09590'] },
    { provider: 'aws', regions: ['us-east-1'] },
  ]
  const run = async (by) => {
    const github = createFakeGithub()
    github.addRepo(REPO, { files: FILES })
    const ledger = memoryLedger(), asked = []
    const t = createTestContext({ github, config: { repos: [REPO], live }, ledger, cursor: {}, trigger: { kind: 'manual' }, ai: () => null, instance: { id: 'i1' } })
    // as the clouds answer: nothing where nothing was picked
    t.ctx.vendor.clouds = { list: async (request) => {
      asked.push(plain(request))
      if (request.provider !== 'aws' && !(request.projects || request.subscriptions)?.length) return { provider: request.provider, ok: false, error: 'nothing_picked' }
      return { provider: request.provider, ok: true, kinds: ['bucket'], resources: [{ kind: 'bucket', id: `${request.provider}-store`, name: `${request.provider}-store` }] }
    } }
    await by.run(infrastructure, t.ctx, { person: 'ana' })
    return { asked, kept: live.map(({ provider }) => plain(ledger.rows.get(`live:${provider}`)?.data ?? null)), unanswered: t.log.filter((line) => JSON.stringify(line).includes('cloud_unanswered')).length }
  }
  const apart = await run(readerOf())
  assert.deepEqual(apart.asked, [{ ...live[0] }, { ...live[1], regions: [] }, live[2]])
  assert.equal(apart.unanswered, 0)
  assert.deepEqual(apart.kept.map((row) => [row?.ok, row?.resources?.length]), [[true, 1], [true, 1], [true, 1]])
  const inHere = await run(here)
  const still = (one) => ({ ...one, kept: one.kept.map((row) => ({ ...row, at: 0 })) })
  assert.deepEqual(still(apart), still(inHere))
})

test('a file synced with a slate reads the same, and the run is told of one that does not finish', async () => {
  const diagram = '%% slatebox:abc rev:3 hash:0123456789abcdef\nflowchart LR\n  a["A"] --> b["B"]\n'
  const markdown = `# Ours\n\n\`\`\`mermaid\n${diagram}\`\`\`\n\nAfter.\n`
  const seen = []
  const recipe = { manifest: mermaidSync.manifest, async run(ctx) {
    for (const text of [diagram, markdown, 'not one', '']) seen.push([await ctx.reading.diagram(text, 'a.md'), readDiagramFile(text)])
    const file = { mermaid: 'flowchart LR\n  c["C"]\n', path: 'a.md', name: 'A', current: markdown, check: true }
    seen.push([await ctx.reading.place(file, 'a.md'), placeDiagram(file)])
    return 'done'
  } }
  const { ctx } = createTestContext({ github: createFakeGithub() })
  assert.equal(await readerOf().run(recipe, ctx, { person: 'ana' }), 'done')
  assert.equal(seen.length, 5)
  for (const [apart, own] of seen) assert.deepEqual(apart, own)
  assert.match(seen[4][0].content, /^# Ours[\s\S]*c\["C"\][\s\S]*After\.\n$/)
  await assert.rejects(doing('for(;;){}', { stretchMs: 400 }).run(recipe, ctx, { person: 'ana' }), { status: 422, message: 'a.md takes too long to read. Make it shorter, or stop syncing it, then run this again.' })
})

test('a file\'s edits are merged and laid out as they are here, with the app\'s own engine for where notes are and their fonts', async () => {
  const note = (id, options) => ({ options: { id, text: id, width: 120, height: 80, ...options } })
  const slate = { shareId: 's', options: { name: 'S' }, nodes: [
    note('box', { x: 0, y: 0, xPos: 900, yPos: 900, width: 700, height: 400, backgroundColor: '#ffffff' }),
    note('a', { xPos: 40, yPos: 60 }), { options: null }, note('lost', { text: 'No place' }),
    { ...note('b', { x: '300', y: 60, backgroundColor: '#ffeeaa', fontFamily: 'Arial, sans-serif' }), relationships: { associations: [{ parentId: 'b', childId: 'a' }] } },
  ] }
  const ours = canonicalGraph(slate)
  const theirs = readDiagramFile('flowchart LR\n  subgraph box["Box"]\n    a["A now"]\n    b["b"]\n    c["C, new"]\n  end\n  d(("D")) --> a\n  d --> e["E"]\n  a -->|says| b\n').graph
  const job = { base: ours, ours, theirs, slate, direction: 'LR' }
  const recipe = { manifest: mermaidSync.manifest, run: (ctx) => ctx.reading.merge(job, 'a.mmd') }
  const { ctx } = createTestContext({ github: createFakeGithub() })
  const here = mergeDiagram(job)
  assert.ok(here.added >= 3 && here.changed && here.removed)
  assert.match(JSON.stringify(here.plans), /"fontFamily":"Arial"/)
  assert.deepEqual(await readerOf().run(recipe, ctx, { person: 'ana' }), plain(here))
})

test('everyone else is answered while a large drawing is synced, and one no slate can hold is said in words', async () => {
  const file = 'docs/a.mmd'
  const slate = { shareId: 'svc', options: { name: 'M' }, nodes: [{ options: { id: 'api', text: 'Api', x: 0, y: 0, width: 120, height: 80 } }] }
  const github = createFakeGithub()
  github.addRepo(REPO, { files: { 'README.md': '# a' } })
  const ledger = memoryLedger()
  let cursor = {}
  let longest = 0
  async function run(trigger) {
    const t = createTestContext({ github, ledger, cursor, trigger, config: { repo: REPO, maps: [{ shareId: 'svc', file }] }, slates: { read: async () => ({ slate: structuredClone(slate), revision: 1, slateId: 's1', metaNoteIds: [] }) } })
    let last = performance.now()
    const probe = setInterval(() => { longest = Math.max(longest, performance.now() - last); last = performance.now() }, 5)
    try {
      return await readerOf({ limits: { ...READING, stretchMs: 100000 } }).run(mermaidSync, t.ctx, { person: 'ana' })
    } finally {
      longest = Math.max(longest, performance.now() - last)
      clearInterval(probe)
      cursor = t.state.cursor
    }
  }
  const pushes = async (text) => run({ kind: 'vendor', event: 'github.push', repo: REPO, after: github.commit(REPO, { changes: { [file]: text } }), paths: [file] })
  const drawing = (notes, lines) => `flowchart LR\n  api["Api"]\n${Array.from({ length: notes }, (_, i) => `  n${i}[a]`).join('\n')}\n${Array.from({ length: lines }, (_, i) => `  n${i % notes}-->n${(i * 7 + Math.floor(i / notes) + 1) % notes}`).join('\n')}\n`
  await pushes((await run({ kind: 'manual' })).writes[0].body.files[0].content)
  longest = 0
  const kept = cursor
  await assert.rejects(pushes(drawing(400, 1400)), { status: 422, forPeople: true, message: `${file} could not be drawn on its slate. Make it shorter, or stop syncing it, then run this again.` })
  cursor = kept
  const unlike = 'flowchart LR\n  api["Api"]\n  __proto__["Next"]\n  api --> __proto__\n'
  await assert.rejects(pushes(unlike), { status: 422, forPeople: true, message: `${file} could not be drawn on its slate. One of its edits does not fit what the slate holds. Check its last edits, or stop syncing it, then run this again.` })
  cursor = kept
  const { desired } = await pushes(drawing(300, 900))
  assert.ok(desired.slates[0].plans.length > 20)
  assert.ok(longest < 500, `${longest} ms`)
})

test('a file about the whole repository is named when it is slow to read, and left out when the settings say so', async () => {
  const files = { 'src/a.ts': 'export const a = 1', 'pyproject.toml': `[project]\nname = "a"\n${'# notes\n'.repeat(1000)}` }
  // a reader that never gets past the file once it has named it
  const slow = `const { writeSync } = require('node:fs')
    require('node:fs').writeSync = (fd, part, ...rest) => { const wrote = writeSync(fd, part, ...rest); if (String(part).includes('"at":"pyproject.toml"')) for (;;) {} ; return wrote }\n`
  const run = (exclude, limits) => {
    const github = createFakeGithub()
    github.addRepo(REPO, { files })
    return readerOf({ limits: { ...READING, ...limits }, program: async () => slow + program }).run(architecture, createTestContext({ github, config: { repos: [REPO], labels: false, exclude } }).ctx, { person: 'ana' })
  }
  await assert.rejects(run([], { stretchMs: 1500 }), { status: 422, message: 'pyproject.toml takes too long to read. Add it to the paths to leave out, then run this again.' })
  assert.ok((await run(['pyproject.toml'])).desired.slates.length)
})

test('a reader says everything in order while the app is busy, and ends at once when it has answered or an error is caught by nobody', async () => {
  const files = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`src/m${i}.ts`, `import './m${i + 1}'\n// ${'x'.repeat(40000)}\n`]))
  const run = async (busy, more = '') => {
    const github = createFakeGithub()
    github.addRepo(REPO, { files })
    const t = createTestContext({ github, config: { repos: [REPO], labels: false } })
    const said = []
    const busily = (group) => Object.fromEntries(Object.entries(group).map(([name, fn]) => [name, (...args) => {
      said.push([name, plain(args)])
      // (the app's own thread does something else, and takes nothing from the pipe)
      if (busy && said.length < 5) for (const until = Date.now() + 200; Date.now() < until;) { /* busy */ }
      return fn(...args)
    }]))
    const ctx = { ...t.ctx, log: busily({ log: t.ctx.log }).log, ledger: busily(t.ctx.ledger) }
    return { answer: plain(await readerOf({ program: async () => program + more }).run(architecture, ctx, { person: 'ana' })), said }
  }
  const quiet = await run(false)
  assert.ok(quiet.said.length > 4)
  assert.deepEqual(await run(true), quiet)
  const from = Date.now()
  await assert.rejects(run(false, "\n;setTimeout(() => { throw new Error('nobody') }, 0)"), { code: 'reading_failed', status: 503 })
  await assert.rejects(run(false, "\n;Promise.reject(new Error('nobody'))"), { code: 'reading_failed', status: 503 })
  assert.ok(Date.now() - from < 5000, 'not when its time ran out')
  // an error after the answer is not a second one
  const after = "\n;{ const write = process.stdout.write.bind(process.stdout); process.stdout.write = (...said) => { queueMicrotask(() => { throw new Error('late') }); return write(...said) } }"
  assert.deepEqual(await run(false, after), quiet)
})

test('an archive taken in pieces holds what it holds whole', async () => {
  const files = { 'a.js': 'x'.repeat(700), 'big.js': 'y'.repeat(1100000), 'empty.js': '', 'even.js': 'z'.repeat(512), [`${'deep/'.repeat(24)}f.js`]: 'q', 'left.md': 'no' }
  const tar = writeTarball(Object.entries(files))
  const want = (path) => !path.endsWith('.md')
  const whole = await readTarball(gzipSync(tar), { want })
  assert.deepEqual([whole.files.size, whole.skipped, whole.entries], [4, [{ path: 'big.js', size: 1100000 }], 6])
  for (const size of [1, 511, 513, 65536]) {
    const reader = createTarReader({ want })
    for (let i = 0; i < tar.length; i += size) reader.push(tar.subarray(i, i + size))
    assert.deepEqual(reader.end(), whole)
    const each = new Map()
    const taking = createTarReader({ want, each: (path, text) => each.set(path, text) })
    for (let i = 0; i < tar.length; i += size) taking.push(tar.subarray(i, i + size))
    assert.equal(taking.end().files.size, 0)
    assert.deepEqual(each, whole.files)
  }
})

test('what the app refuses is what the run ends with, the very same error', async () => {
  const github = createFakeGithub()
  github.addRepo(REPO, { files: FILES })
  const { ctx } = createTestContext({ github, config: { repos: [REPO], labels: false } })
  const spent = new BudgetExceeded('vendorCalls')
  await assert.rejects(readerOf().run(architecture, { ...ctx, vendor: { github: { ...ctx.vendor.github, head: async () => { throw spent } } } }, { person: 'ana' }), (error) => error === spent)
  const full = new Error('A recipe keeps at most 64 KB between runs.')
  await assert.rejects(readerOf().run(architecture, { ...ctx, setCursor() { throw full } }, { person: 'ana' }), (error) => error === full)
  const lost = createTestContext({ github: createFakeGithub(), config: { repos: ['acme/gone'] } })
  await assert.rejects(readerOf().run(architecture, lost.ctx, { person: 'ana' }), { name: 'RepoUnreadable', code: 'repo_unreadable', forPeople: true, action: 'github-access' })
  assert.deepEqual(lost.log.map((l) => l.code), ['repo_unreadable'])
})

test('what a reader asks for is done as its run, and only what a recipe may ask', async () => {
  const whose = new AsyncLocalStorage()
  const { ctx } = createTestContext({ github: createFakeGithub() })
  const asked = []
  const own = { ...ctx, ledger: { ...ctx.ledger, get: async (key) => { asked.push([key, whose.getStore()]); return null } } }
  const reader = doing(`send({ c: 1, m: 'ledger.get', a: ['facts'] }); send({ c: 2, m: 'github.createPull', a: [] })
    let text = ''; pipe.on('data', (b) => { text += b; if (/"r":1/.test(text) && /"r":2/.test(text)) process.stdout.write(JSON.stringify({ ok: true, value: { answer: { said: /does not call github.createPull/.test(text) } } }), () => process.exit(0)) })`)
  assert.deepEqual(await whose.run('ana', () => reader.run(architecture, own, { person: 'ana' })), { said: true })
  assert.deepEqual(asked, [['facts', 'ana']])
  const sent = JSON.stringify((await import('../enterprise/server/recipes/vendors/github/index.mjs')).READ_CALLS)
  assert.doesNotMatch(sent, /create|update|request/)
})

test('while its agent answers, someone else\'s reading has the turn', async () => {
  const turns = { living: createTurns({ most: 4, perPerson: 2 }), working: createTurns({ most: 1, perPerson: 1 }) }
  const { ctx } = createTestContext({ github: createFakeGithub() })
  let free = null
  const own = { ...ctx, ai: { json: async () => { await new Promise((r) => { setTimeout(r, 20) }); free = turns.working.state().taken; return null } } }
  const reader = doing(`send({ c: 1, m: 'ai.json', a: [{}] }); pipe.once('data', () => process.stdout.write('{"ok":true,"value":{"answer":null}}', () => process.exit(0)))`, {}, { turns })
  await reader.run(architecture, own, { person: 'ana' })
  assert.equal(free, 0)
  assert.deepEqual([turns.living.state().taken, turns.working.state().taken], [0, 0])
})

/** A project with the recipe on, and one run of it, with this reader. */
async function oneRun(reader) {
  const github = createFakeGithub()
  github.addRepo(REPO, { files: FILES })
  const w = createRecipeWorld({ recipes: [architecture], vendors: { github: () => createTestContext({ github }).ctx.vendor.github }, reader })
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: [REPO], labels: false } })
  await w.service.activate(ana, recipe.instanceId)
  const [outcome] = await w.drain()
  return { w, ana, outcome, instanceId: recipe.instanceId, slates: Object.keys((await w.store.instances.findOne({ _id: recipe.instanceId })).slateMap || {}) }
}

test('a run whose reading does not finish fails in words, changes nothing and is not run again by itself', async () => {
  const done = await oneRun(readerOf())
  assert.equal(done.outcome.state, 'done')
  assert.ok(done.slates.length > 3)
  const slow = await oneRun(doing(`send({ at: 'src/ledger.go' }); setTimeout(() => { for (;;) {} }, 1)`, { stretchMs: 300 }))
  assert.equal(slow.outcome.state, 'failed')
  assert.equal(slow.outcome.run.state, 'failed', 'not queued again')
  assert.equal(slow.outcome.run.note.text, 'src/ledger.go takes too long to read. Add it to the paths to leave out, then run this again.')
  assert.deepEqual(slow.slates, [])
  assert.equal((await slow.w.drain()).length, 0)
  const later = await oneRun(doing('setInterval(() => {}, 1000)', { roomMs: 0 }, { spare: () => 0 }))
  assert.equal(later.outcome.run.state, 'queued', 'a server with no memory for it now: a little later')
})

test('a reading too slow or too large is not one to try again; a server too busy for it is', () => {
  assert.equal(isRetryable(Object.assign(new Error(''), { name: 'ReadingError', status: 422, code: 'reading_too_slow' })), false)
  assert.equal(isRetryable(Object.assign(new Error(''), { name: 'ReadingError', status: 503, code: 'reading_busy' })), true)
})

test('the paths of a sync permission are a list of a sensible length, and one given before still holds', async () => {
  for (const { kind, scopeSchema } of mermaidSync.manifest.writes) {
    const scope = (paths) => ({ repos: ['acme/api'], paths, ...(kind === 'github.commit' ? { branch: 'docs' } : { branchPrefix: 'slatebox/' }) })
    const many = Array.from({ length: 41 }, (_, i) => `docs/${'a'.repeat(280)}-${i}.excalidraw`)
    assert.equal(validate(scopeSchema, scope(['docs/architecture/**', ...many.slice(1)])), null, 'the most slates one sync keeps, each outside its folder')
    assert.ok(validate(scopeSchema, scope(Array.from({ length: 101 }, (_, i) => `docs/${i}.mmd`))))
    assert.ok(validate(scopeSchema, scope(['a'.repeat(321)])))
  }
  const { scopeCovers } = await import('../enterprise/server/recipes/permissions.mjs')
  const saved = { paths: Array.from({ length: 300 }, (_, i) => `docs/${i}.mmd`) }
  assert.equal(scopeCovers(saved, { paths: ['docs/299.mmd'] }), true)
})

test('the server runs its recipes with a reader', () => {
  const wired = readFileSync(new URL('../enterprise/server/recipes/meteor.js', import.meta.url), 'utf8')
  assert.match(wired, /const reader = createRepoReader\(/)
  assert.match(wired, /createRunner\(\{\n\s+reader,/)
})

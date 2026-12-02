// Calm pushes (Living architecture redesign S8, owner 2026-12-01): a push that only edits code changes
// no note, makes no What changed card and opens no pull request; a push that changes the architecture
// changes exactly that. Changes are read from the spec (spec-diff.mjs specDiff), not from folders.
//   1. 50 file-only pushes replayed on a frozen copy of this repository's facts (synthetic deltas on
//      the real facts: new files in existing folders, imports between files of one folder, tooling
//      scripts, a file edited back): every spec diff is empty, every view is the same, reconcile plans 0
//      operations, SPEC.md is the same text, no card.
//   2. Through the recipe on the sample monorepo: a file-only push (0 cards, 0 events, the same
//      slates), the zoom SDK (one outside-system box, one line, one card), a new compose service (one
//      container, one card).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-calm.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { buildModel } from '../web/app/imports/api/common/architecture/model.mjs'
import { architectSpec } from '../enterprise/recipes/github-architecture/architect.mjs'
import { ownsFile } from '../web/app/imports/api/common/architecture/spec.mjs'
import { specDiff } from '../web/app/imports/api/common/architecture/spec-diff.mjs'
import { renderSpecMd } from '../web/app/imports/api/common/architecture/spec-md.mjs'
import { specViews } from '../enterprise/recipes/github-architecture/views.mjs'
import { specFolders } from '../enterprise/recipes/github-architecture/folders.mjs'
import { changeRows } from '../enterprise/recipes/github-architecture/render.mjs'
import { matchNewItems, reconcileBoard, reconcileSlate } from '../enterprise/server/recipes/reconcile.mjs'
import { applyWorkshopEdits } from 'slateboxjs/workshops/model'
import { catalogSamples as samples } from 'slateboxjs/workshops/samples'
import { componentAddition } from '../web/app/imports/api/common/component-add.mjs'
import recipe from '../enterprise/recipes/github-architecture/index.mjs'
import { FILES, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createTestContext, memoryLedger } from './fakes/github-recipe-context.mjs'

const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
const dirOf = (p) => p.split('/').slice(0, -1).join('/')
const base = (p) => p.split('/').pop()
const filesOf = (model) => [...new Set(model.modules.flatMap((m) => m.files))].sort()

// as the recipe makes it without the agent (labels off, or no allowance left): architect.mjs keeps the
// parts it drew last when the files still fit them
async function specAt(facts, sha, stored = null) {
  const model = buildModel({ repo: snap.repo, sha, facts, context: snap.context })
  const made = await architectSpec({ ai: null }, { model, context: snap.context, config: { labels: false }, stored })
  return { model, spec: made.spec, state: made.state }
}

// The file-only pushes: each a small edit a person makes every day, none of which changes the architecture.
function filePushes(facts, spec, count) {
  const parts = spec.elements.filter((e) => e.kind === 'component')
  const code = Object.keys(facts).filter((p) => facts[p].lang === 'js' && parts.some((c) => ownsFile(c, p))).sort()
  // folders with at least two code files, spread across the repository
  const byDir = new Map()
  for (const p of code) (byDir.get(dirOf(p)) || byDir.set(dirOf(p), []).get(dirOf(p))).push(p)
  const dirs = [...byDir].filter(([, list]) => list.length >= 2).map(([d]) => d)
  const pushes = []
  for (let k = 0; k < count; k++) {
    const dir = dirs[(k * 37) % dirs.length]
    const [a, b] = byDir.get(dir)
    const kind = k % 4
    if (kind === 0) pushes.push({ what: `new file in ${dir}`, apply: (f) => ({ ...f, [`${dir}/calm-${k}.js`]: { lang: 'js', imports: [`./${base(a)}`] } }) })
    else if (kind === 1) pushes.push({ what: `${base(a)} imports ${base(b)}`, apply: (f) => ({ ...f, [a]: { ...f[a], imports: [...new Set([...(f[a].imports || []), `./${base(b)}`])].sort() } }) })
    else if (kind === 2) pushes.push({ what: 'a tooling script', apply: (f) => ({ ...f, [`scripts/calm-${k}.mjs`]: { lang: 'js', imports: [] } }) })
    else {
      // the import two pushes ago taken out again (a file edited back)
      const back = dirs[((k - 2) * 37) % dirs.length]
      const [x] = byDir.get(back)
      pushes.push({ what: `${base(x)} as it was`, apply: (f) => ({ ...f, [x]: facts[x] }) })
    }
  }
  return pushes
}

// Links as the runner sends them (runner.mjs linkOf): a URL, or a slate's address.
const linkOf = (link) => (!link ? link : typeof link === 'string' ? link : link.url ?? (link.slate ? `https://app.test/canvas/${encodeURIComponent(`${link.slate.role}-${link.slate.key}`)}` : null))
const resolved = (v) => ({ ...v, graph: { ...v.graph, nodes: v.graph.nodes.map((n) => ({ ...n, ...(n.link !== undefined && { link: linkOf(n.link) }) })) }, notes: (v.notes || []).map((n) => ({ ...n, ...(n.link !== undefined && { link: linkOf(n.link) }) })) })
const viewsOf = (spec, model, flowState, stateOut) => specViews(spec, { ref: 'main', flowState, stateOut, folders: specFolders(spec), collections: model.evidence.meteor.collections })

test('50 file-only pushes on this repository: empty spec diffs, the same views, 0 operations, the same SPEC.md, no card', async () => {
  let facts = snap.facts
  const first = await specAt(facts, 'sha-0')
  first.spec.drawnSha = first.spec.sha
  let flowState = {}
  const state0 = {}
  const views0 = viewsOf(first.spec, first.model, flowState, state0)
  flowState = state0
  const md0 = renderSpecMd(first.spec)
  // the views drawn once, through reconcile and the engine's applier
  const slates = new Map()
  for (const v of views0) {
    let slate = { nodes: [] }
    const owned = new Map()
    for (let round = 0; round < 10; round++) {
      const out = reconcileSlate({ desired: resolved(v), current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: `${v.role}/${v.key}`, now: new Date('2026-12-01T12:00:00Z') })
      if (!out.plans.length) break
      slate = out.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
      for (const r of out.ownedUpdates) owned.set(r.noteId, r)
    }
    slates.set(`${v.role}/${v.key}`, { slate, owned })
  }
  let prev = first
  const pushes = filePushes(facts, first.spec, 50)
  assert.equal(pushes.length, 50)
  for (const [k, push] of pushes.entries()) {
    facts = push.apply(facts)
    const now = await specAt(facts, `sha-${k + 1}`, prev.state)
    const delta = specDiff(prev.spec, now.spec, { files: { before: filesOf(prev.model), after: filesOf(now.model) } })
    assert.ok(delta.empty, `push ${k + 1} (${push.what}) changed the architecture: ${JSON.stringify({ added: delta.added, removed: delta.removed, renamed: delta.renamed, moved: delta.moved, changed: delta.changed }).slice(0, 600)}`)
    // as the recipe does: the architecture last changed at the first commit
    now.spec.drawnSha = prev.spec.drawnSha
    assert.deepEqual(changeRows(snap.repo, `sha-${k + 1}`, delta, { at: 1, before: prev.spec, after: now.spec }), [], `push ${k + 1}: no card`)
    const stateOut = {}
    const views = viewsOf(now.spec, now.model, flowState, stateOut)
    flowState = stateOut
    for (const [i, v] of views.entries()) {
      const was = views0[i]
      const short = (n) => JSON.stringify({ ...n, icon: undefined, shape: undefined })
      for (const [j, n] of v.graph.nodes.entries()) if (short(n) !== short(was.graph.nodes[j] || {})) assert.fail(`push ${k + 1} (${push.what}): ${v.name} box ${short(was.graph.nodes[j] || {})} → ${short(n)}`)
      assert.deepEqual(v.graph.edges, was.graph.edges, `push ${k + 1} (${push.what}): ${v.name} lines`)
      assert.deepEqual(v, was, `push ${k + 1} (${push.what}): ${v.name} the same`)
    }
    assert.equal(renderSpecMd(now.spec), md0, `push ${k + 1}: SPEC.md is the same (no pull request)`)
    prev = now
  }
  // and the slates, after all 50: reconcile plans nothing
  for (const v of viewsOf(prev.spec, prev.model, flowState, {})) {
    const { slate, owned } = slates.get(`${v.role}/${v.key}`)
    const out = reconcileSlate({ desired: resolved(v), current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: `${v.role}/${v.key}`, now: new Date('2026-12-02T12:00:00Z') })
    assert.equal(out.plans.reduce((n, p) => n + p.operations.length, 0), 0, `${v.name}: 0 operations`)
  }
})

// ─── Through the recipe, on the sample monorepo ────────────────────────────────────────────────

const NOW = Date.parse('2026-12-01T12:00:00Z')
const CONFIG = { repos: [REPO], labels: false }
const slate = (out, role) => out.desired.slates.find((s) => s.role === role)
const keysOf = (out, role) => slate(out, role).graph.nodes.map((n) => n.key).sort()
const linesOf = (out, role) => slate(out, role).graph.edges.map((e) => `${e.from}->${e.to}`).sort()

async function pushed(changes, { message = 'A push', ledger = memoryLedger() } = {}) {
  const github = createFakeGithub()
  const root = github.addRepo(REPO, { files: FILES })
  const first = createTestContext({ github, config: CONFIG, ledger, now: () => NOW })
  const before = await recipe.run(first.ctx)
  const sha = github.commit(REPO, { changes, message })
  const { ctx, events } = createTestContext({ github, config: CONFIG, ledger, cursor: first.state.cursor, trigger: { kind: 'vendor', event: 'github.push', repo: REPO, before: root, after: sha }, now: () => NOW + 60000 })
  const after = await recipe.run(ctx)
  return { before, after, events, sha, cards: slate(after, 'changes').boards[0].cards, spec: ledger.rows.get(`spec:${REPO}`).data }
}

test('a file-only push: the same slates (legend too), no card, no event (so no pull request)', async () => {
  const { before, after, events, cards, spec, sha } = await pushed({
    'packages/api/src/util.ts': 'export const twice = (n) => n * 2\n',
    'packages/ledger/src/entries.ts': `${FILES['packages/ledger/src/entries.ts']}\n// a comment\n`,
  })
  for (const s of after.desired.slates.filter((x) => x.role.startsWith('arch-'))) {
    const was = before.desired.slates.find((x) => x.role === s.role && x.key === s.key)
    assert.deepEqual(s, was, `${s.role}: the same, words and legend`)
  }
  assert.deepEqual(cards, [])
  assert.deepEqual(events, [])
  assert.equal(spec.sha, sha, 'the spec is of the new commit')
  assert.notEqual(spec.drawnSha, sha, 'drawn as of the commit its architecture last changed at')
})

test('the zoom SDK: one outside-system box, one line, one card', async () => {
  const index = 'packages/api/src/index.ts'
  const { before, after, events, cards } = await pushed({ [index]: FILES[index].replace("import express from 'express'\n", "import express from 'express'\nimport ZoomVideo from '@zoom/videosdk'\n") })
  // System context draws each outside system: Zoom is one new box and one new line there
  const added = (role) => keysOf(after, role).filter((k) => !keysOf(before, role).includes(k))
  const newLines = (role) => linesOf(after, role).filter((l) => !linesOf(before, role).includes(l))
  assert.deepEqual(added('arch-context'), ['ext:zoom'], 'arch-context: one outside-system box')
  assert.equal(newLines('arch-context').length, 1, 'arch-context: one line')
  // Containers folds outside systems into ONE "Outside services" box (owner 2026-12-01): this repository's
  // first outside system makes that box and its one line, and its legend names Zoom
  assert.deepEqual(added('arch-containers'), [`outside:${REPO}`], 'arch-containers: the one Outside services box')
  assert.equal(newLines('arch-containers').length, 1, 'arch-containers: one line')
  const l2 = slate(after, 'arch-containers')
  assert.match(l2.notes.find((n) => /^Outside services: /.test(n.text)).text, /\bZoom\b/)
  assert.deepEqual(cards.map((c) => c.label), ['Now uses Zoom'])
  assert.deepEqual(events.map((e) => e.event).sort(), ['architecture.new_flow', 'architecture.updated'])
  assert.equal(events.find((e) => e.event === 'architecture.updated').data.outsideAdded, 1)
})

test('a new compose service: one container, one card', async () => {
  const compose = FILES['docker-compose.yml'].replace('  postgres:\n', '  mailer:\n    image: acme/mailer:1\n  postgres:\n')
  const { before, after, cards, events } = await pushed({ 'docker-compose.yml': compose })
  const added = keysOf(after, 'arch-containers').filter((k) => !keysOf(before, 'arch-containers').includes(k))
  assert.deepEqual(added, [`ctr:${REPO}:mailer`])
  assert.deepEqual(cards.map((c) => c.label), ['New container: Mailer [mailer]'])
  assert.equal(events.find((e) => e.event === 'architecture.updated').data.containersAdded, 1)
})

test('one stray import between two containers is no card; the third makes the line and its card', () => {
  const ctr = (name) => ({ key: `ctr:r:${name}`, kind: 'container', name, parent: 'sys:r', owns: [`${name}/**`] })
  const spec = (weight) => ({ version: 1, repo: 'r', elements: [{ key: 'sys:r', kind: 'system', name: 'R' }, ctr('a'), ctr('b')], flows: weight ? [{ from: 'ctr:r:a', to: 'ctr:r:b', intent: 'uses', protocol: 'import', evidence: [{ kind: 'import', ref: 'a/x.js -> b/y.js' }], weight }] : [], views: { context: ['sys:r'], containers: ['ctr:r:a', 'ctr:r:b'], components: {} } })
  assert.ok(specDiff(spec(0), spec(1)).empty)
  assert.ok(specDiff(spec(1), spec(2)).empty)
  const third = specDiff(spec(2), spec(3))
  assert.equal(third.added.flows.length, 1)
  assert.deepEqual(changeRows('r', 'abc1234', third, { at: 1, before: spec(2), after: spec(3) }).map((r) => r.data.label), ['New link: a → b (uses)'])
  // a cycle is a cycle at any weight
  const cyc = spec(1)
  cyc.flows.push({ from: 'ctr:r:b', to: 'ctr:r:a', intent: 'uses', protocol: 'import', evidence: [{ kind: 'import', ref: 'b/y.js -> a/x.js' }], weight: 1 })
  assert.deepEqual(specDiff(spec(1), cyc).newCycles.length, 1)
})

// ─── The What changed board: every card fits (a team-board card holds 80 characters) ───────────

// The changes board onto a fresh team board through reconcile and the engine's own reducer: a refused
// edit (edit_refused, 3 of which pause the recipe) throws here.
function drawn(board) {
  const fresh = componentAddition({ nodes: [], revision: 0 }, { component: 'team-board', topic: board.title }, samples).workshop
  const view = (w) => ({ lanes: w.lanes.map((l) => ({ id: l.id, label: l.label })), cards: w.cards.map((c) => ({ id: c.id, label: c.label, laneId: c.laneId })), rules: (w.behaviour?.rules || []).map((r) => ({ id: r.id, kind: r.kind })) })
  const out = reconcileBoard({ desired: board, current: view(fresh), instanceId: 'i1', slateId: 's1' })
  const made = applyWorkshopEdits(fresh, out.edits.map(({ key: _key, ...e }) => e), {})
  if (made.refused) throw new Error(made.refused.reason)
  assert.equal(matchNewItems(out.edits, view(fresh), view(made.workshop)).filter((m) => m.kind === 'card').length, board.cards.length, 'every new card is matched back to its key')
  return made.workshop
}

const LONG_TITLE = 'Move the billing webhooks onto the shared job queue and retire the old poller for good (follow-up)'

test('a merged pull request with a long title: its "Merged #…" card is cut to 80 characters and the board takes it', async () => {
  const compose = FILES['docker-compose.yml'].replace('  postgres:\n', '  mailer:\n    image: acme/mailer:1\n  postgres:\n')
  const { after, cards } = await pushed({ 'docker-compose.yml': compose }, { message: `Merge pull request #412 from acme/billing-queue\n\n${LONG_TITLE}` })
  const merged = cards.find((c) => c.label.startsWith('Merged #412 '))
  assert.ok(merged, 'the merged pull request has its card')
  assert.ok(merged.label.length <= 80, `${merged.label.length} characters`)
  assert.ok(merged.label.endsWith('…'))
  assert.ok(LONG_TITLE.startsWith(merged.label.slice('Merged #412 '.length, -1).trim()), 'cut from the end, at a word')
  const board = drawn(slate(after, 'changes').boards[0])
  assert.ok(board.cards.some((c) => c.label === merged.label))
})

test('history saved before the cap (a 150-character label with < >) no longer breaks a run: the board takes every card', async () => {
  const ledger = memoryLedger()
  const stored = `Merged #377 ${'Teach the importer to read Map<K, V> -> arrays across every service in the monorepo '.repeat(2)}`.trim()
  assert.ok(stored.length > 150)
  await ledger.upsert([{ key: `chg:${REPO}:pr:377`, kind: 'change', data: { label: stored, at: NOW - 3600000, repo: REPO, link: `https://github.com/${REPO}/pull/377` }, sourceRef: `https://github.com/${REPO}/pull/377` }])
  const github = createFakeGithub()
  github.addRepo(REPO, { files: FILES })
  const out = await recipe.run(createTestContext({ github, config: CONFIG, ledger, now: () => NOW }).ctx)
  const changes = slate(out, 'changes').boards[0]
  const card = changes.cards.find((c) => c.key === `chg:${REPO}:pr:377`)
  assert.ok(card.label.length <= 80 && card.label.endsWith('…'), card.label)
  assert.doesNotMatch(card.label, /[<>]/)
  const board = drawn(changes)
  assert.ok(board.cards.some((c) => c.label === card.label))
})

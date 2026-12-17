// "How it ships", balanced (owner 2026-12-17 on PROD /canvas/4a3f28d306, Living architecture: infrastructure): the
// "Synced from …" card lay over the first workflow's title, the triggers' ovals crammed long lists of tag filters into
// tall shapes, and the trigger ovals came in four sizes.
//   - a trigger's words are one short line ("On version tags, by hand, on workflow call") and wrap to a few lines;
//   - every box of one role is one size on this view;
//   - the legend card never sits on a group, also when the diagram has grown under where it was.
// Run: node --import ./scripts/enterprise-resolve.mjs --import ./scripts/one-engine.mjs --test scripts/infra-deploys-balance.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { deploysSlate, triggerSummary } from '../enterprise/recipes/github-infrastructure/views.mjs'
import { noteId, reconcileSlate } from '../enterprise/server/recipes/reconcile.mjs'
import { wrapLines } from '../web/app/imports/api/common/architecture/geometry.mjs'
import { OUTLINE_TEXT_BOXES } from '../web/app/imports/api/common/architecture/roles.mjs'

// The repository the owner opened: four publish workflows and a release on any of four version tags, by hand or called.
const job = (id, name, extra = {}) => ({ id, name, needs: [], images: [], targets: [], publishes: [], builds: false, env: null, ...extra })
const MODEL = {
  repo: 'Slatebox/slatebox', sha: '235caef5e0000000000000000000000000000000', branch: 'main', dockerfiles: ['enterprise/infra-agent/Dockerfile', 'self-host/Dockerfile'],
  deploys: [
    { key: 'wf:mcp', name: 'Publish to the MCP Registry', file: '.github/workflows/mcp.yml', triggers: [{ kind: 'workflow_run' }, { kind: 'workflow_dispatch' }], jobs: [job('publish', 'publish', { publishes: ['mcp-registry'] })] },
    { key: 'wf:n8n', name: 'Publish n8n-nodes-slatebox', file: '.github/workflows/n8n.yml', triggers: [{ kind: 'push', tags: ['n8n-nodes-slatebox@[0-9]+.[0-9]+.[0-9]+*'] }], jobs: [job('publish', 'Publish to npm', { publishes: ['npm'] })] },
    { key: 'wf:smcp', name: 'Publish slatebox-mcp', file: '.github/workflows/smcp.yml', triggers: [{ kind: 'push', tags: ['slatebox-mcp@[0-9]+.[0-9]+.[0-9]+*'] }, { kind: 'workflow_dispatch' }], jobs: [job('publish', 'publish', { publishes: ['npm'] })] },
    { key: 'wf:release', name: 'Release', file: '.github/workflows/release.yml',
      triggers: [{ kind: 'push', tags: ['v[0-9]+.[0-9]+.[0-9]+*', 'slatebox@[0-9]+.[0-9]+.[0-9]+*', 'slatebox-mcp@[0-9]+.[0-9]+.[0-9]+*', 'n8n-nodes-slatebox@[0-9]+.[0-9]+.[0-9]+*'] }, { kind: 'workflow_dispatch' }, { kind: 'workflow_call' }],
      jobs: [job('release', 'GitHub Release', { publishes: ['github-release'] })] },
  ],
}

const asRun = (items) => items.map((n) => ({ ...n, link: n.link?.url || (n.link?.slate ? `https://app.test/canvas/${n.link.slate.role}` : undefined) }))
const desiredOf = (v) => ({ ...v, graph: { ...v.graph, nodes: asRun(v.graph.nodes) }, notes: asRun(v.notes) })
function converge(desired, slate, owned) {
  let out
  for (let k = 0; k < 20; k++) {
    out = reconcileSlate({ desired, current: slate, owned, prefix: 'gi', instanceId: 'i1', slateId: 's1', now: new Date('2026-12-17T12:00:00Z') })
    for (const r of out.ownedUpdates) owned.set(r.noteId, r)
    for (const id of out.ownedRemovals) owned.delete(id)
    if (!out.plans.length) break
    slate = out.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
  }
  return { slate, owned, out }
}
const box = (o) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height })
const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const groupsOf = (slate, owned) => slate.nodes.filter((n) => String(owned.get(n.options.id)?.key || '').startsWith('frame:')).map((n) => box(n.options))

test('a trigger\'s words: one short line, the tag filters folded', () => {
  const release = MODEL.deploys.find((w) => w.name === 'Release')
  assert.equal(triggerSummary(release.triggers), 'On version tags, by hand, on workflow call')
  assert.equal(triggerSummary([{ kind: 'push', tags: ['v*'] }]), 'On push of a v… tag')
  assert.equal(triggerSummary([{ kind: 'push', branches: ['main'] }, { kind: 'workflow_dispatch' }]), 'On push to main, by hand')
  assert.equal(triggerSummary([{ kind: 'push', branches: ['a', 'b', 'c'] }]), 'On push to 3 branches')
  assert.equal(triggerSummary([{ kind: 'push', tags: ['v*', 'x-*'] }]), 'On tags')
  assert.equal(triggerSummary([{ kind: 'push' }]), 'On every push')
  assert.equal(triggerSummary([]), 'When it is called')
  assert.equal(triggerSummary([{ kind: 'workflow_dispatch' }, { kind: 'workflow_dispatch' }]), 'By hand', 'said once')
})

test('every trigger oval, and every box of a role, is one size; an oval\'s words wrap to 4 lines at most', () => {
  const v = desiredOf(deploysSlate(MODEL))
  const { slate, owned } = converge(v, { nodes: [] }, new Map())
  const keyOf = (n) => owned.get(n.options.id)?.key || ''
  const triggers = slate.nodes.filter((n) => /^node:wf:.*#on$/.test(keyOf(n)))
  assert.equal(triggers.length, 4)
  const sizes = new Set(triggers.map((n) => `${Math.round(n.options.width)}x${Math.round(n.options.height)}`))
  assert.equal(sizes.size, 1, `one size for the triggers: ${[...sizes]}`)
  const jobs = slate.nodes.filter((n) => /^node:wf:.*#(?!on$)[^#]+$/.test(keyOf(n)))
  assert.equal(new Set(jobs.map((n) => `${Math.round(n.options.width)}x${Math.round(n.options.height)}`)).size, 1, 'one size for the jobs')
  const share = OUTLINE_TEXT_BOXES.oval?.w ?? 0.7
  for (const n of triggers) {
    const { lines } = wrapLines(n.options.text, n.options.width * share, n.options.fontSize || 15)
    assert.ok(lines <= 4, `${n.options.text.split('\n')[0]}: ${lines} lines`)
    assert.ok(n.options.height <= 1.25 * n.options.width, `${n.options.text.split('\n')[0]}: not a tall oval (${n.options.width}x${n.options.height})`)
  }
})

test('the legend card never sits on a group, also when the diagram grew under where it was', () => {
  const v = desiredOf(deploysSlate(MODEL))
  const fresh = converge(v, { nodes: [] }, new Map())
  const cardId = noteId('gi', 'card:box')
  const cardOf = (slate) => box(slate.nodes.find((n) => n.options.id === cardId).options)
  for (const g of groupsOf(fresh.slate, fresh.owned)) assert.ok(!meets(cardOf(fresh.slate), g), 'drawn clear of every group')
  // the diagram grew under it: the card (the recipe's own, where the recipe last put it) now lies over the first group
  const first = groupsOf(fresh.slate, fresh.owned).sort((a, b) => a.x - b.x)[0]
  const at = { x: first.x - 40, y: first.y - 60 }
  const slate = { ...fresh.slate, nodes: fresh.slate.nodes.map((n) => (n.options.id === cardId ? { ...n, options: { ...n.options, xPos: at.x, yPos: at.y } } : n)) }
  const owned = new Map(fresh.owned)
  owned.set(cardId, { ...owned.get(cardId), at })
  assert.ok(meets(cardOf(slate), first), 'the setup: the card on the group')
  const after = converge(v, slate, owned)
  for (const g of groupsOf(after.slate, after.owned)) assert.ok(!meets(cardOf(after.slate), g), 'moved clear of every group')
  // a card a person moved stays where they put it, even on a group
  const theirs = new Map(fresh.owned)
  const personSlate = { ...slate }
  const kept = converge(v, personSlate, theirs)
  assert.deepEqual(cardOf(kept.slate), cardOf(slate), 'a person\'s place is theirs')
})

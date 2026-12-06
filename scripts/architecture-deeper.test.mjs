// Deeper levels (owner 2026-12-02: "drilling into the other parts of the system should show finer grained
// concepts too ... each node should be smartly defined"): the larger parts get a Modules view on their own
// (modules.mjs deeperParts), each box a code concept named in plain words, never a path or a file's name,
// with what it holds (data, methods, routes, outside services) and a role shape and icon; at most 12 boxes
// a view and 12 parts a container. The agent may name the concepts (architect.mjs nameConcepts), checked
// like every other name, and asked again only when a part's concepts change. The architect's requests ask
// as 'architecture', a part of its own in AI control that follows Recipes until an administrator binds it.
// Over a frozen copy of this repository's facts (scripts/fixtures/architecture/slatebox-main.facts.json).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-deeper.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildModel } from '../web/app/imports/api/common/architecture/model.mjs'
import { rulesSpec } from '../web/app/imports/api/common/architecture/rules.mjs'
import { fileLike, ownsFile, SPEC_LIMITS } from '../web/app/imports/api/common/architecture/spec.mjs'
import { checkConcepts, CONCEPT_LIMITS, nameConcepts } from '../enterprise/recipes/github-architecture/architect.mjs'
import { conceptsHash, deeperParts, MODULE_LIMITS, moduleGroupsOf, partConcepts, stemOf } from '../enterprise/recipes/github-architecture/modules.mjs'
import { specViews, VIEW_ROLES } from '../enterprise/recipes/github-architecture/views.mjs'
import { createRecipeAI, recipeFeature, recipeRequest } from '../enterprise/server/recipes/metering.mjs'
import { budgetLimits, createBudget } from '../enterprise/server/recipes/budgets.mjs'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import { followChain, surface, surfaceForRequest } from '../web/app/server/ai-control/catalogue.mjs'
import { BINDABLE_SURFACES } from '../web/app/server/ai-control/bindings.mjs'
import { policyFeatureOf } from '../web/app/server/agent-policy/hooks.mjs'

const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
const model = buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context })
const spec = rulesSpec(model, { context: snap.context })
const files = [...new Set(model.modules.flatMap((m) => m.files))].sort()
const vendors = model.evidence?.vendors || []
const words = (s) => String(s).trim().split(/\s+/).filter(Boolean)
const nameOf = (text) => String(text).split('\n')[0]

// Naming quality on a real repository: what a newcomer reads on every box of a level.
function assertPlainNames(view) {
  for (const n of view.graph.nodes) {
    const name = nameOf(n.text)
    assert.ok(!fileLike(name), `${view.name}: "${name}" reads as a file`)
    assert.ok(!/[\\/]/.test(name), `${view.name}: "${name}" is a path`)
    assert.ok(!/\.(?:[cm]?[jt]sx?|json|ya?ml|md)\b/i.test(n.text), `${view.name}: "${n.text}" names a file`)
    if (!/^\+\d+ more/.test(name)) assert.ok(words(name).length >= 1 && words(name).length <= SPEC_LIMITS.nameWords, `${view.name}: "${name}" is 1 to 4 words`)
    assert.notEqual(n.shape, 'rectangle', `${view.name}: "${name}" has a role shape`)
    assert.ok(n.icon, `${view.name}: "${name}" has an icon`)
  }
  const names = view.graph.nodes.map((n) => nameOf(n.text).toLowerCase())
  assert.equal(new Set(names).size, names.length, `${view.name}: no two boxes named alike: ${names}`)
}

test('the larger parts get a Modules view on their own: at most the cap, the largest first, each with at least 3 concepts', () => {
  const drills = deeperParts(spec, files, { limit: 8 })
  assert.ok(drills.length > 0 && drills.length <= 8, `${drills.length} parts`)
  const size = (k) => files.filter((f) => ownsFile(spec.elements.find((e) => e.key === k), f)).length
  for (const k of drills) {
    assert.ok(size(k) >= MODULE_LIMITS.autoMinFiles, `${k} has at least ${MODULE_LIMITS.autoMinFiles} files`)
    assert.ok(moduleGroupsOf(spec.elements.find((e) => e.key === k), files).groups.length >= MODULE_LIMITS.autoMinBoxes)
  }
  const sizes = drills.map(size)
  assert.deepEqual(sizes, [...sizes].sort((a, b) => b - a), 'the largest first')
  // a part a person asked for is always drawn, first, and auto off draws only those
  const small = spec.elements.filter((e) => e.kind === 'component').map((e) => e.key).find((k) => !drills.includes(k))
  assert.deepEqual(deeperParts(spec, files, { requested: [small], auto: false }), [small])
  assert.equal(deeperParts(spec, files, { requested: [small], limit: 3 })[0], small)
  assert.deepEqual(deeperParts(spec, files, { requested: ['cmp:not/here:x:y'], auto: false }), [], 'only parts of the spec')
})

test('every level reads in plain words on this repository: no paths or file names as titles, at most 12 boxes a Modules view, 5 to 12 parts a container', () => {
  const drills = deeperParts(spec, files)
  const views = specViews(spec, { ref: 'main', drills, files, fileEdges: model.fileEdges || [], facts: snap.facts, vendors })
  const l4 = views.filter((v) => v.role === VIEW_ROLES.modules)
  assert.equal(l4.length, drills.length)
  assert.ok(l4.length >= 6, `${l4.length} Modules views`)
  for (const v of l4) {
    assert.ok(v.graph.nodes.length >= MODULE_LIMITS.autoMinBoxes && v.graph.nodes.length <= MODULE_LIMITS.boxes, `${v.name}: ${v.graph.nodes.length} boxes`)
    assertPlainNames(v)
    // each concept links to its own folder on GitHub, never to a file
    for (const n of v.graph.nodes) assert.match(n.link?.url || '', /^https:\/\/github\.com\/Slatebox\/slatebox\/tree\/main\/[^.]+$/, `${n.text} links to a folder`)
  }
  for (const v of views.filter((x) => x.role === VIEW_ROLES.components)) {
    const parts = v.graph.nodes.filter((n) => n.key.startsWith('cmp:'))
    assert.ok(parts.length >= SPEC_LIMITS.componentsMin && parts.length <= SPEC_LIMITS.componentsMax, `${v.name}: ${parts.length} parts`)
    assertPlainNames(v)
    // a part with a Modules view says how many modules it opens, and opens them
    for (const p of parts.filter((n) => drills.includes(n.key))) {
      assert.match(p.text, /\n\d+ modules ›$/)
      assert.deepEqual(p.link, { slate: { role: VIEW_ROLES.modules, key: p.key } })
    }
  }
  // finer grained: the Modules views hold concepts the Components views do not (data, methods, routes)
  const details = l4.flatMap((v) => v.graph.nodes.map((n) => n.text.split('\n')[1]).filter(Boolean))
  assert.ok(details.some((d) => /^data: /.test(d)), 'some concept keeps data')
  assert.ok(details.some((d) => /^methods: /.test(d)), 'some concept serves methods')
  for (const d of details) assert.ok(d.length <= MODULE_LIMITS.detailChars, `"${d}" is one short line`)
})

test('a flat part is split by the word its files share; each concept says what it holds and is drawn as its role', () => {
  const part = { key: 'cmp:r/a:api:billing', kind: 'component', name: 'Billing', parent: 'ctr:r/a:api', owns: ['srv/billing/**'], purpose: 'Charges teams.' }
  const list = ['srv/billing/stripe-checkout.mjs', 'srv/billing/stripe-webhook.mjs', 'srv/billing/invoice-pdf.mjs', 'srv/billing/invoice-store.mjs', 'srv/billing/plans.mjs', 'srv/billing/index.mjs', 'srv/billing/methods/pro.js', 'srv/billing/methods/team.js']
  const facts = {
    'srv/billing/invoice-store.mjs': { meteor: { collections: ['invoices', 'receipts'] } },
    'srv/billing/methods/pro.js': { meteor: { methods: ['pro.buy', 'pro.cancel'] } },
    'srv/billing/methods/team.js': { meteor: { methods: ['team.buy'] } },
  }
  const { concepts } = partConcepts(part, { files: list, facts, vendors: [{ name: 'Stripe', files: ['srv/billing/stripe-checkout.mjs'] }] })
  const by = Object.fromEntries(concepts.map((c) => [c.name, c]))
  assert.deepEqual(Object.keys(by).sort(), ['Core', 'Invoice', 'Methods', 'Stripe'])
  // code that defines collections is the part's data model, not a storage bucket (2026-12-02 review:
  // the Modules views read as rows of databases)
  assert.equal(by.Invoice.role, 'model')
  assert.equal(by.Invoice.detail, 'data: invoices, receipts')
  assert.equal(by.Methods.role, 'api')
  assert.equal(by.Methods.detail, 'methods: pro.*, team.*')
  assert.equal(by.Stripe.role, 'integration')
  assert.equal(by.Stripe.detail, 'calls Stripe')
  assert.deepEqual(by.Core.files.sort(), ['srv/billing/index.mjs', 'srv/billing/plans.mjs'])
  assert.equal(stemOf('web/app/SlateColors.jsx'), 'slate')
  assert.equal(stemOf('src/index.ts'), null, 'index names no concept')
  // a file added to a concept changes neither its name nor what the agent is asked again for
  const again = partConcepts(part, { files: [...list, 'srv/billing/invoice-mail.mjs'], facts })
  assert.equal(conceptsHash(again.concepts), conceptsHash(partConcepts(part, { files: list, facts }).concepts))
})

test('the agent names the concepts: good names drawn with their summary, paths and file names refused, asked again only when the concepts change', async () => {
  const drills = deeperParts(spec, files, { limit: 3 })
  const parts = drills.map((k) => spec.elements.find((e) => e.key === k)).map((part) => ({ part, ctr: spec.elements.find((e) => e.key === part.parent) }))
  const calls = []
  let claims = 0
  const ctx = {
    ai: {
      claim: async () => { claims += 1; return true },
      refused: () => null,
      async json(request) {
        calls.push(request)
        assert.equal(request.purpose, 'architecture_modules')
        assert.ok(request.maxIn <= CONCEPT_LIMITS.maxIn)
        // names only, never code: folders, file names, what each holds
        assert.ok(request.prompt.concepts.every((c) => c.key && c.folder && Array.isArray(c.sample) && !('files' in c)))
        const [first, second, ...rest] = request.prompt.concepts
        return { concepts: [
          { key: first.key, name: 'Sign-in and sessions', summary: 'Checks who people are.' },
          { key: second.key, name: 'web/app/server/foo.js', summary: 'A path is not a name.' },
          // a name as the agent may slip: UK spelling, "AI", title case (drawn as Slatebox writes: label-words.mjs)
          ...rest.map((c, i) => (i === 0 ? { key: c.key, name: 'Brand Colours and AI', summary: 'Brand kit preview, colours, logos' } : { key: c.key, name: `Area ${i + 1}`, summary: `Does thing ${i + 1}` })),
        ] }
      },
    },
  }
  const first = await nameConcepts(ctx, { parts, files, facts: snap.facts, vendors })
  assert.equal(first.calls, parts.length)
  assert.equal(claims, 1, 'one use of the agent allowance a run')
  for (const { part } of parts) {
    const named = first.names[part.key]
    const keys = Object.keys(named)
    assert.ok(!Object.values(named).some((n) => n.name.includes('/')), 'the path was refused')
    const view = specViews(spec, { ref: 'main', drills, files, fileEdges: model.fileEdges || [], facts: snap.facts, vendors, conceptNames: first.names }).find((v) => v.role === VIEW_ROLES.modules && v.key === part.key)
    assertPlainNames(view)
    const box = view.graph.nodes.find((n) => n.key === `mod:${part.key}:${keys[0]}`)
    assert.equal(box.text, 'Sign-in and sessions\nChecks who people are')
    if (keys.length >= 2) assert.deepEqual(named[keys[1]], { name: 'Brand colors and agents', summary: 'Brand kit preview, colors, logos' })
    assert.ok(!view.graph.nodes.some((n) => /colour|\bAI\b/i.test(n.text)), 'no UK spelling or "AI" on the Modules view')
  }
  // the same concepts: no call; labels off: none either, and the rules' names
  const second = await nameConcepts(ctx, { parts, files, facts: snap.facts, vendors, stored: first.state })
  assert.equal(second.calls, 0)
  assert.deepEqual(second.names, first.names)
  const off = await nameConcepts(ctx, { parts, files, facts: snap.facts, vendors, stored: first.state, config: { labels: false } })
  assert.equal(off.calls, 0)
  assert.deepEqual(off.names, {})
  assert.equal(calls.length, parts.length)
  // at most the cap a run; an answer that names too few concepts well is not used
  const capped = await nameConcepts(ctx, { parts, files, facts: snap.facts, vendors, config: { maxConceptCalls: 1 } })
  assert.equal(capped.calls, 1)
  const concepts = partConcepts(parts[0].part, { files, facts: snap.facts }).concepts
  assert.equal(checkConcepts({ concepts: [{ key: concepts[0].id, name: 'index.js', summary: 'x' }] }, concepts), null)
})

test('the architect asks as its own AI control part: it follows Recipes until an administrator binds a model of its own', async () => {
  assert.equal(recipeFeature(G1.manifest), 'architecture')
  assert.equal(surfaceForRequest('architecture'), 'recipes.architecture')
  assert.deepEqual(followChain('recipes.architecture'), ['recipes.architecture', 'recipes', 'connectors', 'chat', 'default'])
  assert.ok(BINDABLE_SURFACES.includes('recipes.architecture'))
  assert.equal(surface('recipes.architecture').useKey, false, 'an administrator\'s choice, not a person\'s')
  // recipes are never held to the team's agent policy, the architect neither
  assert.equal(policyFeatureOf('recipes.architecture'), null)
  // the request carries the feature; other recipes still ask as recipes
  assert.equal(recipeRequest({ purpose: 'x', prompt: 'p', schema: {}, maxOut: 10, userId: 'u', promptId: 'i', text: () => '', feature: 'architecture' }).feature, 'architecture')
  assert.equal(recipeRequest({ purpose: 'x', prompt: 'p', schema: {}, maxOut: 10, userId: 'u', promptId: 'i', text: () => '' }).feature, 'recipes')
  const seen = []
  const ai = createRecipeAI({ instance: { ownerId: 'ana' }, recipeId: 'github-architecture', budget: createBudget(budgetLimits('high')), requestFeature: recipeFeature(G1.manifest), complete: async (args) => { seen.push(args.feature); return { json: { ok: true } } } })
  await ai.json({ purpose: 'architecture_modules', prompt: {}, schema: { type: 'object' } })
  assert.deepEqual(seen, ['architecture'])
  // the new instruction is in the registry, named for the call
  const { PROMPT_IDS } = await import('../web/app/server/ai-control/prompts/index.mjs')
  assert.ok(PROMPT_IDS.includes('recipes.github-architecture.architecture_modules'))
})

// The infographics actions (AppC; docs/infographics-contract.md §8), through the real registry with stand-ins for the
// model, the compiler and the stores: plan keeps a fact sheet and three looks; create lands one (a person's save is one
// edit, an agent's a suggestion people keep or discard, the record saved beside it; without shareId a new private
// slate; numbers no source holds need the person's yes); a preview places nothing; the same sources asked again reuse
// the plan (Keep lands what Preview showed); update changes data and draws again only what changed; get reads it back;
// themes lists the looks; hero refuses past its cap.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { call, fakeCompiler, scriptedModel } from './infographic-fakes.mjs'
import { provenanceRecord, recordView } from '../web/app/imports/api/common/infographics/model.mjs'
import { infographicsConfig } from '../web/app/server/infographics/config.mjs'
import { infographicPicker } from '../web/app/server/exec/conversation.mjs'
import { useLookInput } from '../web/app/imports/ui/components/infographics/picker-model.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { compile as realCompile, relayout as realRelayout } from '../web/app/imports/api/common/infographics/compile.mjs'
import { LIBRARY_INFOGRAPHICS, SOURCE_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { infographicShowcaseContent } from '../web/app/server/library/infographic-showcase.mjs'
import { chunkedApply } from '../web/app/server/infographics/land.mjs'
import { placeForPicture } from '../web/app/server/infographics/hero.mjs'
import { execChat } from '../web/app/server/methods/ai/exec-chat.mjs'

const ANA = 'anaUserIdAAAAAAAA'
const ana = { kind: 'person', userId: ANA, scopes: ['slates:read', 'slates:write'] }
const agent = { kind: 'agent', userId: ANA, tokenId: 'tok1', tokenName: 'Claude', scopes: ['slates:read', 'slates:write'] }

const SURVEY = 'In 2026, 52% of US workers were on a hybrid schedule and 27% were fully remote.'
const sheetAnswer = call('record_facts', {
  facts: [
    { id: 'f1', text: 'Hybrid share', value: 52, unit: '%', display: '52%', source: 's2', quote: '52% of US workers were on a hybrid schedule' },
    { id: 'f2', text: 'Remote share', value: 27, unit: '%', display: '27%', source: 's2', quote: '27% were fully remote' },
    { id: 'f3', text: 'Days at home', value: 3, display: '3 days', source: 'none' },
  ],
})
const planAnswer = (withGuess = true) => call('plan_infographic', {
  title: 'Remote work in 2026',
  keyMessage: 'Most US workers now mix office and home.',
  sections: [
    { id: 'hero', kind: 'hero', data: { concept: 'a home office beside a city office' } },
    { id: 'stats', kind: 'stat', heading: 'Where people work', data: { items: [{ label: 'Hybrid', value: { fact: 'f1' } }, { label: 'Fully remote', value: { fact: 'f2' } }, ...(withGuess ? [{ label: 'Days at home', value: { fact: 'f3' } }] : [])] } },
    { id: 'foot', kind: 'footer', data: { sources: true } },
  ],
})

/** A slate's notes and settings changed as the engine would, for the operations these actions send. */
function applier(slate, plan) {
  const next = structuredClone({ ...slate, nodes: slate.nodes || [], options: slate.options || {} })
  for (const op of plan.operations) {
    if (op.kind === 'add_nodes') next.nodes.push({ options: { id: op.ids?.[0] || `n${next.nodes.length + 1}`, text: op.text ?? '', ...(op.photo && { photo: op.photo }), ...(op.style?.role && { sbRole: op.style.role }), ...(op.style?.part && { sbPart: op.style.part }), ...(op.style?.groupId && { groupId: op.style.groupId }) } })
    else if (op.kind === 'delete_nodes') next.nodes = next.nodes.filter((n) => !op.target.ids.includes(n.options.id))
    else if (op.kind === 'update_nodes') next.nodes = next.nodes.map((n) => (op.target.ids.includes(n.options.id) ? { ...n, options: { ...n.options, ...op.changes } } : n))
    else if (op.kind === 'update_slate') for (const [key, value] of Object.entries(op.changes)) next.options[key === 'background' ? 'containerStyle' : key] = value
    else throw Object.assign(new Error(`unknown operation ${op.kind}`), { status: 400, code: 'invalid_operation_plan' })
  }
  return { slate: next, materializedPlan: { message: plan.message, operations: plan.operations }, report: { notesAdded: plan.operations.filter((o) => o.kind === 'add_nodes').length } }
}

// strict: the stores as the server keeps them (a save names the revision it was made on and is refused on any other;
// a run receipt is unique per token and key), and the registry's own idempotency record.
// apply: the engine's applier to use (default the stand-in above); relayout, compile: the compiler's own to use.
function world({ answers = [], suggestions = false, slateOptions = {}, nodes = [], priced = null, strict = false, direct = false, paused = false, apply = applier, relayout = null, compile = null, classSlates = [], classMark = true } = {}) {
  const slate = { _id: 'slate-1', shareId: 'board', userId: ANA, revision: 3, options: { name: 'Board', ...slateOptions }, nodes }
  const other = { _id: 'slate-2', shareId: 'other', userId: ANA, revision: 1, options: { name: 'Other' }, nodes: [] }
  const marked = []
  const saves = []
  const runs = []
  const applied = []
  const made = []
  const suggested = []
  const kept = new Map()
  const model = scriptedModel(answers)
  const compiler = fakeCompiler()
  const metered = []
  const estimates = []
  const service = {
    config: () => infographicsConfig({}),
    ask: model.ask,
    metered: async (principal, which, fn, estimate) => { metered.push(which); estimates.push(estimate ?? null); return { value: await fn(), cost: { route: 'allowance', micros: 1234 } } },
    ...(priced && { runEstimate: async (principal, args) => { estimates.push({ asked: args }); return priced } }),
    readUrl: async () => ({ title: 'Example survey', text: SURVEY }),
    render: null,
    plans: {
      put: async (userId, plan, key) => { const id = `plan${kept.size + 1}`; kept.set(id, { userId, plan, key }); return id },
      get: async (userId, id) => (kept.get(id)?.userId === userId ? kept.get(id).plan : null),
      find: async (userId, key) => { const hit = [...kept.entries()].reverse().find(([, v]) => v.userId === userId && v.key === key); return hit ? { planId: hit[0], plan: hit[1].plan } : null },
    },
    makePicture: async () => ({ url: '/files/u_pic.png', key: 'u_pic.png', width: 1024, height: 1024, model: 'gpt-image-2.6' }),
    newId: (() => { let n = 0; return () => `hid${++n}` })(),
    themeById: (id) => ({ id, name: id === 'bold-navy' ? 'Bold Navy' : undefined }),
    ...compiler,
    ...(relayout && { relayout }),
    ...(compile && { compile }),
    checkContent: () => { throw new Error('infographics: checkContent is not built yet (AppA)') },
  }
  const deps = {
    infographics: service,
    loadUser: async (id) => ({ _id: id, orgId: 'org', ...(id.startsWith('guest') && { isAnonymous: true }) }),
    applySlateOperationPlanToJSON: apply,
    generateShareId: async () => 'newshare',
    newId: () => 'slateid',
    appOrigin: () => 'https://app.example',
    resolveSlateForUser: async (shareId, userId) => (shareId === 'board' ? { slate, canEdit: userId === ANA } : shareId === 'other' ? { slate: other, canEdit: userId === ANA } : null),
    classCopyMark: async ({ slateId }) => (classSlates.includes(slateId) ? { classCopy: classMark } : {}),
    markClassCopy: async (slateId, mark) => { marked.push(slateId, mark) },
    authorizeTokenForSlate: async (_token, shareId) => (shareId === 'board' ? { slate, authorized: true, access: { canEdit: true } } : { slate: null, authorized: false }),
    saveCore: {
      create: async ({ row, source }) => { made.push({ row, source }); return { revision: 1 } },
      check: () => {},
      save: async ({ build, expectedRevision }) => {
        if (strict && expectedRevision !== slate.revision) throw Object.assign(new Error('The slate changed.'), { code: 'slate_changed' })
        const { set } = build(structuredClone(slate))
        saves.push(set)
        slate.revision += 1
        if (set['options.infographic']) slate.options.infographic = set['options.infographic']
        if (set.nodes) slate.nodes = set.nodes
        return { revision: slate.revision }
      },
    },
    operationRuns: strict
      ? { insertAsync: async (row) => { runs.push(row) }, findOneAsync: async ({ tokenId, idempotencyKey }) => runs.find((row) => row.tokenId === tokenId && row.idempotencyKey === idempotencyKey) ?? null }
      : { insertAsync: async () => {}, findOneAsync: async () => null },
    ...(suggestions && {
      suggestions: {
        list: async () => [],
        controlsOf: async () => ({ paused }),
        modeOf: async () => (direct ? 'direct' : 'suggest'),
        applied: async (principal, _slate, { revision, message }) => { applied.push({ principal, revision, message }) },
        suggest: async (principal, _slate, { message, after, settings }) => { suggested.push({ principal, message, after, settings }); return { action: { id: `a${suggested.length}`, summary: message, items: [] } } },
      },
      presence: { identify: async (principal) => ({ agentId: principal.tokenId, name: principal.tokenName }), saved: async () => {} },
    }),
  }
  const records = new Map()
  const idempotency = strict && {
    reserve: async ({ subject, key, action, fingerprint }) => {
      const id = `${subject}:${key}`
      if (records.has(id)) return { state: 'exists', record: records.get(id) }
      records.set(id, { state: 'pending', action, fingerprint })
      return { state: 'reserved' }
    },
    get: async (subject, key) => records.get(`${subject}:${key}`) ?? null,
    complete: async (subject, key, response) => { Object.assign(records.get(`${subject}:${key}`), { state: 'done', response }) },
    release: async (subject, key) => { records.delete(`${subject}:${key}`) },
  }
  return { registry: createAppRegistry({ deps, infographics: true, ...(idempotency && { idempotency }) }), deps, slate, marked, saves, runs, applied, made, suggested, model, compiler, metered, estimates, kept }
}

test('plan: the fact sheet, the numbers to ask about, three looks; kept for create', async () => {
  const w = world({ answers: [sheetAnswer, planAnswer()] })
  const out = await w.registry.run(ana, 'infographics.plan', { brief: 'Remote work in 2026 for our board', urls: ['https://example.com/survey'] })
  assert.equal(out.status, 200)
  assert.equal(out.body.planId, 'plan1')
  assert.deepEqual(out.body.unsourced, [{ id: 'f3', text: 'Days at home', display: '3 days' }])
  assert.equal(out.body.variants.length, 3)
  assert.ok(out.body.variants.every((v) => v.previewOps === undefined && v.notes === 3), 'previews only when asked')
  assert.equal(out.body.factSheet.facts.find((f) => f.id === 'f1').source.ref, 'https://example.com/survey')
  assert.deepEqual(out.body.cost, { route: 'allowance', micros: 1234 })
  assert.deepEqual(w.metered, ['plan'])
  assert.match(out.body.message, /1 number has no source: it is drawn with a mark, which the person's yes \(approve\) takes off/)
  const previews = await world({ answers: [sheetAnswer, planAnswer()] }).registry.run(ana, 'infographics.plan', { brief: 'Remote work', text: SURVEY, previews: true })
  assert.ok(previews.body.variants.every((v) => v.previewOps.length === 4))
  await assert.rejects(w.registry.run(ana, 'infographics.plan', {}), (e) => e.status === 400)
  await assert.rejects(w.registry.run(ana, 'infographics.plan', { noteIds: ['a'] }), (e) => e.status === 400 && /shareId/.test(e.message))
})

test('an infographic planned from the notes of a class slate: the slate it lands on says so, for the server alone; planned from anything else, it does not', async () => {
  const notes = [{ options: { id: 'a', text: SURVEY } }]
  for (const classMark of [true, 'unsure']) for (const [classSlates, input, of] of [[['slate-1'], { shareId: 'board', fromSlate: true }, true], [[], { shareId: 'board', fromSlate: true }, undefined], [['slate-1'], { shareId: 'board', text: SURVEY }, undefined]]) {
    const w = world({ answers: [sheetAnswer, planAnswer()], nodes: notes, classSlates, classMark }), want = of && classMark
    const { body: plan } = await w.registry.run(ana, 'infographics.plan', input)
    const create = async (more) => (await w.registry.run(ana, 'infographics.create', { planId: plan.planId, approve: ['f1', 'f2', 'f3', 'f4'], ...more })).body
    const out = await create({})
    assert.equal(w.made[0].row.classCopy, want)
    assert.doesNotMatch(JSON.stringify([plan, out]), /ofClassSlate|classCopy/)
    await create({ shareId: 'other', mode: 'preview' }); assert.deepEqual(w.marked, [])
    await create({ shareId: 'other' }); assert.deepEqual(w.marked, want ? ['slate-2', want] : [])
    // back on the class slate itself there is nothing to say
    await create({ shareId: 'board' }); assert.deepEqual(w.marked, want ? ['slate-2', want] : [])
  }
})

test('create from a plan: an unsourced number is drawn with its mark until the person\'s yes; then a person\'s save is one edit with the record', async () => {
  const w = world({ answers: [sheetAnswer, planAnswer()] })
  const { body: plan } = await w.registry.run(ana, 'infographics.plan', { brief: 'Remote work', text: SURVEY })
  const open = await w.registry.run(ana, 'infographics.create', { planId: plan.planId, shareId: 'board', mode: 'preview' })
  assert.match(open.body.message, /It's drawn\. One number on it has no source yet and is marked/)
  assert.ok(open.body.operations.find((op) => op.changes?.infographic).changes.infographic.provenance.content.facts.every(({ approved }) => approved !== true), 'nobody\'s yes is invented')
  const out = await w.registry.run(ana, 'infographics.create', { planId: plan.planId, variant: 'v2', shareId: 'board', approve: ['f3'] })
  assert.equal(out.status, 201)
  assert.equal(out.body.outcome, 'saved')
  assert.deepEqual(out.body.variant, { variantId: 'v2', styleId: 'bold-navy', layout: 'bands', frame: 'portrait' })
  assert.equal(out.body.notes, 3)
  assert.equal(w.saves.length, 1, 'one edit')
  const record = w.saves[0]['options.infographic']
  assert.equal(record.v, 2, 'inert provenance')
  assert.equal(record.provenance.look.styleId, 'bold-navy')
  assert.equal(record.provenance.content.facts.find((f) => f.id === 'f3').approved, true)
  assert.ok(record.provenance.prompts.every((p) => /@v\d+$/.test(p)))
  assert.equal(w.saves[0].nodes.length, 3)
  // a plan is the person's own: another account cannot land it
  await assert.rejects(w.registry.run({ kind: 'person', userId: 'someoneElseAAAAAA', scopes: ['slates:read', 'slates:write'] }, 'infographics.create', { planId: plan.planId, shareId: 'board' }), (e) => e.status === 404)
})

test('create as an agent: the notes are its suggestion, the record waits with it (saved only on Keep), the background is left out', async () => {
  const w = world({ answers: [sheetAnswer, planAnswer(false)], suggestions: true })
  const out = await w.registry.run(agent, 'infographics.create', { shareId: 'board', brief: 'Remote work', text: SURVEY })
  assert.equal(out.status, 202)
  assert.equal(out.body.outcome, 'suggested')
  assert.equal(w.suggested.length, 1)
  assert.equal(w.suggested[0].after.nodes.length, 3)
  assert.equal(w.saves.length, 0, 'nothing is saved before a person keeps it (Discard leaves the slate as it was)')
  assert.equal(w.slate.options.infographic, undefined)
  const held = w.suggested[0].settings
  assert.equal(held.length, 1)
  assert.deepEqual(Object.keys(held[0].changes), ['infographic'], 'the record only: an agent\'s background change is left out')
  // a person's propose (the picker's "Use this one"): filed as the Slatebox agent's suggestion, its settings held too
  const p = world({ answers: [sheetAnswer, planAnswer(false)], suggestions: true })
  const proposed = await p.registry.run(ana, 'infographics.create', { shareId: 'board', brief: 'Remote work', text: SURVEY, mode: 'propose' })
  assert.equal(proposed.body.outcome, 'suggested')
  assert.equal(p.suggested[0].principal.tokenName, 'Slatebox agent')
  assert.equal(p.saves.length, 0, 'no setting is saved before Keep')
  assert.ok(p.suggested[0].settings.some((op) => op.changes.infographic))
})

test('create on a slate whose agents are paused: refused before the agent is asked anything', async () => {
  const w = world({ answers: [sheetAnswer, planAnswer(false)], suggestions: true, paused: true })
  for (const mode of ['save', 'propose']) await assert.rejects(w.registry.run(agent, 'infographics.create', { shareId: 'board', brief: 'Remote work', text: SURVEY, mode }), { status: 423, code: 'agents_paused' })
  assert.deepEqual([w.metered, w.suggested, w.saves], [[], [], []])
})

test('create: preview places nothing; the same sources again (Keep) land the plan Preview showed, asked once', async () => {
  const w = world({ answers: [sheetAnswer, planAnswer(false)] })
  const input = { shareId: 'board', brief: 'Remote work', text: SURVEY }
  const preview = await w.registry.run(ana, 'infographics.create', { ...input, mode: 'preview' })
  assert.equal(preview.status, 200)
  assert.equal(preview.body.outcome, 'preview')
  assert.ok(preview.body.operations.some((op) => op.kind === 'update_slate'))
  assert.equal(w.saves.length, 0)
  const keep = await w.registry.run(ana, 'infographics.create', input)
  assert.equal(keep.body.outcome, 'saved')
  assert.equal(keep.body.planId, preview.body.planId)
  assert.equal(w.model.asked.length, 2, 'the fact sheet and the plan, once')
})

test('create without shareId: a new private slate holding the infographic; a guest needs an account', async () => {
  const w = world({ answers: [sheetAnswer, planAnswer(false)] })
  const out = await w.registry.run(ana, 'infographics.create', { brief: 'Remote work', text: SURVEY })
  assert.equal(out.status, 201)
  assert.equal(out.body.shareId, 'newshare')
  assert.equal(out.body.url, 'https://app.example/canvas/newshare')
  assert.equal(w.made[0].source, 'infographic')
  assert.equal(w.made[0].row.options.name, 'Remote work in 2026')
  assert.equal(w.made[0].row.options.infographic.provenance.look.layout, 'stack')
  assert.ok(w.made[0].row.options.infographic.provenance.builtAt, 'when it was built')
  // the account check runs before anything is read (no answers: no model is asked)
  await assert.rejects(world().registry.run({ kind: 'guest', userId: 'guestAAAAAAAAAAAA', scopes: ['slates:read', 'slates:write'] }, 'infographics.create', { brief: 'Remote work' }), (e) => e.status === 403 && e.code === 'registration_required')
})

// 2026-12-30: the credit of a page made as its own slate is linked once the slate has an address, and that alone made every such page count
// as changed by hand: its picture came on a strip above the page and not in the layout.
test('a page nobody changed, as create stores it: a picture is laid into it, on a new slate and on one that is there', async () => {
  const content = (steps) => ({
    v: 1, title: 'A croissant takes 3 days', keyMessage: 'Slow dough makes the layers.', facts: [{ id: 'f1', text: 'Three days', display: '3 days', source: { kind: 'person', title: 'You' }, status: 'sourced' }],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'a croissant on a tray' } },
      { id: 'steps', kind: 'process', heading: 'Three days', data: { steps: ['Mix', 'Rest', 'Fold', 'Chill', 'Shape', 'Bake'].slice(0, steps).map((label) => ({ label, note: 'Until it is done' })) } },
      { id: 'foot', kind: 'footer', data: { sources: true } },
    ],
  })
  const said = []
  for (const shareId of [undefined, 'board']) for (const steps of [3, 6]) for (const layout of ['stack', 'bands', 'grid', 'road']) for (const frame of ['portrait', 'wide', 'story', 'a4']) {
    const w = world({ apply: applyPlanToJSON, compile: realCompile }), name = `${shareId ? 'on a slate' : 'a new slate'}, ${steps} steps, ${layout}, ${frame}`
    await w.registry.run(ana, 'infographics.create', { content: content(steps), layout, frame, ...(shareId && { shareId }) })
    const slate = shareId ? w.slate : w.made[0].row, record = recordView(slate), at = placeForPicture(slate, record)
    assert.match(slate.nodes.map((node) => node.options).find((o) => o.sbPart?.slot === 'credit').link.data, /^https:\/\/app\.example\/canvas\//, name)
    if (!at || at.box.page) said.push(`${name}: ${at ? 'the page grows' : 'no place'}`)
    const own = slate.nodes.map((node) => (node.options.text === 'Mix' ? { ...node, options: { ...node.options, text: 'Mix well' } } : node))
    assert.deepEqual(placeForPicture({ ...slate, nodes: own }, record)?.first ?? [], [], `${name}: a page somebody changed is not laid out again`)
  }
  assert.deepEqual(said, [])
})

test('create from content: checked, and only facts with a source or the person\'s yes', async () => {
  const w = world()
  const content = {
    v: 1, title: 'Two numbers', keyMessage: 'Hybrid leads.',
    facts: [{ id: 'f1', text: 'Hybrid', value: 52, unit: '%', display: '52%', source: { kind: 'url', ref: 'https://example.com', title: 'Example' }, status: 'sourced' }],
    sections: [{ id: 's', kind: 'stat', data: { items: [{ label: 'Hybrid', value: { fact: 'f1' } }] } }],
  }
  const out = await w.registry.run(ana, 'infographics.create', { content, shareId: 'board', styleId: 'friendly' })
  assert.equal(out.body.variant.styleId, 'friendly')
  const bare = structuredClone(content)
  bare.sections[0].data.items[0].value = 52
  await assert.rejects(w.registry.run(ana, 'infographics.create', { content: bare, shareId: 'board' }), (e) => e.status === 400 || e.status === 422)
  await assert.rejects(w.registry.run(ana, 'infographics.create', { content, planId: 'p', shareId: 'board' }), (e) => e.status === 400)
})

const RECORD = () => {
  const content = {
    v: 1, title: 'Remote work in 2026', keyMessage: 'Most mix office and home.',
    facts: [{ id: 'f1', text: 'Hybrid', value: 52, unit: '%', display: '52%', source: { kind: 'url', ref: 'https://example.com', title: 'Example' }, status: 'sourced' }],
    sections: [{ id: 'top', kind: 'hero', data: { concept: 'offices' } }, { id: 'stats', kind: 'stat', data: { items: [{ label: 'Hybrid', value: { fact: 'f1' } }] } }],
  }
  return provenanceRecord({ content, look: { styleId: 'editorial', layout: 'stack', frame: 'portrait', seed: 1, box: { x: 40, y: 40, w: 1080, h: 1350 }, prefix: 'g' } })
}
const NODES = () => [
  { options: { id: 'g-frame', sbRole: 'background', sbPart: { section: 'page', slot: 'backdrop' } } },
  { options: { id: 'n1', sbRole: 'card', sbPart: { section: 'stats', slot: 'card' } } },
  { options: { id: 'n2', sbRole: 'art', sbPart: { section: 'top', slot: 'scene' } } },
  { options: { id: 'mine', text: 'a note of the person\'s own' } },
]

test('update re-lays out from the facts: always a suggestion people keep or discard (never saved on its own), the person\'s notes kept', async () => {
  const w = world({ slateOptions: { infographic: RECORD() }, nodes: NODES(), suggestions: true })
  const one = await w.registry.run(ana, 'infographics.update', { shareId: 'board', replace: [{ id: 'stats', kind: 'stat', data: { items: [{ label: 'Hybrid now', value: { fact: 'f1' } }] } }] })
  assert.equal(one.body.outcome, 'suggested')
  assert.deepEqual(one.body.redrawn, ['all', 'stats'])
  assert.equal(w.saves.length, 0, 'nothing saved until a person keeps it')
  const held = w.suggested[0].settings.find((op) => op.changes.infographic).changes.infographic
  assert.equal(held.provenance.content.sections[1].data.items[0].label, 'Hybrid now')
  const after = w.suggested[0].after
  const ids = (after?.nodes || []).map((n) => n.options.id)
  if (ids.length) {
    assert.ok(ids.includes('mine'), 'a note of the person\'s own stays')
    assert.ok(!ids.includes('n1') && !ids.includes('g-frame'), 'the old infographic notes go in the suggestion')
  }
  const look = await w.registry.run(ana, 'infographics.update', { shareId: 'board', styleId: 'bold-navy' })
  assert.deepEqual(look.body.redrawn, ['all'])
  assert.equal(look.body.outcome, 'suggested')
  // in words: the agent's patch, one metered request
  const words = world({ slateOptions: { infographic: RECORD() }, nodes: NODES(), answers: [call('edit_infographic', { summary: 'Retitled', title: 'Hybrid work in 2026' })], suggestions: true })
  const said = await words.registry.run(ana, 'infographics.update', { shareId: 'board', instructions: 'call it hybrid work' })
  assert.equal(said.body.summary, 'Retitled')
  assert.deepEqual(words.metered, ['plan'])
  assert.equal(words.suggested[0].settings.find((op) => op.changes.infographic).changes.infographic.provenance.content.title, 'Hybrid work in 2026')
  // nothing to change, and no infographic
  const same = await w.registry.run(ana, 'infographics.update', { shareId: 'board' })
  assert.equal(same.body.outcome, 'unchanged')
  await assert.rejects(world().registry.run(ana, 'infographics.update', { shareId: 'board', styleId: 'friendly' }), (e) => e.status === 404 && e.code === 'no_infographic')
  // a server that takes no suggestions offers no re-layout (it would have to save it directly)
  await assert.rejects(world({ slateOptions: { infographic: RECORD() }, nodes: NODES() }).registry.run(ana, 'infographics.update', { shareId: 'board', styleId: 'friendly' }), (e) => e.status === 501)
})

const hoursBar = (n) => ({ id: 'hours', kind: 'bar', heading: 'Hours', data: { items: Array.from({ length: n }, (_, i) => ({ label: `Team ${i + 1}`, value: { fact: 'f1' } })) } })
const addHours = (n) => call('edit_infographic', { summary: 'Added a bar chart', add: [hoursBar(n)] })

test('update in words: a change that cannot be laid out is repaired once, in the same request, with what was wrong and a correct section', async () => {
  const w = world({ slateOptions: { infographic: RECORD() }, nodes: NODES(), suggestions: true, answers: [addHours(1), addHours(3)] })
  const out = await w.registry.run(ana, 'infographics.update', { shareId: 'board', instructions: 'add a bar chart' })
  assert.equal(out.body.outcome, 'suggested')
  assert.deepEqual(w.metered, ['plan'], 'one request')
  assert.equal(w.model.asked.length, 2)
  const told = w.model.asked[1].request.prompts.at(-1).content.map((part) => part.text).join('\n')
  assert.match(told, /hours \(bar\)/)
  assert.match(told, /"kind":"bar"/)
})

test('update in words: still wrong after that is a refusal of its own, which ends an Ask Slatebox turn after one run', async (t) => {
  const before = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (before === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = before })
  const w = world({ slateOptions: { infographic: RECORD() }, nodes: NODES(), suggestions: true, answers: Array.from({ length: 6 }, () => addHours(1)) })
  let runs = 0
  const run = async () => {
    runs += 1
    try {
      const out = await w.registry.run(ana, 'infographics.update', { shareId: 'board', instructions: 'add a bar chart', mode: 'preview' })
      return { status: 'completed', calls: [{ method: 'infographics.update', ok: true }], context: { writes: [{ method: 'infographics.update', input: { shareId: 'board' }, mode: 'preview', body: out.body }] } }
    } catch (e) {
      return { status: 'failed', calls: [{ method: 'infographics.update', ok: false, status: e.status, code: e.code }], error: { code: e.code, status: e.status, message: e.message, details: e.details } }
    }
  }
  await assert.rejects(execChat({
    model: async () => ({ toolCall: { name: 'exec', arguments: { intent: 'i', code: 'return await slatebox.infographics.update({})' } } }),
    manifest: { methods: [], types: {}, rules: '', errorDeclaration: '' }, tool: {}, shareId: 'board', board: { nodes: [] }, message: 'Change the infographic: add a bar chart', history: [], run,
  }), (e) => e.said === true && e.code === 'edit_unfit' && /could not make that change/.test(e.message))
  assert.equal(runs, 1)
  assert.deepEqual(w.metered, ['plan'])
  assert.equal(w.model.asked.length, 2)
  // sections the caller wrote itself are still refused with what is wrong with them
  await assert.rejects(world({ slateOptions: { infographic: RECORD() }, nodes: NODES(), suggestions: true }).registry.run(ana, 'infographics.update', { shareId: 'board', add: [hoursBar(1)] }), (e) => e.status === 422 && e.code === 'invalid_content' && e.details.problems.length > 0)
})

test('create in Ask Slatebox: a model that stops answering midway ends the turn after one paid run, with the real reason', async (t) => {
  const before = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (before === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = before })
  t.mock.method(console, 'error', () => {})
  const slow = { abort: true, abortMessage: 'Sorry, the agent took too long to answer (over 90 seconds).' }
  const none = { abort: true, abortMessage: 'No model answers this part of Slatebox. An administrator chooses one in Admin → AI control.' }
  for (const [answers, words, asked] of [[() => [sheetAnswer, slow], slow.abortMessage, 2], [() => [none], none.abortMessage, 1]]) {
    const w = world({ answers: Array.from({ length: 4 }, answers).flat() })
    let runs = 0
    const run = async () => {
      runs += 1
      try {
        const out = await w.registry.run(ana, 'infographics.create', { shareId: 'board', brief: `Our meetings, take ${runs}`, text: SURVEY, mode: 'preview' })
        return { status: 'completed', calls: [], context: { writes: [{ method: 'infographics.create', input: { shareId: 'board' }, mode: 'preview', body: out.body }] } }
      } catch (e) {
        return { status: 'failed', calls: [{ method: 'infographics.create', ok: false, status: e.status, code: e.code }], error: { code: e.code, status: e.status, message: e.message } }
      }
    }
    await assert.rejects(execChat({
      model: async () => ({ toolCall: { name: 'exec', arguments: { intent: 'i', code: 'return await slatebox.infographics.create({})' } } }),
      manifest: { methods: [], types: {}, rules: '', errorDeclaration: '' }, tool: {}, shareId: 'board', board: { nodes: [] }, message: 'Make an infographic about our meetings: 52% are hybrid', history: [], run,
    }), (e) => e.said === true && e.message === words)
    assert.equal(runs, 1)
    assert.deepEqual(w.metered, ['plan'])
    assert.equal(w.model.asked.length, asked)
  }
})

test('relayout: the page or named sections laid out again from the cited facts, as one suggestion', async () => {
  const w = world({ slateOptions: { infographic: RECORD() }, nodes: NODES(), suggestions: true })
  const out = await w.registry.run(ana, 'infographics.relayout', { shareId: 'board', sectionIds: ['stats'] })
  assert.equal(out.body.outcome, 'suggested')
  assert.equal(w.saves.length, 0)
  assert.equal(w.suggested.length, 1)
  await assert.rejects(w.registry.run(ana, 'infographics.relayout', { shareId: 'board', sectionIds: ['nope'] }), (e) => e.status === 400)
  await assert.rejects(world({ suggestions: true }).registry.run(ana, 'infographics.relayout', { shareId: 'board' }), (e) => e.status === 404 && e.code === 'no_infographic')
})

// TEST v2.15.0 walk (c21-t21): "tidy the infographic layout" on the 68-note NIST copy answered "A plan cannot contain
// more than 50 operations." A re-layout is a delete and one add per note (66 to 115 operations on the built-ins), so it
// lands through the engine's own applier in plans of at most 50, and is still ONE suggestion (one Keep or Discard).
test('relayout on every built-in infographic, through the engine\'s own applier: one suggestion, never past the 50-operation plan', async () => {
  assert.equal(LIBRARY_INFOGRAPHICS.length, 16)
  const largest = []
  for (const entry of [...SOURCE_INFOGRAPHICS, ...LIBRARY_INFOGRAPHICS]) {
    const copy = infographicShowcaseContent(entry, applyPlanToJSON).slate
    const expected = realRelayout(copy, {}).operations
    largest.push(expected.length)
    for (const who of [ana, agent]) {
      const w = world({ slateOptions: copy.options, nodes: structuredClone(copy.nodes), suggestions: true, apply: applyPlanToJSON, relayout: realRelayout })
      const out = await w.registry.run(who, 'infographics.relayout', { shareId: 'board' })
      assert.equal(out.body.outcome, 'suggested', `${entry.slug} (${who.kind}): ${out.body.message}`)
      assert.equal(w.saves.length, 0, `${entry.slug}: nothing saved until a person keeps it`)
      assert.equal(w.suggested.length, 1, `${entry.slug} (${who.kind}): one suggestion, one Keep or Discard`)
      const after = w.suggested[0].after.nodes
      const drawn = expected.filter((op) => op.kind === 'add_nodes').length
      assert.equal(after.length, copy.nodes.length - expected[0].target.ids.length + drawn, `${entry.slug}: the page drawn again in full`)
      assert.equal(new Set(after.map((n) => n.options.id)).size, after.length, `${entry.slug}: no note twice`)
    }
  }
  assert.ok(Math.min(...largest.slice(0, SOURCE_INFOGRAPHICS.length)) > 50, 'all original large layouts still exercise chunking')
  assert.ok(Math.max(...largest.slice(SOURCE_INFOGRAPHICS.length)) <= 50, 'the editable posters fit a single plan')
  // a preview shows the whole page, as one plan's answer
  const nist = infographicShowcaseContent(LIBRARY_INFOGRAPHICS.find((e) => e.slug === 'incident-response-life-cycle-nist'), applyPlanToJSON).slate
  const p = world({ slateOptions: nist.options, nodes: structuredClone(nist.nodes), suggestions: true, apply: applyPlanToJSON, relayout: realRelayout })
  const preview = await p.registry.run(ana, 'infographics.relayout', { shareId: 'board', mode: 'preview' })
  assert.equal(preview.body.outcome, 'preview')
  assert.equal(preview.body.operations.length, realRelayout(nist, {}).operations.length)
  assert.equal(p.saves.length + p.suggested.length, 0)
})

test('chunkedApply: a plan within the limit goes to the engine as it is; a longer one as consecutive plans, answering as one', () => {
  const seen = []
  const fake = (slate, plan) => { seen.push(plan); return { slate: { n: slate.n + plan.operations.length }, materializedPlan: { message: plan.message, operations: plan.operations }, report: { created: plan.operations.map((o) => o.i), count: plan.operations.length, last: plan.message } } }
  const ops = (n) => Array.from({ length: n }, (_, i) => ({ kind: 'add_nodes', i }))
  const small = { message: 'm', operations: ops(50) }
  chunkedApply(fake)({ n: 0 }, small, {})
  assert.equal(seen.length, 1)
  assert.equal(seen[0], small)
  seen.length = 0
  const out = chunkedApply(fake)({ n: 0 }, { message: 'Laid out', operations: ops(115) }, {})
  assert.deepEqual(seen.map((p) => p.operations.length), [50, 50, 15])
  assert.deepEqual(out.slate, { n: 115 })
  assert.equal(out.materializedPlan.message, 'Laid out')
  assert.deepEqual(out.materializedPlan.operations.map((o) => o.i), ops(115).map((o) => o.i))
  assert.equal(out.report.count, 115)
  assert.equal(out.report.created.length, 115)
})

test('facts: read from the notes\' cite; one fact changed is one ordinary edit, a new number without a source flagged changed', async () => {
  const cite = { facts: [{ id: 'f1', text: 'Hybrid', display: '52%', value: 52, status: 'sourced', source: { kind: 'url', ref: 'https://example.com', title: 'Example' } }] }
  const nodes = [...NODES(), { options: { id: 'v1', text: '52%', sbPart: { section: 'stats', slot: 'value', index: 0 }, cite } }]
  const w = world({ slateOptions: { infographic: RECORD() }, nodes })
  const got = await w.registry.run(ana, 'infographics.facts.get', { shareId: 'board' })
  assert.deepEqual(got.body.facts.map((f) => [f.id, f.display, f.status, f.noteIds]), [['f1', '52%', 'sourced', ['v1']]])
  await assert.rejects(w.registry.run(ana, 'infographics.facts.update', { shareId: 'board', factId: 'f1', display: '60%', expectedRevision: 0 }), (e) => e.status === 409 && e.code === 'slate_changed')
  await assert.rejects(w.registry.run(ana, 'infographics.facts.update', { shareId: 'board', factId: 'nope', display: '60%', expectedRevision: 3 }), (e) => e.status === 404)
  const out = await w.registry.run(ana, 'infographics.facts.update', { shareId: 'board', factId: 'f1', display: '60%', expectedRevision: 3 })
  assert.equal(out.body.outcome, 'saved')
  assert.equal(out.body.fact.status, 'changed')
  assert.equal(w.saves.length, 1, 'one edit')
  const saved = w.saves[0].nodes.find((n) => n.options.id === 'v1').options
  assert.equal(saved.text, '60%')
  // the note's other notes are left as they were (no reflow)
  assert.deepEqual(w.saves[0].nodes.filter((n) => n.options.id !== 'v1').map((n) => n.options.id), NODES().map((n) => n.options.id))
})

test('get reads the infographic back; themes lists the looks', async () => {
  const w = world({ slateOptions: { infographic: RECORD() }, nodes: NODES() })
  const got = await w.registry.run(agent, 'infographics.get', { shareId: 'board' })
  assert.equal(got.body.title, 'Remote work in 2026')
  assert.deepEqual(got.body.sources, [{ kind: 'url', ref: 'https://example.com', title: 'Example' }])
  assert.deepEqual(got.body.sections.map((s) => [s.id, s.notes]), [['top', 1], ['stats', 1]])
  assert.equal(got.body.hero, null)
  const themes = await w.registry.run(ana, 'infographics.themes', {})
  assert.deepEqual(themes.body.themes.map((t) => t.id), ['editorial', 'bold-navy', 'friendly', 'civic-serif'])
  assert.equal(themes.body.themes[1].name, 'Bold Navy')
  assert.equal(themes.body.limits.heroPictures, 4)
  assert.ok(themes.body.kinds.data.includes('funnel'))
})

test('hero: placed with its label and credit; refused past the cap with a plain sentence', async () => {
  const w = world({ slateOptions: { infographic: RECORD() }, nodes: NODES() })
  const out = await w.registry.run(ana, 'infographics.hero', { shareId: 'board' })
  assert.equal(out.body.outcome, 'saved')
  assert.equal(out.body.model, 'gpt-image-2.6')
  assert.equal(out.body.left, 3)
  const saved = w.saves[0]
  assert.equal(saved['options.infographic'].provenance.hero.mode, 'raster')
  const texts = saved.nodes.map((n) => n.options.text)
  assert.ok(texts.includes('Agent-drawn image'))
  assert.ok(texts.includes('Image made by gpt-image-2.6'))
  assert.ok(!saved.nodes.some((n) => n.options.id === 'n2'), 'the drawn hero makes way')
  const capped = world({ slateOptions: { infographic: { ...RECORD(), provenance: { ...RECORD().provenance, hero: { noteId: 'h', mode: 'raster', accent: 'raster', model: 'm', madeAt: 'x', regenerations: 3 } } } }, nodes: NODES() })
  await assert.rejects(capped.registry.run(ana, 'infographics.hero', { shareId: 'board' }), (e) => e.status === 409 && e.code === 'hero_cap' && /Keep this one/.test(e.message))
})

// ─── Security review 2026-12-02: only the person approves or sources numbers; the hero count is the server's ───

const CONTENT = () => ({
  v: 1, title: 'Two numbers', keyMessage: 'Hybrid leads.',
  facts: [{ id: 'f1', text: 'Hybrid', value: 52, unit: '%', display: '52%', source: { kind: 'url', ref: 'https://anything.example', title: 'Made up' }, status: 'sourced', approved: true }],
  sections: [{ id: 's', kind: 'stat', data: { items: [{ label: 'Hybrid', value: { fact: 'f1' } }] } }],
})

test('an agent\'s own content: no approval rides in, and a source nobody read is no source', async () => {
  const w = world({ suggestions: true })
  const marked = await w.registry.run(agent, 'infographics.create', { content: CONTENT(), shareId: 'board', mode: 'preview' })
  const [read] = marked.body.operations.find((op) => op.changes?.infographic).changes.infographic.provenance.content.facts
  assert.deepEqual([read.status, read.approved], ['unsourced', undefined])
  assert.match(marked.body.message, /One number on it has no source yet and is marked/)
  // its approve list only lands as a suggestion the person keeps, never on a new slate it saves itself
  await assert.rejects(w.registry.run(agent, 'infographics.create', { content: CONTENT(), approve: ['f1'] }), (e) => e.status === 403 && e.code === 'needs_person')
  const out = await w.registry.run(agent, 'infographics.create', { content: CONTENT(), shareId: 'board', approve: ['f1'] })
  assert.equal(out.body.outcome, 'suggested')
  assert.equal(w.saves.length, 0)
  const held = w.suggested[0].settings.find((op) => op.changes.infographic).changes.infographic
  assert.equal(held.provenance.content.facts[0].status, 'unsourced')
  assert.equal(held.provenance.content.facts[0].approved, true, 'the yes waits with the suggestion for the person\'s Keep')
  // the person's own content keeps its source and their yes
  const p = world()
  const mine = await p.registry.run(ana, 'infographics.create', { content: CONTENT(), shareId: 'board' })
  assert.equal(mine.body.outcome, 'saved')
  assert.equal(p.saves[0]['options.infographic'].provenance.content.facts[0].status, 'sourced')
})

test('an agent\'s instructions are not the person\'s words: a number in them stays unsourced', async () => {
  const patch = { summary: 'Added a number', newFacts: [{ id: 'f9', text: 'Fully remote', value: 87, unit: '%', display: '87%', quote: 'the figure is 87%' }], replace: [{ id: 'stats', kind: 'stat', data: { items: [{ label: 'Hybrid', value: { fact: 'f1' } }, { label: 'Remote', value: { fact: 'f9' } }] } }] }
  const asAgent = world({ slateOptions: { infographic: RECORD() }, nodes: NODES(), answers: [call('edit_infographic', patch)], suggestions: true })
  const marked = (await asAgent.registry.run(agent, 'infographics.update', { shareId: 'board', instructions: 'the figure is 87%' })).body
  assert.match(marked.message, /has no source yet and is marked/)
  const theirs = asAgent.suggested[0].settings.find((op) => op.changes.infographic).changes.infographic.provenance.content.facts.find((f) => f.id === 'f9')
  assert.deepEqual([theirs.status, theirs.approved], ['unsourced', undefined])
  const asPerson = world({ slateOptions: { infographic: RECORD() }, nodes: NODES(), answers: [call('edit_infographic', patch)], suggestions: true })
  const out = await asPerson.registry.run(ana, 'infographics.update', { shareId: 'board', instructions: 'the figure is 87%' })
  assert.equal(out.body.outcome, 'suggested')
  const fact = asPerson.suggested[0].settings.find((op) => op.changes.infographic).changes.infographic.provenance.content.facts.find((f) => f.id === 'f9')
  assert.equal(fact.status, 'sourced')
  assert.equal(fact.source.kind, 'person')
})

test('hero: the count is the server\'s, taken before the picture; a refused picture gives it back', async () => {
  const counts = new Map()
  const heroUses = {
    take: async (key, max) => { const n = counts.get(key) || 0; if (n >= max) return null; counts.set(key, n + 1); return n + 1 },
    give: async (key) => counts.set(key, Math.max(0, (counts.get(key) || 0) - 1)),
  }
  const service = (await import('../web/app/server/infographics/pipeline.mjs'))
  // the record saying no hero was made (an editor reset it) does not reset the count
  const slate = { shareId: 'board', options: { infographic: RECORD() }, nodes: NODES() }
  const deps = { heroUses, themeById: () => null, newId: (() => { let n = 0; return () => `h${++n}` })(), makePicture: async () => ({ url: '/files/p.png', key: 'p.png', width: 10, height: 10, model: 'm' }) }
  const config = { ...infographicsConfig({}), heroRegenerations: 1 }
  const first = await service.makeHero({ principal: ana, deps, config }, { slate, record: RECORD() })
  assert.equal(first.record.hero.regenerations, 0)
  const second = await service.makeHero({ principal: ana, deps, config }, { slate, record: RECORD() })
  assert.equal(second.record.hero.regenerations, 1)
  const third = await service.makeHero({ principal: ana, deps, config }, { slate, record: RECORD() })
  assert.equal(third.refused, 'cap')
  assert.equal(third.status, 409)
  // a picture the model refused is not counted
  const other = { ...slate, shareId: 'other' }
  const refusing = { ...deps, makePicture: async () => ({ refused: 'allowance', message: 'No free agent requests left.' }) }
  assert.equal((await service.makeHero({ principal: ana, deps: refusing, config }, { slate: other, record: RECORD() })).refused, 'allowance')
  assert.equal(counts.get(service.heroUseKey(other, RECORD())), 0)
})

test('an agent\'s update_slate never writes the infographic record (its approvals or hero count); the infographics actions do', async () => {
  const w = world({ slateOptions: { infographic: RECORD() }, nodes: NODES() })
  const reset = { ...RECORD(), provenance: { ...RECORD().provenance, content: { ...RECORD().provenance.content, facts: [{ ...RECORD().provenance.content.facts[0], status: 'unsourced', approved: true }] } } }
  await assert.rejects(
    w.registry.run(agent, 'slates.applyOperations', { shareId: 'board', expectedRevision: 3, plan: { message: 'Reset', operations: [{ kind: 'update_slate', changes: { infographic: reset } }] } }),
    (e) => e.status === 403 && e.code === 'infographic_record',
  )
  assert.equal(w.saves.length, 0)
})

test('plan: the run is priced from its sources before anything is asked, and the price goes to the meter (G1)', async () => {
  const price = { mostMicros: 255_000, typicalMicros: 43_000, perCallMicros: 45_000, calls: 7 }
  const w = world({ answers: [sheetAnswer, planAnswer()], priced: price })
  await w.registry.run(ana, 'infographics.plan', { brief: 'Remote work', text: SURVEY })
  assert.equal(w.estimates[0].asked.sourceChars, 'Remote work'.length + SURVEY.length)
  assert.equal(w.estimates[0].asked.config.planMaxTokens, 6000)
  assert.equal(w.estimates[0].asked.brief, 'Remote work', 'the words themselves: another script reads as more tokens a character')
  assert.equal(w.estimates[1], price, 'the meter holds the priced run')
})

test('create: a preview made from a plan answers with its looks; Use this one lands another from the plan, asking no agent (G1)', async () => {
  const w = world({ answers: [sheetAnswer, planAnswer(false)], suggestions: true })
  const preview = await w.registry.run(ana, 'infographics.create', { brief: 'Remote work', text: SURVEY, shareId: 'board', mode: 'preview' })
  assert.deepEqual(preview.body.looks.map((l) => l.variantId), ['v1', 'v2', 'v3'])
  assert.ok(preview.body.looks.every((l) => Array.isArray(l.fixes)))
  const picker = infographicPicker([{ method: 'infographics.create', input: { shareId: 'board', brief: 'Remote work' }, body: preview.body }], 'board')
  assert.equal(picker.planId, preview.body.planId)
  assert.equal(picker.content.title, 'Remote work in 2026')
  const asked = w.model.asked.length
  const used = await w.registry.run(ana, 'infographics.create', useLookInput(picker, 1))
  assert.equal(used.body.variant.variantId, 'v2')
  assert.equal(used.body.mode, 'propose')
  assert.equal(w.model.asked.length, asked, 'no agent asked again')
  // a look from content the caller planned has no plan to compare
  const typed = await w.registry.run(ana, 'infographics.create', { content: picker.content, shareId: 'board', mode: 'preview' })
  assert.equal(typed.body.looks, undefined)
})

test('create from a plan fit left parts out of: the answer and its message say what (G3), and the conversation\'s picker carries it', async () => {
  const w = world({ answers: [sheetAnswer, planAnswer(false)] })
  const { body: plan } = await w.registry.run(ana, 'infographics.plan', { brief: 'Remote work', text: SURVEY })
  assert.equal(plan.leftOut, undefined, 'nothing left out, nothing said')
  const said = 'Left out: Top Reasons to Visit the Office. Ask for a second page to include it.'
  w.kept.get(plan.planId).plan.leftOut = said
  const out = await w.registry.run(ana, 'infographics.create', { planId: plan.planId, shareId: 'board', mode: 'preview' })
  assert.equal(out.body.leftOut, said)
  assert.ok(out.body.message.endsWith(said), out.body.message)
  const picker = infographicPicker([{ method: 'infographics.create', input: { shareId: 'board' }, body: { ...out.body, looks: [{ variantId: 'v1' }, { variantId: 'v2' }] } }], 'board')
  assert.equal(picker.leftOut, said)
})

// TEST v2.10.11 (2026-12-05): every Keep of an infographic made in Ask Slatebox was refused ("The drawing changed.
// Preview the request again.") while its notes were saved anyway. The conversation keeps as the person's session
// (an agent of their own account, saving directly): the notes were saved as one edit, then the infographic's record
// as a second edit under the same Idempotency-Key, which the first edit's run receipt already held (409). Keep is
// one edit now: the notes and the record together, one receipt, one undo.
test('Keep in the conversation (the session agent saves directly): the notes and the record land as one edit, never refused', async () => {
  const w = world({ answers: [sheetAnswer, planAnswer(false)], strict: true })
  const session = { kind: 'agent', userId: ANA, tokenId: 'session:conn1', tokenName: 'Slatebox conversation', scopes: ['slates:read', 'slates:write'], modelPlans: true }
  const preview = await w.registry.run(session, 'infographics.create', { shareId: 'board', brief: 'Remote work', text: SURVEY, mode: 'preview' })
  assert.equal(preview.body.outcome, 'preview')
  assert.equal(w.saves.length, 0)
  const keepInput = { shareId: 'board', planId: preview.body.planId, variant: 'v1', mode: 'save' }
  const kept = await w.registry.run({ ...session, runId: 'exec1' }, 'infographics.create', keepInput, { idempotencyKey: 'keep-exec1-1' })
  assert.equal(kept.status, 201)
  assert.equal(kept.body.outcome, 'saved')
  assert.equal(w.saves.length, 1, 'one edit: the notes and the record together')
  assert.ok(w.slate.nodes.length > 0)
  assert.equal(w.slate.options.infographic?.provenance?.content?.title, 'Remote work in 2026', 'the record is saved with the notes')
  assert.equal(kept.body.revision, w.slate.revision)
  assert.equal(w.runs.length, 1, 'one run receipt')
  // a second click replays the saved Keep instead of saving again
  const again = await w.registry.run({ ...session, runId: 'exec1' }, 'infographics.create', keepInput, { idempotencyKey: 'keep-exec1-1' })
  assert.equal(again.body.outcome, 'saved')
  assert.equal(w.saves.length, 1)
})

test('Keep by an agent a person lets edit directly: the notes and every setting land as one edit, filed as its one action', async () => {
  const w = world({ answers: [sheetAnswer, planAnswer(false)], strict: true, suggestions: true, direct: true })
  const preview = await w.registry.run(agent, 'infographics.create', { shareId: 'board', brief: 'Remote work', text: SURVEY, mode: 'preview' })
  const kept = await w.registry.run(agent, 'infographics.create', { shareId: 'board', planId: preview.body.planId, variant: 'v1' }, { idempotencyKey: 'direct-1' })
  assert.equal(kept.body.outcome, 'saved')
  assert.equal(w.suggested.length, 0)
  assert.equal(w.saves.length, 1, 'one edit')
  assert.ok(w.saves[0].nodes.length > 0 && w.saves[0]['options.infographic'], 'the notes and the record in the same save')
  assert.equal(w.applied.length, 1, 'one action to undo')
  assert.equal(w.applied[0].revision, w.slate.revision)
})

// Review of fix/infographic-keep: a second person edits the slate between the preview and Keep. Keep lands the
// infographic beside their edit, never over it (the conversation's own Keep is refused earlier still: its board
// digest moved, canvas-conversation-exec.test.mjs).
test('Keep after a second person edited the slate: their edit stays, the infographic lands beside it in one edit', async () => {
  const w = world({ answers: [sheetAnswer, planAnswer(false)], strict: true, nodes: [{ options: { id: 'ben-1', text: 'Ben was here', xPos: 0, yPos: 0 } }] })
  const session = { kind: 'agent', userId: ANA, tokenId: 'session:conn1', tokenName: 'Slatebox conversation', scopes: ['slates:read', 'slates:write'], modelPlans: true }
  const preview = await w.registry.run(session, 'infographics.create', { shareId: 'board', brief: 'Remote work', text: SURVEY, mode: 'preview' })
  // Ben, in his own tab, rewrites his note and adds one: the slate moves on two revisions
  w.slate.nodes = [{ options: { id: 'ben-1', text: 'Ben changed this', xPos: 0, yPos: 0 } }, { options: { id: 'ben-2', text: 'And added this', xPos: 0, yPos: 200 } }]
  w.slate.revision += 2
  const kept = await w.registry.run({ ...session, runId: 'exec2' }, 'infographics.create', { shareId: 'board', planId: preview.body.planId, variant: 'v1', mode: 'save' }, { idempotencyKey: 'keep-exec2-1' })
  assert.equal(kept.body.outcome, 'saved')
  assert.equal(w.saves.length, 1)
  const ids = w.slate.nodes.map((n) => n.options?.id)
  assert.ok(ids.includes('ben-1') && ids.includes('ben-2'), 'both of Ben’s notes stay')
  assert.equal(w.slate.nodes.find((n) => n.options?.id === 'ben-1').options.text, 'Ben changed this', 'his words are not put back')
  assert.ok(w.slate.nodes.length > 2, 'the infographic is added beside them')
})

// ---------- notes a board still hides (2026-12-25) ----------
const BOARD = { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: 'tray' }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } }
const hiding = (options = {}) => {
  const note = (id, text, more = {}) => ({ options: { id, text, xPos: 0, yPos: 0, width: 200, height: 80, ...more }, relationships: { associations: [] } })
  const w = world({ nodes: [note('two', SURVEY), note('answer', 'Quokka sales tripled after the merger'), note('cap', 'So sales tripled after the merger', { styleRole: 'caption' })], ...options })
  w.slate.creative = { revision: 1, model: { kind: 'workshop', version: 1, workshop: structuredClone(BOARD) } }
  return w
}
const sent = (w) => JSON.stringify(w.model.asked)

test('an infographic is never made from a note its board still hides, whoever asks: it is not sent, and that is said', async () => {
  const numbers = { approve: ['f1', 'f2'] }
  for (const who of [ana, agent]) for (const input of [{ fromSlate: true }, { noteIds: ['two', 'answer'] }]) {
    const w = hiding({ answers: [sheetAnswer, planAnswer(false)], suggestions: true })
    const { body } = await w.registry.run(who, 'infographics.plan', { shareId: 'board', ...input })
    assert.match(sent(w), /52% of US workers/)
    assert.doesNotMatch(sent(w), /quokka|tripled after the merger/i)
    assert.ok(body.warnings.includes('1 note stays hidden until its board is answered'), JSON.stringify(input))
    // the same from its notes in one step: the words name what was left out
    const made = hiding({ answers: [sheetAnswer, planAnswer(false)], suggestions: true })
    const said = (await made.registry.run(who, 'infographics.create', { shareId: 'board', mode: 'preview', ...numbers, ...input })).body.message
    assert.match(said, /1 note stays hidden until its board is answered, so this was made without it\./)
    assert.doesNotMatch(sent(made), /quokka|tripled after the merger/i)
  }
  // only such a note: nothing to make it from, so the agent is not asked and nothing is charged
  const none = hiding()
  await assert.rejects(none.registry.run(ana, 'infographics.create', { shareId: 'board', noteIds: ['answer'] }), (e) => e.code === 'notes_hidden' && e.status === 400)
  assert.deepEqual([none.model.asked, none.metered], [[], []])
  // answered: read like every other note, and a plan made before is not taken for it
  const w = hiding({ answers: [sheetAnswer, planAnswer(false), sheetAnswer, planAnswer(false)] })
  await w.registry.run(ana, 'infographics.create', { shareId: 'board', fromSlate: true, mode: 'preview', ...numbers })
  w.slate.creative.model.workshop.cards[0].laneId = 'yes'
  const { body } = await w.registry.run(ana, 'infographics.create', { shareId: 'board', fromSlate: true, mode: 'preview', ...numbers })
  assert.match(sent(w), /Quokka sales tripled/)
  assert.doesNotMatch(body.message, /hidden/)
})

test('an infographic from a course\'s check slate reads it as a learner starts it, not with the answers it holds', async () => {
  const w = hiding({ answers: [sheetAnswer, planAnswer(false)] })
  // answered here, so the slate itself hides nothing; its learners' copies start unanswered (learn/check-copy.mjs)
  w.slate.creative.model.workshop.cards[0].laneId = 'yes'
  const start = async (slate) => ({ ...structuredClone(slate), creative: { ...slate.creative, model: { ...slate.creative.model, workshop: BOARD } } })
  const registry = createAppRegistry({ deps: { ...w.deps, checkCopies: { start } }, infographics: true })
  await registry.run(ana, 'infographics.plan', { shareId: 'board', fromSlate: true })
  assert.match(sent(w), /52% of US workers/)
  assert.doesNotMatch(sent(w), /quokka/i)
})

test('a hero picture is asked for with the page\'s words as everyone may read them', async () => {
  const w = hiding({ answers: [sheetAnswer, planAnswer(false)] })
  const { body } = await w.registry.run(ana, 'infographics.plan', { shareId: 'board', text: SURVEY })
  await w.registry.run(ana, 'infographics.create', { shareId: 'board', planId: body.planId, approve: ['f1', 'f2'] })
  const record = w.slate.options.infographic
  const asked = []
  w.deps.infographics.makePicture = async (_principal, { prompt }) => { asked.push(prompt); return { url: '/files/u_pic.png', key: 'u_pic.png', width: 1024, height: 1024, model: 'm' } }
  await w.registry.run(ana, 'infographics.hero', { shareId: 'board' })
  assert.match(asked[0], /a home office beside a city office/)
  // the section belongs to the note that waits
  w.slate.nodes.find((node) => node.options.id === 'answer').options.sbPart = { section: 'hero' }
  delete record.provenance.hero
  await w.registry.run(ana, 'infographics.hero', { shareId: 'board' })
  assert.doesNotMatch(asked[1], /home office/)
  // nor words that repeat what it says, wherever they stand
  delete w.slate.nodes.find((node) => node.options.id === 'answer').options.sbPart
  delete w.slate.options.infographic.provenance.hero
  w.slate.options.infographic.provenance.content.sections.find((one) => one.id === 'hero').data.concept = 'a quokka on a chart'
  await w.registry.run(ana, 'infographics.hero', { shareId: 'board' })
  assert.equal(asked.length, 3)
  assert.doesNotMatch(asked[2], /quokka/)
})

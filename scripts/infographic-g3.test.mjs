// G1 run 3 on TEST (2026-12-03) failed on (c): two of three briefs never reached Compare looks. These tests hold the
// G3 fixes (flag-dark), with stubbed providers and the real compiler, runner and engine:
//   1. a page lands as one engine plan (at most 50 operations): a plan too big for it loses its least important parts
//      in code (fit.mjs), never refused after it was paid for; the planner is asked for a page that fits;
//   2. an explicit ask for an infographic (the run 3 Miro brief) is made with infographics.create, given its own wall
//      clock; a refusal the model cannot fix (the meter's ai-today) is the person's to hear, and the model may never
//      answer an infographic ask with notes drawn to look like one;
//   3. a title reads on what is drawn under it (WCAG 4.5:1), and the looks side by side never share a gradient (look
//      B drew its page in look A's cream: the engine names a gradient after its note id);
//   4. a page with no numbers says what it will use ("6 steps"), not "No numbers yet".
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, compileVariants, colorsUnder, paintedOver, readableOn, TITLE_CONTRAST } from '../web/app/imports/api/common/infographics/compile.mjs'
import { LAYOUTS, THEME_IDS } from '../web/app/imports/api/common/infographics/contract.mjs'
import { checkContent } from '../web/app/imports/api/common/infographics/model.mjs'
import { contrastRatio } from '../web/app/imports/api/common/infographics/theme-check.mjs'
import { themeById } from '../web/app/imports/api/common/infographics/themes.mjs'
import { contentProblems } from '../web/app/server/infographics/content.mjs'
import { fitOperations, leftOutWords, operationsNeeded, PLAN_OPERATIONS } from '../web/app/server/infographics/fit.mjs'
import { infographicPicker } from '../web/app/server/exec/conversation.mjs'
import { planInfographic } from '../web/app/server/infographics/pipeline.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'
import { ChatUnavailable, execChat, infographicAsk, infographicStop, INFOGRAPHIC_ONLY, INFOGRAPHIC_WALL_MS } from '../web/app/server/methods/ai/exec-chat.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { createRunnerPool } from '../web/app/server/exec/runner-pool.mjs'
import { contentHeld, factSheetWords, leftOutLine, previewOperations } from '../web/app/imports/ui/components/infographics/picker-model.mjs'
import { applyPlanToJSON, validatePlan } from 'slateboxjs/operations'
import { CHILD_PATH, RUN_ENTRY } from './exec-test-world.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const steps = (n, word = 'Step') => Array.from({ length: n }, (_, i) => ({ label: `${word} ${i + 1}`, note: `What happens in ${word.toLowerCase()} ${i + 1}.` }))
const events = (n) => Array.from({ length: n }, (_, i) => ({ when: `${2018 + i}`, label: `Milestone ${i + 1}` }))
// a page far past one plan: four data sections of long lists, a callout, a hero and a footer
const BIG = {
  v: 1, title: 'How a city budget is made', keyMessage: 'Many steps, many voices.', facts: [],
  sections: [
    { id: 'hero', kind: 'hero', data: { concept: 'a city hall at dawn' } },
    { id: 'steps', kind: 'process', heading: 'The steps', data: { numbered: true, steps: steps(8) } },
    { id: 'years', kind: 'timeline', heading: 'Years', data: { events: events(8) } },
    { id: 'voices', kind: 'process', heading: 'Who speaks', data: { steps: steps(6, 'Voice') } },
    { id: 'aside', kind: 'callout', emphasis: 'minor', data: { text: 'Anyone may speak at the hearing.' } },
    { id: 'more', kind: 'process', heading: 'After the vote', data: { steps: steps(5, 'After') } },
    { id: 'footer', kind: 'footer', data: { sources: true } },
  ],
}
const BILL = {
  v: 1, title: 'How a Bill Becomes Law', keyMessage: 'Both chambers and the President.', facts: [],
  sections: [{ id: 'hero', kind: 'hero', data: { concept: 'the Capitol' } }, { id: 'bill', kind: 'process', data: { numbered: true, steps: steps(6) } }, { id: 'footer', kind: 'footer', data: { sources: true } }],
}
const BASE = { frame: 'portrait', origin: { x: 0, y: 0 }, seed: 1 }
const check = { checkContent, maxSections: 8 }

// ---------- 1. one plan ----------

test('1: a page past one engine plan loses its least important parts, whole, until every look fits in 50', () => {
  assert.equal(PLAN_OPERATIONS, 50)
  assert.ok(operationsNeeded(compileVariants, BIG, BASE) > PLAN_OPERATIONS, 'the fixture is too big to start with')
  const fitted = fitOperations(BIG, compileVariants, BASE, check)
  assert.equal(fitted.fits, true)
  assert.ok(fitted.operations <= PLAN_OPERATIONS)
  assert.deepEqual(contentProblems(fitted.content, check), [])
  // the minor callout goes first; the title's frame (hero, footer) and at least one data section always stay
  assert.ok(!fitted.content.sections.some((s) => s.id === 'aside'))
  for (const id of ['hero', 'steps', 'footer']) assert.ok(fitted.content.sections.some((s) => s.id === id), id)
  assert.match(fitted.fixed[0], /^Left out: .*\. Ask for a second page to include (it|them)\. The page holds 50 notes\.$/)
  // nothing is rewritten: what stays is the agent's own words
  const kept = fitted.content.sections.find((s) => s.id === 'steps')
  assert.deepEqual(kept.data.steps, BIG.sections[1].data.steps.slice(0, kept.data.steps.length))
  // every look lands as one plan the engine takes
  for (const look of compileVariants(fitted.content, BASE)) assert.deepEqual(validatePlan({ message: 'm', operations: look.operations }).errors.filter((e) => /more than 50 operations/.test(e)), [])
  assert.ok(validatePlan({ message: 'm', operations: compileVariants(BIG, BASE)[0].operations }).errors.some((e) => /more than 50 operations/.test(e)), 'the engine refuses the page as the plan made it')
  // a page that fits is left as it is
  const bill = fitOperations(BILL, compileVariants, BASE, check)
  assert.equal(bill.content, BILL)
  assert.deepEqual(bill.fixed, [])
})

test('1: the pipeline fits the page before it draws any look, and says what it left out; the planner is asked for a page that fits', async () => {
  const out = await planInfographic({ principal: { userId: 'ana' }, deps: { compileVariants, compile, checkContent, plans: null, ask: async () => { throw new Error('no model for given content') } } }, { content: BIG, frame: 'portrait' })
  assert.equal(out.variants.length, 3)
  for (const v of out.variants) assert.ok(v.previewOps.length <= PLAN_OPERATIONS, `${v.styleId} ${v.previewOps.length}`)
  assert.ok(out.warnings.some((w) => /The page holds 50 notes/.test(w)))
  assert.match(out.leftOut, /^Left out: .*a side note.*\. Ask for a second page to include them\.$/)
  assert.ok(!out.content.sections.some((s) => s.id === 'aside'))
  const plan = promptText('infographic.plan', { minSections: 2, maxSections: 8, kinds: 'k', themes: 't', layouts: 'l' })
  assert.match(plan, /at most 50 notes/)
  assert.match(plan, /leave out the least important/)
  // the server's own render of a look applies it in plans of at most 50 (a look is never left without its look)
  assert.match(read('web/app/server/infographics/meteor.js'), /for \(const plan of plansOf\(operations, 'Preview'\)\)/)
})

// ---------- 2. the ask is made as an infographic ----------

const MANIFEST = { methods: [], types: {}, rules: '', errorDeclaration: '' }
const MIRO = 'Make a comparison infographic: Miro vs Slatebox for running team workshops with sign-ups. Compare price (Slatebox is free and open source; Miro has paid plans), self-hosting, real-time collaboration, agents that build boards, workshop sign-up sheets, and presenting from the canvas. End with a call to sign up for a Slatebox workshop.'
const notesDrawn = { status: 'completed', calls: [], context: { writes: [{ method: 'slates.applyOperations', input: { shareId: 'board', plan: {}, mode: 'preview' }, mode: 'preview', body: {} }] } }
const madeOne = { status: 'completed', calls: [], context: { writes: [{ method: 'infographics.create', input: { shareId: 'board', brief: 'b', mode: 'preview' }, mode: 'preview', body: { planId: 'p1', variant: { variantId: 'A' } } }] } }
function flagOn(t) {
  const before = process.env.SLATEBOX_INFOGRAPHICS
  process.env.SLATEBOX_INFOGRAPHICS = '1'
  t.after(() => { if (before === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = before })
}

test('2: the run 3 Miro brief is an infographic ask, made with infographics.create on its own wall clock', async (t) => {
  flagOn(t)
  assert.equal(infographicAsk(MIRO), true)
  const ran = []
  const out = await execChat({ model: async () => { throw new Error('the model is not asked') }, manifest: MANIFEST, tool: {}, shareId: 'board', board: { nodes: [] }, message: MIRO, history: [],
    run: async (intent, code, options) => { ran.push({ code, options }); return madeOne } })
  assert.equal(ran.length, 1)
  assert.match(ran[0].code, /slatebox\.infographics\.create/)
  assert.deepEqual(ran[0].options, { wallMs: INFOGRAPHIC_WALL_MS })
  assert.ok(INFOGRAPHIC_WALL_MS > EXEC_LIMITS.wallMs)
  assert.equal(out.writes[0].method, 'infographics.create')
})

for (const code of ['out_of_scope', 'forbidden', 'not_found', 'not_here']) {
  test(`2: the program's own slip (${code}) goes back to the agent, which writes the call again; nobody is told it failed`, async (t) => {
    flagOn(t)
    // (the first run is Slatebox's own call; the next is a program the agent wrote, which caught the refusal)
    const turns = [], runs = [{ status: 'failed', calls: [], error: { code: 'invalid_request', message: 'frame is not one of them.' } }, { status: 'completed', calls: [{ method: 'infographics.create', ok: false, status: 403, code }], context: { writes: [], refusals: [{ method: 'infographics.create', status: 403, code, message: 'That is another slate.' }] } }, madeOne]
    const out = await execChat({ manifest: MANIFEST, tool: {}, shareId: 'board', board: { nodes: [] }, message: MIRO, history: [], run: async () => runs.shift(),
      model: async ({ prompts }) => { turns.push(prompts); return { toolCall: { name: 'exec', arguments: { intent: 'i', code: 'return await slatebox.infographics.create({ shareId: "board", brief: "Miro vs Slatebox" })' } } } } })
    assert.equal(turns.length, 2, 'the agent is asked again')
    assert.equal(out.writes[0].method, 'infographics.create')
  })
}

test('2: the meter\'s refusal (run 3: ai-today) is the person\'s to hear; the model never draws the infographic as notes', async (t) => {
  flagOn(t)
  const refusal = { code: 'ai-today', message: 'You have used today\'s Pro credits for the agent. Add your own key or top up in your profile.' }
  let asked = 0
  await assert.rejects(
    execChat({ model: async () => { asked += 1; return { text: 'x' } }, manifest: MANIFEST, tool: {}, shareId: 'board', board: { nodes: [] }, message: MIRO, history: [],
      run: async () => ({ status: 'failed', calls: [], error: refusal }) }),
    (error) => error instanceof ChatUnavailable && error.said === true && error.code === 'ai-today' && /today's Pro credits/.test(error.message))
  assert.equal(asked, 0)
  for (const stop of [{ code: 'timeout' }, { code: 'not_available' }, { code: 'x', status: 402 }, { code: 'balance' }]) assert.equal(infographicStop(stop), true, JSON.stringify(stop))
  for (const go of [{ code: 'invalid_request' }, { code: 'invalid_operation_plan' }, null]) assert.equal(infographicStop(go), false, JSON.stringify(go))
  // a call the slate refused goes to the model, which must call infographics.create again: notes drawn instead are no
  // answer. (A plan that failed went to it too, until one request paid for three refused plans on 2026-12-21: it now ends
  // the turn, infographic-wire-schema.test.mjs.)
  const turns = []
  const runs = [{ status: 'failed', calls: [], error: { code: 'invalid_request', message: 'frame is not one of them.' } }, notesDrawn, madeOne]
  const programs = ['const s = await slatebox.slates.applyOperations({})', 'return await slatebox.infographics.create({ shareId: "board", brief: "Miro vs Slatebox, shorter" })']
  const wall = []
  const out = await execChat({
    model: async ({ prompts }) => { turns.push(prompts); return { toolCall: { name: 'exec', arguments: { intent: 'i', code: programs.shift() } } } },
    manifest: MANIFEST, tool: {}, shareId: 'board', board: { nodes: [] }, message: MIRO, history: [],
    run: async (intent, code, options) => { wall.push(options?.wallMs ?? null); return runs.shift() },
  })
  assert.equal(out.writes[0].method, 'infographics.create')
  assert.equal(turns.length, 2)
  assert.ok(JSON.stringify(turns[0].at(-1)).includes(INFOGRAPHIC_ONLY), 'the first repair is told to make an infographic')
  assert.ok(JSON.stringify(turns[1].at(-1)).includes(INFOGRAPHIC_ONLY), 'notes drawn instead are sent back')
  assert.deepEqual(wall, [INFOGRAPHIC_WALL_MS, null, INFOGRAPHIC_WALL_MS])
})

test('2: a run may be given a longer wall clock by the server: the same slow call times out at the default and completes with it', async (t) => {
  const limits = { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 1200, killGraceMs: 1000, idleMs: 2000 }
  const pool = createRunnerPool({ childPath: CHILD_PATH, runEntry: RUN_ENTRY, limits, nodePath: process.execPath, log: () => {} })
  t.after(() => pool.close())
  const slow = async () => { await new Promise((resolve) => setTimeout(resolve, 2000)); return { ok: true, value: 7 } }
  const source = 'return await __slatebox.call("infographics.create", {})'
  const short = await pool.run({ source, onCall: slow })
  assert.equal(short.status, 'failed')
  assert.equal(short.error.code, 'timeout')
  const long = await pool.run({ source, onCall: slow, wallMs: 6000 })
  assert.equal(long.status, 'completed', JSON.stringify(long))
  // only the server sets it: the exec action names its fields, and the conversation passes it only for its own program
  assert.doesNotMatch(read('web/app/server/actions/exec-run.mjs'), /wallMs/)
  assert.match(read('web/app/server/exec/conversation.mjs'), /options\?\.wallMs && \{ wallMs: options\.wallMs \}/)
})

// ---------- 3. a title that reads, looks that do not share paint ----------

test('3: every look\'s title reads at 4.5:1 on every color drawn under it', () => {
  for (const content of [BIG, BILL]) for (const styleId of THEME_IDS) for (const layout of LAYOUTS) {
    const compiled = compile(content, { ...BASE, styleId, layout })
    const title = compiled.operations.find((op) => op.style?.role === 'title')
    const theme = themeById(styleId)
    // what is under the title, from the drawn notes in paint order
    const ordered = compiled.operations.filter((op) => op.kind === 'add_nodes').map((op) => ({ role: op.style?.role, note: { x: op.x, y: op.y, width: op.width, height: op.height, preset: op.preset, text: op.text, style: op.style } }))
    const under = colorsUnder(ordered, ordered.findIndex((n) => n.role === 'title'), theme)
    assert.ok(under.length)
    for (const color of under) assert.ok(contrastRatio(title.style.foregroundColor, color) >= TITLE_CONTRAST, `${styleId} ${layout}: ${title.style.foregroundColor} on ${color}`)
  }
})

test('3: a pale title on a pale page takes a dark ink; on a dark page a light one; a see-through glow is laid over the page', () => {
  assert.equal(readableOn(['#f4efe6', '#fbf7f0'], ['#F4F6FF', '#F4F6FF', '#0B1030', '#141A3C', '#111111', '#FFFFFF']), '#0B1030')
  assert.equal(readableOn(['#121836'], ['#1D2450', '#F4F6FF']), '#F4F6FF')
  assert.equal(readableOn(['#121836'], ['#F4F6FF', '#111111']), '#F4F6FF', 'the theme\'s ink stays where it reads')
  assert.deepEqual(paintedOver({ backgroundColor: '#121836', fillGradient: { type: 'linear', stops: [{ offset: 0, color: '#1A1F4D' }, { offset: 1, color: '#0F2A35' }] } }, ['#ffffff']), ['#1a1f4d', '#0f2a35'])
  const glow = paintedOver({ backgroundColor: '#121836', fillGradient: { type: 'radial', stops: [{ offset: 0, color: '#3B4BC8', opacity: 0.45 }, { offset: 1, color: '#3B4BC8', opacity: 0 }] } }, ['#1a1f4d'])
  assert.ok(glow.includes('#1a1f4d'), 'where the glow fades, the page shows')
  assert.ok(glow.every((c) => contrastRatio('#F4F6FF', c) >= TITLE_CONTRAST))
  assert.deepEqual(paintedOver({ artwork: { svg: '<svg><stop stop-color="#2B3A67"/><stop stop-color="#F7A98A"/></svg>' } }, ['#000000']), ['#2b3a67', '#f7a98a'])
})

test('3: the looks drawn side by side have note ids of their own, so none draws another\'s gradient (look B in look A\'s cream)', () => {
  const looks = compileVariants(BILL, BASE).map((v) => compile(BILL, { ...BASE, styleId: v.styleId, layout: v.layout }))
  // the looks compile with one seed, as infographics.create lands one: the same note ids in every look
  assert.equal(looks[0].operations[0].ids[0], looks[1].operations[0].ids[0])
  const drawn = looks.map((look, i) => previewOperations(look.operations, `pick1-${i}`))
  const idsOf = (ops) => ops.filter((op) => op.kind === 'add_nodes').flatMap((op) => op.ids)
  const all = drawn.flatMap(idsOf)
  assert.equal(new Set(all).size, all.length, 'no id shared between looks')
  for (const ops of drawn) {
    const ids = new Set(idsOf(ops))
    // what names a note follows it (the record's frame note), and every id is one the engine takes
    const record = ops.find((op) => op.kind === 'update_slate')?.changes?.infographic
    if (record?.frame?.noteId) assert.ok(ids.has(record.frame.noteId))
    const slate = applyPlanToJSON({ options: { name: 'P' }, nodes: [] }, { message: 'P', operations: ops }, { requireMatches: false }).slate
    assert.equal(slate.nodes.length, ids.size)
  }
  // the page draws each look from its own ids
  assert.match(read('web/app/imports/ui/components/infographics/VariantPreview.jsx'), /previewJSON\(variant, `pv\$\{previewId\}`\)/)
  assert.match(read('web/app/imports/ui/components/infographics/VariantPreview.jsx'), /previewOperations\(variant\?\.operations, tag\)/)
})

// ---------- 4. what the page will use ----------

test('4: a page with no numbers says what it will use ("6 steps"), never "No numbers yet"', () => {
  assert.deepEqual(factSheetWords([], BILL), { heading: 'Here\'s what I\'ll use', note: '6 steps. No numbers to check.' })
  assert.equal(contentHeld({ sections: [{ kind: 'timeline', data: { events: events(3) } }, { kind: 'comparison', data: { rows: [{}, {}] } }, { kind: 'process', data: { steps: steps(1) } }] }), '3 events, 2 comparison rows and 1 step')
  assert.equal(factSheetWords([], { sections: [{ kind: 'callout', data: { text: 'x' } }] }).note, 'Words only. No numbers to check.')
  assert.doesNotMatch(JSON.stringify(factSheetWords([], null)), /No numbers yet/)
  assert.match(read('web/app/imports/ui/components/infographics/FactSheetCard.jsx'), /factSheetWords\(rows, content\)/)
})

// ---------- 1b. what fit leaves out is said, never silent (coordinator, after G3 review) ----------

const REMOTE = JSON.parse(read('scripts/fixtures/infographics/g1-run3-remote-work.json'))

test('1b: the run 3 remote-work page names the three data sections it left out, by their headings, in the plan, the reply and the picker', async () => {
  const out = await planInfographic({ principal: { userId: 'ana' }, deps: { compileVariants, compile, checkContent, plans: null, ask: async () => { throw new Error('no model for given content') } } }, { content: REMOTE, frame: 'portrait' })
  assert.equal(out.leftOut, 'Left out: Productivity & Collaboration Costs, Home-Office Spend Categories (2026), Top Reasons to Visit the Office. Ask for a second page to include them.')
  for (const v of out.variants) assert.ok(v.previewOps.length <= PLAN_OPERATIONS)
  // the conversation's preview carries it from infographics.create's answer to the reply and the picker
  const record = { content: out.content, frame: { preset: 'portrait' } }
  const body = { planId: 'p1', variant: { variantId: 'A' }, looks: out.variants.map(({ variantId, styleId, layout }) => ({ variantId, styleId, layout })), leftOut: out.leftOut,
    operations: [{ kind: 'update_slate', changes: { infographic: record } }] }
  const picker = infographicPicker([{ method: 'infographics.create', input: { shareId: 'board' }, body }], 'board')
  assert.equal(leftOutLine(picker), out.leftOut)
  const conversation = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(conversation, /data-left-out="">\{leftOutLine\(draft\.picker\)\}/)
  assert.match(read('web/app/imports/ui/components/infographics/InfographicLooks.jsx'), /data-left-out="">\{leftOutLine\(picker\)\}/)
  // infographics.create and infographics.plan say it with their answer (and in their message, for an agent's reply)
  const create = read('web/app/server/actions/infographics/create.mjs')
  assert.match(create, /const told = \[said, unsourced \? noSourceSaid\('drawn', .*\) : '', leftOut, .*\]\.filter\(Boolean\)\.join\(' '\)/)
  assert.match(create, /\.\.\.\(leftOut && \{ leftOut \}\), message: told/)
  assert.match(read('web/app/server/actions/infographics/plan.mjs'), /\.\.\.\(plan\.leftOut && \{ leftOut: plan\.leftOut \}\)/)
})

test('1b: nothing left out, nothing said: no "Left out" line anywhere', async () => {
  const out = await planInfographic({ principal: { userId: 'ana' }, deps: { compileVariants, compile, checkContent, plans: null, ask: async () => { throw new Error('no model') } } }, { content: BILL, frame: 'portrait' })
  assert.equal(out.leftOut, undefined)
  assert.ok(!out.warnings.some((w) => /Left out/.test(w)))
  assert.equal(leftOutWords([]), '')
  const body = { planId: 'p1', variant: { variantId: 'A' }, looks: [{ variantId: 'A' }, { variantId: 'B' }], operations: [{ kind: 'update_slate', changes: { infographic: { content: BILL, frame: { preset: 'portrait' } } } }] }
  const picker = infographicPicker([{ method: 'infographics.create', input: { shareId: 'board' }, body }], 'board')
  assert.equal('leftOut' in picker, false)
  assert.equal(leftOutLine(picker), '')
})

test('1b: a callout and the tails of lists are summed up in plain words, never by their ids', () => {
  const fitted = fitOperations(BIG, compileVariants, BASE, check)
  const said = leftOutWords(fitted.leftOut)
  // the callout has no heading: it is named by what it is; a list cut short says how many and from where
  assert.ok(fitted.leftOut.includes('a side note'), said)
  for (const phrase of fitted.leftOut) assert.match(phrase, /^(a side note|The steps|Years|Who speaks|After the vote|(one \w+|\d+ \w+) from (The steps|Years|Who speaks|After the vote))$/, phrase)
  // the ids that are not also words in a heading never show (aside, voices, more)
  assert.doesNotMatch(said, /\b(aside|voices|more)\b/)
  // a sequence's stages go last: the timeline (not a sequence) goes whole before a process is cut to make room
  assert.equal(said, 'Left out: 5 steps from The steps, Years, 3 steps from Who speaks, a side note, After the vote. Ask for a second page to include them.')
  // a trimmed list in words: counts and nouns
  const trimmed = fitOperations({ ...BILL, sections: [BILL.sections[0], { ...BILL.sections[1], data: { numbered: true, steps: steps(8) } }, { id: 'years', kind: 'timeline', heading: 'Milestones', data: { events: events(9) } }, BILL.sections[2]] }, compileVariants, BASE, check)
  if (trimmed.leftOut.length) for (const phrase of trimmed.leftOut) assert.match(phrase, /^(one (step|event)|\d+ (steps|events)) from (a list of steps|Milestones)$|^(a list of steps|Milestones)$/, phrase)
})

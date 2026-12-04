import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { applyPlanToJSON } from 'slateboxjs/operations'
import 'slateboxjs/workshops/behaviour'
import { validateWorkshop } from 'slateboxjs/workshops/model'

// The course builder's live slate (/courses/new): while a course is built, the left pane shows the course AS the slate
// it compiles to, live and read-only, and follows the conversation. Where each part of the draft sits on the REAL
// compiled course (the real builder with the u05 stand-ins, the real compiler), the framings the presenter flies
// between (lit and dimmed by the presenter's own emphasis), which part the slate follows, the hook showing a revision
// in place, the cards reporting focus, and the wiring: the presenter's read-only mount and the engine's own boards, no
// renderer of its own, Play the course still learn mode, a phone's See the slate.

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const appImport = (name) => import(pathToFileURL(appRequire.resolve(name)).href)
const { JSDOM } = await appImport('jsdom')
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/courses/new', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent', 'InputEvent']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = dom.window.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const dir = '../web/app/imports/ui/components/learn/builder/'
const { default: CourseBuilderTurns } = await import(new URL(dir + 'CourseBuilderTurns.jsx', import.meta.url).href)
const { default: useCourseBuild } = await import(new URL(dir + 'useCourseBuild.jsx', import.meta.url).href)
const live = await import(new URL('../web/app/imports/api/common/learn/course-builder-slate.mjs', import.meta.url).href)
const { previewSlate, previewRootKey } = await import(new URL('../web/app/imports/api/common/learn/course-preview.mjs', import.meta.url).href)
const { emphasis } = await import(new URL('../web/app/imports/ui/components/presentations/livePresenter.mjs', import.meta.url).href)
const { stepTarget } = await import(new URL('../web/app/imports/ui/components/presentations/presentationCamera.mjs', import.meta.url).href)
const { BIG_DRAFT, world } = await import(new URL('./public-builder-fixture.mjs', import.meta.url).href)

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const h = React.createElement
const roots = []
async function render(element) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  roots.push(root)
  await act(async () => { root.render(element) })
  return { host, root, rerender: (next) => act(async () => { root.render(next) }) }
}
after(async () => {
  for (const root of roots) await act(async () => root.unmount())
  dom.window.close()
})

const ann = { kind: 'person', userId: 'ann' }
async function builtCourse() {
  const w = world({ draft: BIG_DRAFT, tiers: { ann: 'member' } })
  const started = await w.builder.start(ann, { topic: 'The race to the Moon' })
  const out = await w.builder.answer(ann, { draftId: started.draftId, audience: 'new', minutes: 15 })
  const preview = await w.builder.preview(ann, { draftId: out.draftId })
  return { w, out, preview }
}
const drawn = (preview, key = previewRootKey(preview.course)) => previewSlate(preview.course.slates.find((s) => s.key === key), { applyPlan: applyPlanToJSON, validate: validateWorkshop })
const inside = (outer, b) => b.x >= outer.x - 1 && b.y >= outer.y - 1 && b.x + b.width <= outer.x + outer.width + 1 && b.y + b.height <= outer.y + outer.height + 1

// ---- where each part sits -------------------------------------------------------------------------------------------

test('every part of a real drafted course has its place on the compiled slate: the overview, each section, the finale', async () => {
  const { out, preview } = await builtCourse()
  const regions = live.sectionRegions(preview.course)
  const root = previewRootKey(preview.course)
  assert.deepEqual(Object.keys(regions).sort(), out.sections.map((s) => s.sectionId).sort(), 'one region per part the author keeps, discards or revises')
  for (const [id, region] of Object.entries(regions)) {
    assert.equal(region.slate, root, `${id} is on the course's one slate`)
    assert.ok(region.box.width > 0 && region.box.height > 0)
  }
  // a section's region is its era frame, and holds every stop of that section on the tour
  const slate = preview.course.slates[0]
  for (const id of ['s1', 's2', 's3']) {
    assert.deepEqual(regions[id].box, slate.frames.find((f) => f.era === id).box)
    for (const step of preview.course.tour.steps.filter((s) => s.era === id)) assert.ok(inside(regions[id].box, step.box), `${step.id} inside ${id}`)
  }
  // the cover and the map are the course's own: no part claims them
  const cover = preview.course.tour.steps.find((s) => s.id === '~overview')
  for (const region of Object.values(regions)) assert.ok(!inside(region.box, cover.box), 'the cover belongs to no part')
  assert.ok(regions.overview.box.x < regions.s1.box.x && regions.s3.box.x < regions.finale.box.x, 'left to right in course order')
})

test('the framings: the whole slate first, then one per part, each lighting its own notes and boards only', async () => {
  const { preview } = await builtCourse()
  const key = previewRootKey(preview.course)
  const { json, boards } = drawn(preview, key)
  const deck = live.builderDeck(preview.course, key, json.nodes)
  assert.equal(deck.version, 5)
  assert.equal(deck.steps[0].lit, 'all')
  assert.deepEqual(deck.steps.slice(1).map((s) => s.part), ['overview', 's1', 's2', 's3', 'finale'])
  const all = live.slateBounds(json.nodes)
  assert.ok(inside(deck.steps[0].box, all), 'the whole slate holds every note')
  const ids = json.nodes.map((n) => String(n.options.id))
  for (const [i, step] of deck.steps.entries()) {
    if (i === 0) continue
    assert.equal(live.framingIndex(deck, step.part), i)
    assert.ok(step.lit.length > 0, `${step.part} lights its notes`)
    // the presenter's own emphasis: the part's notes lit, a note of another part dimmed
    const levels = emphasis(deck, i, ids)
    for (const id of step.lit) assert.equal(levels.get(id), 1)
    const other = deck.steps.find((s, j) => j > 0 && j !== i)
    const away = other.lit.find((id) => !step.lit.includes(id))
    assert.equal(levels.get(away), step.dim, `${away} (in ${other.part}) is dimmed while ${step.part} is shown`)
    // the camera frames the part's box (the presenter's stepTarget, as every presentation step)
    assert.deepEqual(stepTarget(step).bbox, step.box)
  }
  assert.equal(live.framingIndex(deck, null), 0)
  assert.equal(live.framingIndex(deck, 'nope'), 0)
  // each board is lit in exactly one part's framing, every board on the whole slate
  assert.equal(live.boardsIn(deck, 0, boards).size, boards.length)
  for (const b of boards) {
    const lit = deck.steps.slice(1).filter((s, j) => live.boardsIn(deck, j + 1, boards).has(String(b.id)))
    assert.equal(lit.length, 1, `${b.id} sits in one part`)
    assert.ok(b.stepId.startsWith(lit[0].part === 'overview' ? 'overview' : lit[0].part), `${b.id} lit with ${lit[0].part}`)
  }
})

test('the slate follows the conversation: discard takes a part off it, a revision is shown in place', async () => {
  const { w, out, preview } = await builtCourse()
  const kept = await w.builder.keep(ann, { draftId: out.draftId, sectionId: 's1' })
  assert.equal(live.touchedSection(out, kept), 's1')
  const revised = await w.builder.revise(ann, { draftId: out.draftId, sectionId: 's1', message: 'Make the opening chapter shorter.' })
  assert.equal(live.touchedSection(kept, revised), 's1')
  assert.equal(live.touchedSection(revised, revised), null)
  const inPlace = await w.builder.preview(ann, { draftId: out.draftId, sectionId: 's1' })
  assert.equal(inPlace.pending, true)
  assert.ok(live.sectionRegions(inPlace.course).s1, 'the revised part has its place on the slate')
  // the chips name the change by its new title
  const chips = live.regionChips(revised, live.sectionRegions(inPlace.course))
  assert.equal(chips[0].id, null)
  assert.equal(chips.find((c) => c.id === 's1').label, revised.sections.find((s) => s.sectionId === 's1').pending.title)
  await w.builder.discard(ann, { draftId: out.draftId, sectionId: 's1' })
  const gone = await w.builder.discard(ann, { draftId: out.draftId, sectionId: 's2' })
  const after = await w.builder.preview(ann, { draftId: out.draftId })
  const regions = live.sectionRegions(after.course)
  assert.equal(regions.s2, undefined, 'a discarded part is not on the slate')
  assert.ok(after.course.tour.steps.length < preview.course.tour.steps.length)
  assert.deepEqual(live.regionChips(gone, regions).map((c) => c.id), [null, 'overview', 's1', 's3', 'finale'])
  // focus on a discarded part falls through to the next thing the slate follows
  assert.equal(live.liveFocus({ hovered: 's2', touched: 's3', regions }), 's3')
  assert.equal(live.liveFocus({ hovered: 's2', regions }), null)
})

test('liveFocus: the card pointed at, then the part being revised, the change on the slate, the part last changed, the part arriving', () => {
  const regions = { overview: {}, s1: {}, s2: {}, s3: {}, finale: {} }
  assert.equal(live.liveFocus({ hovered: 's3', target: 's1', previewing: 's2', touched: 'finale', arriving: 'overview', regions }), 's3')
  assert.equal(live.liveFocus({ target: 's1', previewing: 's2', touched: 'finale', arriving: 'overview', regions }), 's1')
  assert.equal(live.liveFocus({ previewing: 's2', touched: 'finale', arriving: 'overview', regions }), 's2')
  assert.equal(live.liveFocus({ touched: 'finale', arriving: 'overview', regions }), 'finale')
  assert.equal(live.liveFocus({ arriving: 'overview', regions }), 'overview')
  assert.equal(live.liveFocus({ regions }), null)
  const draft = { stage: 'ready', sections: [{ sectionId: 'overview' }, { sectionId: 's1' }, { sectionId: 's2' }] }
  assert.equal(live.arrivingSection(draft, 0), null)
  assert.equal(live.arrivingSection(draft, 2), 's1')
  assert.equal(live.arrivingSection(draft, Infinity), 's2')
  assert.equal(live.arrivingSection({ stage: 'working' }, 2), null)
})

test('a course split over slates: the slate shown is the one that holds the focused part', () => {
  const box = (x) => ({ x, y: 0, width: 100, height: 80 })
  const course = {
    slates: [
      { key: 'top', up: null, frames: [{ era: 'opening', note: 'overview-1__frame', box: box(0) }, { era: 'opening', note: 'finale__frame', box: box(300) }] },
      { key: 'era-s1', up: 'top', frames: [{ era: 's1', note: 's1-1__frame', box: box(0) }] },
    ],
    tour: { steps: [] },
  }
  assert.equal(live.liveSlateKey(course, null), 'top')
  assert.equal(live.liveSlateKey(course, 's1'), 'era-s1')
  assert.equal(live.liveSlateKey(course, 'finale'), 'top')
  assert.deepEqual(live.regionChips({ sections: [{ sectionId: 'overview', title: 'Overview' }, { sectionId: 's1', title: 'A' }, { sectionId: 'finale', title: 'Finale' }] }, live.sectionRegions(course), 'top').map((c) => c.id), [null, 'overview', 'finale'])
  const deck = live.builderDeck(course, 'era-s1', [])
  assert.deepEqual(deck.steps.map((s) => s.part), [null, 's1'])
})

// ---- the page's state and the cards -------------------------------------------------------------------------------

test('useCourseBuild: a revision is shown on the slate in place; keeping or discarding it shows the course as it stands', async () => {
  const calls = []
  const section = { sectionId: 's1', title: 'A', status: 'proposed', steps: [], versions: 1 }
  const readyDraft = { draftId: 'b1', stage: 'ready', topic: 'Moon', title: 'T', sections: [section, { sectionId: 's2', title: 'B', status: 'proposed', steps: [], versions: 1 }], budget: { canGenerate: true }, quality: { ok: true, items: [] } }
  const revised = { ...readyDraft, sections: [{ ...section, pending: { title: 'A2', steps: [] }, versions: 2 }, readyDraft.sections[1]] }
  const answers = {
    'courses.build.start': { draftId: 'b1', stage: 'interview', topic: 'Moon', chips: { audience: [], minutes: [] }, sections: [] },
    'courses.build.answer': readyDraft,
    'courses.build.revise': revised,
    'courses.build.discard': { ...readyDraft, sections: [{ ...section, versions: 2 }, { ...readyDraft.sections[1], status: 'discarded' }] },
    'courses.build.keep': { ...readyDraft, sections: [{ ...section, status: 'kept', versions: 2 }, readyDraft.sections[1]] },
  }
  let api = null
  function Probe() {
    api = useCourseBuild({
      call: async (m, i) => {
        calls.push([m, i])
        if (m === 'courses.build.preview') return { draftId: 'b1', sectionId: i.sectionId || null, pending: Boolean(i.sectionId), course: { slates: [], tour: { steps: [] } }, eras: [], slates: { slates: 1, stops: 1, boards: 0 } }
        return structuredClone(answers[m])
      },
      initialTopic: 'Moon', reducedMotion: true,
    })
    return null
  }
  await render(h(Probe))
  const previews = () => calls.filter(([m]) => m === 'courses.build.preview').map(([, i]) => i.sectionId || null)
  const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 10)) })
  await act(async () => { await api.send() })
  await act(async () => { await api.send() })
  await tick()
  assert.deepEqual(previews(), [null], 'the course as it stands')
  assert.equal(api.touched, null)
  await act(async () => { await api.act('revise', 's1') })
  await act(async () => { api.setValue('Shorter, please.') })
  await act(async () => { await api.send() })
  await tick()
  assert.equal(api.touched, 's1', 'the slate follows the part just revised')
  assert.deepEqual(previews(), [null, 's1'], 'the revision waits on the slate, in place')
  assert.equal(api.previewing, 's1')
  await act(async () => { await api.act('keepChange', 's1') })
  await tick()
  assert.deepEqual(previews(), [null, 's1', null], 'kept: the course as it stands again')
  assert.equal(api.previewing, null)
  await act(async () => { await api.act('discard', 's2') })
  await tick()
  assert.equal(api.touched, 's2')
  assert.deepEqual(previews(), [null, 's1', null, null])
  await act(async () => { api.reset() })
  assert.equal(api.touched, null)
})

test('a part\'s card says when the author points at it or tabs into it, and when they leave', async () => {
  const draft = { draftId: 'b1', stage: 'ready', topic: 'Moon', title: 'T', budget: { canGenerate: true }, quality: { ok: true, items: [] },
    sections: [{ sectionId: 's1', title: 'A', status: 'proposed', steps: [], versions: 1 }, { sectionId: 's2', title: 'B', status: 'kept', steps: [], versions: 1 }] }
  const seen = []
  const { host } = await render(h(CourseBuilderTurns, { draft, shown: 2, onAction: () => {}, onFix: () => {}, onFocusSection: (id) => seen.push(id) }))
  const card = host.querySelector('[data-builder-section="s2"]')
  await act(async () => { card.dispatchEvent(new dom.window.Event('pointerover', { bubbles: true })) })
  await act(async () => { card.dispatchEvent(new dom.window.Event('pointerenter', { bubbles: false })) })
  const button = card.querySelector('[data-section-action]')
  await act(async () => { button.focus() })
  await act(async () => { button.blur() })
  assert.ok(seen.includes('s2'), 'pointing at or tabbing into the card names its part')
  assert.equal(seen.at(-1), null, 'leaving it lets the slate go back')
  // without a listener the cards still render (the preview player's page, tests)
  const plain = await render(h(CourseBuilderTurns, { draft, shown: 2, onAction: () => {}, onFix: () => {} }))
  assert.equal(plain.host.querySelectorAll('[data-builder-section]').length, 2)
})

// ---- wiring -------------------------------------------------------------------------------------------------------------

test('the live slate is the presenter\'s read-only mount of the compiled slates with the engine\'s own boards; Play is still learn mode', () => {
  const slate = read('web/app/imports/ui/components/learn/builder/CourseLiveSlate.jsx')
  assert.match(slate, /import \{ mountLiveDeck \} from '\.\.\/\.\.\/presentations\/livePresenter\.mjs'/, 'mounted the way the presenter mounts a slate')
  assert.match(slate, /mountLiveDeck\(\{ host: layer, Slatebox, slateJSON: json, deck, reduced/)
  assert.doesNotMatch(slate, /mode: 'learn'/, 'present mode: read-only, nothing to answer')
  assert.match(slate, /previewSlate\(slate, \{ applyPlan: applyPlanToJSON/, 'the compiled slate, drawn by the engine\'s applier')
  assert.match(slate, /model\.attachWorkshop\(ctl\.slate, [^)]*\{\s*readOnly: true, controls: 'off'/, 'every board native and read-only')
  assert.doesNotMatch(slate, /onChange:/, 'no board takes an answer here')
  assert.match(slate, /builderDeck\(course, slateKey, json\.nodes\)/)
  assert.match(slate, /ctl\.goTo\(index/, 'the presenter\'s camera flies between framings')
  for (const file of [slate, read('web/app/imports/ui/pages/CourseBuilder.jsx')]) assert.doesNotMatch(file, /PlayerSteps|CoursePlayerView|<svg/, 'no renderer of its own')
  const page = read('web/app/imports/ui/pages/CourseBuilder.jsx')
  assert.match(page, /const CourseLiveSlate = lazy\(\(\) => import\('\.\.\/components\/learn\/builder\/CourseLiveSlate'\)\)/)
  assert.match(page, /if \(preview && playing\) pane = 'play'/)
  assert.match(page, /pane === 'play' && \([\s\S]{0,200}<CoursePreviewPlayer /, 'Play the course enters the learn-mode preview')
  assert.match(page, /onClick=\{\(\) => setPlaying\(true\)\} data-builder-play=""/)
  assert.match(page, /pane === 'live' && \([\s\S]{0,200}<CourseLiveSlate key=\{preview\.draftId\} preview=\{preview\} focus=\{shownFocus\}/, 'the live slate, kept mounted across draft versions')
  assert.match(page, /const live = Boolean\(preview\) && !playing && \(!phone \|\| seeSlate\)/, 'a phone keeps the compact pane until See the slate')
  assert.match(page, /data-builder-see-slate=""[^>]*>\{LIVE_WORDS\.see\}/)
  assert.match(page, /onFocusSection=\{setHovered\}/)
  assert.match(page, /liveFocus\(\{ hovered, target: mode\.mode === 'revise' \? mode\.sectionId : null, previewing: build\.previewing, touched: build\.touched, arriving, regions \}\)/)
  assert.equal(live.LIVE_WORDS.see, 'See the slate')
})

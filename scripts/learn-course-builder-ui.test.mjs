import { layOnPhone } from '../web/app/imports/api/common/learn/course-phone-play.mjs'
import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { applyPlanToJSON } from 'slateboxjs/operations'
import 'slateboxjs/workshops/behaviour'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { none } from './dom-assert.mjs'

// The public course builder page (public courses u07): /courses/new. The page's words and controls
// (course-builder-ui.mjs), the preview's slates drawn in the browser exactly as the publisher stores them and the
// course player reads them back (course-preview.mjs), the conversation's turns, the publish dialog and the page's
// state (useCourseBuild) rendered for real in jsdom (the pay sheet's render hooks), and the wiring: the route, noindex,
// a guest made on the first send, the preview's answers through courses.build.try. A course IS a slate: the preview
// is compileCourse()'s slates in the presenter's learn mode; there is no other renderer.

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
const { default: CoursePublishDialog } = await import(new URL(dir + 'CoursePublishDialog.jsx', import.meta.url).href)
const { default: useCourseBuild } = await import(new URL(dir + 'useCourseBuild.jsx', import.meta.url).href)
const ui = await import(new URL('../web/app/imports/api/common/learn/course-builder-ui.mjs', import.meta.url).href)
const { previewSlate, previewRootKey } = await import(new URL('../web/app/imports/api/common/learn/course-preview.mjs', import.meta.url).href)
const { courseSlateDoc } = await import(new URL('../web/app/server/learn/course-publish.mjs', import.meta.url).href)
const { courseSlateBoards, courseSlateCopy } = await import(new URL('../web/app/server/methods/presentationStepSlateRead.mjs', import.meta.url).href)
const { BIG_DRAFT, guest, world, ready } = await import(new URL('./public-builder-fixture.mjs', import.meta.url).href)

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const h = React.createElement
const roots = []
async function render(element) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  roots.push(root)
  await act(async () => { root.render(element) })
  return { host, root, rerender: (next) => act(async () => { root.render(next) }), unmount: async () => { roots.splice(roots.indexOf(root), 1); await act(async () => root.unmount()) } }
}
const click = async (el) => { await act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })) }) }
const typeInto = async (el, value) => {
  const proto = el.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
    el.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
}
const texts = (host, sel) => [...host.querySelectorAll(sel)].map((n) => n.textContent.trim())
after(async () => {
  for (const root of roots) await act(async () => root.unmount())
  // MUI's transitions and jsdom's timers would keep the process alive
  dom.window.close()
})

// A drafted course as the server reports it, from the real builder with the u05 stand-ins.
async function builtDraft(draft = BIG_DRAFT) {
  const w = world({ draft, tiers: { ann: 'member' } })
  const ann = { kind: 'person', userId: 'ann' }
  const started = await w.builder.start(ann, { topic: 'The race to the Moon' })
  const out = await w.builder.answer(ann, { draftId: started.draftId, audience: 'new', minutes: 15 })
  return { w, ann, out }
}

// ---- the words and controls ------------------------------------------------------------------------------------------

test('a link\'s topic is one line of plain words, at most 200 characters', () => {
  assert.equal(ui.topicFromQuery('?topic=how%20vaccines%0Awere%20invented'), 'how vaccines were invented')
  assert.equal(ui.topicFromQuery('?topic=' + 'a'.repeat(300)).length, 200)
  assert.equal(ui.topicFromQuery(''), '')
  assert.equal(ui.topicFromQuery('?other=1'), '')
})

test('a part offers only the buttons that work: keep and discard by its state, revise only with agent time left', () => {
  const budget = { canGenerate: true, revisionsLeft: 3 }
  assert.deepEqual(ui.sectionActions({ status: 'proposed' }, budget), ['keep', 'discard', 'revise'])
  assert.deepEqual(ui.sectionActions({ status: 'kept' }, budget), ['discard', 'revise'])
  assert.deepEqual(ui.sectionActions({ status: 'discarded' }, budget), ['bringBack'])
  assert.deepEqual(ui.sectionActions({ status: 'proposed', pending: { title: 'x', steps: [] } }, budget), ['keepChange', 'discardChange', 'showChange'])
  assert.deepEqual(ui.sectionActions({ status: 'proposed' }, { canGenerate: false }), ['keep', 'discard'], 'no Revise once the agent time is used up')
  assert.deepEqual(ui.sectionActions({ status: 'proposed' }, { canGenerate: true, revisionsLeft: 0 }), ['keep', 'discard'], 'no Revise once the revisions are used up')
  assert.deepEqual(ui.sectionActions({ status: 'proposed' }, null), ['keep', 'discard'])
})

test('the checklist shows Fix this only where it works now; Publish waits for every error item', () => {
  const quality = { ok: false, items: [
    { id: 'exhibits', label: 'At least 4 exhibits', pass: false, severity: 'error', fixHint: 'Add 1 more', fix: { action: 'revise', sectionId: 's1', message: 'Add 1 more' } },
    { id: 'finale', label: 'Ends with a finale', pass: false, severity: 'error', fix: { action: 'keep', sectionId: 'finale' } },
    { id: 'sections', label: 'At least 3 sections', pass: false, severity: 'error', fixHint: 'Split it' },
    { id: 'schema', label: 'Format', pass: true, severity: 'error' },
  ] }
  const live = ui.checklistView(quality, { canGenerate: true })
  assert.deepEqual(live.items.map((i) => [i.id, i.fix?.action ?? null]), [['exhibits', 'revise'], ['finale', 'keep'], ['sections', null], ['schema', null]])
  assert.equal(live.ok, false)
  const spent = ui.checklistView(quality, { canGenerate: false })
  assert.deepEqual(spent.items.map((i) => i.fix?.action ?? null), [null, 'keep', null, null], 'keeping a part needs no agent time; a revise does')
  assert.equal(ui.checklistView({ ok: true, items: [{ id: 'dup', label: 'Not a near copy', pass: false, severity: 'warn' }] }, null).ok, true, 'a warning does not hold Publish')
})

test('the message box: a topic, then the angle, held while the agent works, then a revise of the part picked', () => {
  assert.equal(ui.composerMode(null).mode, 'topic')
  assert.equal(ui.composerMode({ stage: 'declined' }).mode, 'topic')
  assert.equal(ui.composerMode({ stage: 'interview' }).mode, 'angle')
  assert.equal(ui.composerMode({ stage: 'working' }).mode, 'held')
  const draft = { stage: 'ready', sections: [{ sectionId: 's1', title: 'The start' }] }
  assert.equal(ui.composerMode(draft).mode, 'idle')
  const revise = ui.composerMode(draft, 's1')
  assert.equal(revise.mode, 'revise')
  assert.match(revise.placeholder, /The start/)
  assert.equal(revise.maxLength, 600)
})

test('the publish choices are checked before anything is sent; public is the default', () => {
  assert.deepEqual(ui.publishInput({ draftId: 'd', topic: 'history', guest: true }).errors, { authorName: 'Add the name people see as the author. No email needed.' })
  const ok = ui.publishInput({ draftId: 'd', authorName: '  Sam  the baker ', topic: 'history', tags: 'Space, apollo, space', guest: true })
  assert.deepEqual(ok, { ok: true, errors: {}, input: { draftId: 'd', topic: 'history', authorName: 'Sam the baker', tags: ['space', 'apollo'], visibility: 'public' } })
  assert.equal(ui.publishInput({ draftId: 'd', authorName: 'A', topic: 'history', unlisted: true }).input.visibility, 'unlisted')
  assert.ok(ui.publishInput({ draftId: 'd', authorName: 'A', topic: 'nope' }).errors.topic)
  assert.ok(ui.publishInput({ draftId: 'd', authorName: 'A', topic: 'history', tags: 'a,b,c,d,e,f' }).errors.tags)
  assert.equal(ui.publishInput({ draftId: 'd', topic: 'history' }).ok, true, 'a signed-in person may leave the name to their account')
})

test('a busy day and a used-up limit are said in the server\'s own words', () => {
  assert.deepEqual(ui.refusalWords({ error: 'course_busy', reason: 'Course building is busy today, try tomorrow.' }), { text: 'Course building is busy today, try tomorrow.', busy: true })
  assert.equal(ui.refusalWords({ error: 'course_builds', reason: 'You have started today\'s 2 course builds.' }).text, 'You have started today\'s 2 course builds.')
  assert.equal(ui.refusalWords({ error: 'weird', reason: 'x'.repeat(400) }).text, 'That did not go through. Try again.')
  assert.equal(ui.budgetLine({ canGenerate: false }).tone, 'warn')
  assert.equal(ui.budgetLine({ canGenerate: true, words: 'About 6 more changes left.' }).text, 'About 6 more changes left.')
})

test('the page\'s words are plain, US spelling, and say agent rather than AI', () => {
  const all = Object.values(ui.BUILDER_WORDS).map((w) => (typeof w === 'function' ? w('X') : w)).concat(Object.values(ui.WORKING_WORDS)).join(' ')
  assert.doesNotMatch(all, /\bAI\b/)
  assert.doesNotMatch(all, /colour|organis|behaviour|favourite|centre\b/i)
  for (const file of ['CourseBuilderTurns.jsx', 'CoursePublishDialog.jsx', 'CoursePreviewPlayer.jsx']) assert.doesNotMatch(read('web/app/imports/ui/components/learn/builder/' + file).replace(/\/\/.*$/gm, ''), /['">]\s*[^'"<]*\bAI\b/, file)
  assert.equal(ui.sectionSummary({ steps: [{ kind: 'chapter' }, { kind: 'exhibit' }, { kind: 'exhibit' }, { kind: 'poll' }], questions: 3 }), '1 chapter, 2 moments, 1 poll and a check of 3 questions')
})

// ---- the preview: the slates the course is published as ---------------------------------------------------------------

test('the preview draws each compiled slate exactly as the publisher stores it and the course player reads it back', async () => {
  const { w, ann, out } = await builtDraft()
  const preview = await w.builder.preview(ann, { draftId: out.draftId })
  assert.ok(preview.eras.length >= 2 && preview.eras.every((e) => e.palette?.bg), 'the eras come with the preview, for the course bar')
  assert.ok(previewRootKey(preview.course))
  for (const slate of preview.course.slates) {
    const drawn = previewSlate(slate, { applyPlan: applyPlanToJSON, validate: validateWorkshop })
    const doc = courseSlateDoc(slate, { ids: { slateId: 'crs1', shareId: 'sh1' }, itemId: 'i', version: 1, now: new Date(0), applyPlan: applyPlanToJSON, validate: validateWorkshop })
    assert.deepEqual(drawn.json.nodes, JSON.parse(courseSlateCopy(doc)).nodes, `${slate.key}: the same notes`)
    assert.deepEqual(drawn.boards, courseSlateBoards(doc), `${slate.key}: the same boards`)
    assert.ok(drawn.json.nodes.every((n) => n.options?.isLocked || n.options?.locked || JSON.stringify(n).includes('"locked":true')), 'every note is locked')
  }
  const boards = preview.course.slates.flatMap((s) => s.boards)
  assert.ok(boards.length >= 6, 'every poll, prediction and check is a smart component board')
  assert.deepEqual(Object.keys(preview.course).sort(), ['courseId', 'slates', 'stats', 'tour', 'v'], 'no keys or releases in the preview')
  assert.equal(JSON.stringify(preview.course).includes('Twelve people, from 1969 to 1972'), false, 'no reveal in the preview')
})

test('on a phone the preview plays the phone column, as the course does for a learner', async () => {
  const { w, ann, out } = await builtDraft()
  const { course } = await w.builder.preview(ann, { draftId: out.draftId })
  let moved = 0
  for (const slate of course.slates) {
    const drawn = previewSlate(slate, { applyPlan: applyPlanToJSON, validate: validateWorkshop })
    const steps = course.tour.steps.map((step) => ({ ...step })), laid = layOnPhone(drawn, steps)
    assert.equal(laid.json.nodes.length, drawn.json.nodes.length)
    for (const board of drawn.boards) {
      const at = steps.findIndex((step) => step.id === board.stepId)
      if (!board.phone?.stops?.[board.stepId]) continue
      moved += 1
      assert.equal(steps[at].phone, true, `${board.stepId}: framed as a phone's stop`)
      assert.ok(steps[at].box.width < course.tour.steps[at].box.width, `${board.stepId}: narrower than a computer's`)
      assert.deepEqual(laid.boards.find((one) => one.id === board.id).origin, board.phone.origin)
    }
  }
  assert.ok(moved >= 4, String(moved))
  const at = (file) => readFileSync(new URL(`../web/app/imports/ui/components/learn/${file}`, import.meta.url), 'utf8')
  for (const file of ['CourseSlatePlayer.jsx', 'builder/CoursePreviewPlayer.jsx']) {
    assert.match(at(file), /const phone = playsPhone\(host\.clientWidth/)
    assert.match(at(file), /layOnPhone\((?:drawn|\{ json, boards \}), deck\.steps\)/)
  }
})

// ---- the conversation, rendered -----------------------------------------------------------------------------------------

test('the interview: chips that toggle, and Just build it', async () => {
  const picks = []
  let skipped = 0
  const draft = { draftId: 'b1', stage: 'interview', topic: 'The race to the Moon', chips: { audience: [{ id: 'new', label: 'New to it' }, { id: 'some', label: 'Some background' }], minutes: [{ id: 10, label: '10 minutes' }, { id: 15, label: '15 minutes' }], skip: 'Just build it' }, sections: [] }
  const { host, rerender } = await render(h(CourseBuilderTurns, { draft, picks: {}, onPick: (n, v) => picks.push([n, v]), onSkip: () => { skipped += 1 } }))
  assert.match(host.textContent, /The race to the Moon/)
  await click(host.querySelector('[data-pick="audience:some"]'))
  assert.deepEqual(picks, [['audience', 'some']])
  await rerender(h(CourseBuilderTurns, { draft, picks: { audience: 'some' }, onPick: (n, v) => picks.push([n, v]), onSkip: () => { skipped += 1 } }))
  assert.equal(host.querySelector('[data-pick="audience:some"]').getAttribute('aria-pressed'), 'true')
  await click(host.querySelector('[data-pick="audience:some"]'))
  assert.deepEqual(picks.at(-1), ['audience', null], 'a second press unpicks it')
  await click(host.querySelector('[data-builder-skip]'))
  assert.equal(skipped, 1)
})

test('a picked chip stays readable while the agent works (WCAG AA), and screen reader words take no room', async () => {
  // TEST, small train 5: once picked, the chips were disabled while the build ran and faded to 38% opacity (white on a
  // pale green, under 2:1). A picked chip keeps its full colors; its colors are the theme's primary on its contrast text.
  const draft = { draftId: 'b1', stage: 'interview', topic: 'The race to the Moon', chips: { audience: [{ id: 'new', label: 'New to it' }, { id: 'some', label: 'Some background' }], minutes: [], skip: 'Just build it' }, sections: [] }
  const { host } = await render(h(CourseBuilderTurns, { draft, picks: { audience: 'some' }, busy: true, onPick() {}, onSkip() {} }))
  const chip = host.querySelector('[data-pick="audience:some"]')
  assert.ok(chip.classList.contains('Mui-disabled'), 'disabled while the agent works')
  // emotion's rules, whether written into style tags or inserted into their sheets
  const css = [...document.querySelectorAll('style')].map((el) => el.textContent).join('\n') + [...document.styleSheets].flatMap((sheet) => { try { return [...sheet.cssRules].map((r) => r.cssText) } catch { return [] } }).join('\n').replace(/\s+/g, '').replace(/;\}/g, '}')
  const own = [...chip.classList].filter((name) => name.startsWith('css-'))
  const rule = own.flatMap((name) => [...css.matchAll(new RegExp(`\\.${name}\\.Mui-disabled\\{([^}]*)\\}`, 'g'))].map((m) => m[1])).join(';')
  assert.ok(rule && /opacity:1/.test(rule), `the picked chip keeps full opacity when disabled: ${rule}`)
  const { contrastRatio } = await import(new URL('../web/app/imports/api/common/learn/course-script.mjs', import.meta.url).href)
  const themes = read('web/app/imports/ui/common/muiThemes.js')
  const primaries = [...themes.matchAll(/primary: \{ main: '(#[0-9a-f]{6})'.*?contrastText: '(#[0-9a-f]{6})'/g)].map((m) => [m[1], m[2]])
  assert.equal(primaries.length, 2, 'the light and the dark theme')
  for (const [bg, fg] of primaries) assert.ok(contrastRatio(fg, bg) >= 4.5, `${fg} on ${bg}: ${contrastRatio(fg, bg).toFixed(2)}`)
  // screen-reader-only words are 1px (in sx a width of 1 is 100%: as wide as the panel, at the text's indent, which let
  // the page scroll about 105px sideways)
  const source = read('web/app/imports/ui/components/learn/builder/CourseBuilderTurns.jsx')
  assert.doesNotMatch(source, /position: 'absolute', width: 1, height: 1/)
  assert.match(source, /const srOnly = \{ position: 'absolute', width: '1px', height: '1px'/)
  const page = read('web/app/imports/ui/pages/CourseBuilder.jsx')
  assert.match(page, /data-course-builder="" sx=\{\{[^}]*overflow: 'hidden'/, 'nothing inside widens the main area')
  // after a resize the live slate frames the part it shows again at the new size (it stayed cut at the pane's edge)
  assert.match(read('web/app/imports/ui/components/learn/builder/CourseLiveSlate.jsx'), /new ResizeObserver\([\s\S]*ctl\.resize\?\.\(\)[\s\S]*ctl\.goTo\?\.\(now\.index \?\? 0, \{ instant: true \}\)/)
})

test('the drafted parts arrive one by one as suggestions, each with only the buttons that work', async () => {
  const { out } = await builtDraft()
  const actions = []
  const props = { draft: out, picks: {}, onAction: (a, s) => actions.push([a, s]), onFix() {}, onPublish() {} }
  const { host, rerender } = await render(h(CourseBuilderTurns, { ...props, shown: 1 }))
  assert.equal(host.querySelectorAll('[data-builder-suggestion]').length, 1)
  none(host.querySelector('[data-builder-checklist]'), 'the checklist comes once every part is in')
  await rerender(h(CourseBuilderTurns, { ...props, shown: Infinity }))
  assert.equal(host.querySelectorAll('[data-builder-suggestion]').length, out.sections.length)
  const s1 = host.querySelector('[data-builder-section="s1"]')
  assert.deepEqual([...s1.querySelectorAll('[data-section-action]')].map((b) => b.getAttribute('data-section-action')), ['keep', 'discard', 'revise'])
  await click(s1.querySelector('[data-section-action="revise"]'))
  assert.deepEqual(actions, [['revise', 's1']])
  assert.ok(host.querySelector('[data-builder-checklist]'))
  assert.ok(host.querySelector('[data-builder-publish]'), 'a course that passes every item can be published')
  assert.equal(host.querySelectorAll('[data-fix]').length, 0, 'nothing failing, nothing to fix')
})

// Changed 2026-12-05 with the owner's rule "we should make their work better in conversation, but not just refuse to
// build it": this test asserted no Publish until every item passes. The draft here misses only the catalog's bar (its
// exhibits), so it now publishes link only (and asking for the catalog sends it to review); Fix this still fixes it,
// and the coaching offers its improvements in the conversation.
test('a failing checklist item has Fix this, which fixes it; under the catalog bar Publish still shares it, and Slatebox offers to improve it', async () => {
  const w = world()
  const out = await ready(w)
  const fixes = []
  let improved = 0
  const { host } = await render(h(CourseBuilderTurns, { draft: out, onFix: (f) => fixes.push(f), onAction() {}, onPublish() {}, onImprove: () => { improved += 1 } }))
  assert.equal(out.quality.meetsBar, false)
  assert.ok(host.querySelector('[data-builder-publish]'), 'under the bar it can still be published, link only')
  assert.equal(host.querySelector('[data-checklist-state]').getAttribute('data-checklist-state'), 'share')
  assert.match(host.textContent, /share it with your team by link/)
  assert.doesNotMatch(host.textContent, /Publish opens once every item passes/)
  const coaching = host.querySelector('[data-builder-coaching]')
  assert.ok(coaching, 'Slatebox says how it did')
  assert.equal(coaching.getAttribute('data-builder-coaching'), 'below')
  assert.doesNotMatch(coaching.textContent, /\d\.\d|\bout of 5\b|\/\s*5\b|\baverage\b|\bscored?\b/i, 'no raw scores')
  if (out.coaching.suggestions.length) {
    assert.equal(coaching.querySelectorAll('[data-coaching-suggestion]').length, out.coaching.suggestions.length)
    await click(host.querySelector('[data-builder-improve]'))
    assert.equal(improved, 1, 'a yes makes the changes')
  }
  const fix = host.querySelector('[data-fix="exhibits"]')
  assert.ok(fix)
  none(host.querySelector('[data-fix="sections"]'), 'no Fix this where the builder cannot fix it')
  await click(fix)
  assert.equal(fixes[0].action, 'revise')
  assert.match(fixes[0].message, /exhibit/)
})

test('the agent at work says what it is doing; a declined topic says why in one sentence', async () => {
  const { host, rerender } = await render(h(CourseBuilderTurns, { draft: { draftId: 'b1', stage: 'working', working: 'research', topic: 'Moon' } }))
  assert.match(host.textContent, /Researching the topic and checking each source/)
  assert.ok(host.querySelector('[data-chat-thinking]'))
  await rerender(h(CourseBuilderTurns, { draft: { draftId: null, stage: 'declined', message: 'Slatebox builds courses that teach a topic.', topic: 'write my essay' } }))
  assert.match(host.querySelector('[data-builder-declined]').textContent, /teach a topic/)
})

// ---- publishing -------------------------------------------------------------------------------------------------------

test('the publish dialog: a guest names themselves, picks a topic, may keep it to people with the link', async () => {
  const sent = []
  let done = null
  const { host } = await render(h(CoursePublishDialog, { open: true, draftId: 'b1', title: 'The race to the Moon', guest: true, onPublish: async (input) => { sent.push(input); return { url: 'https://app.example/library/race', status: 'published' } }, onClose() {}, onDone: (o) => { done = o } }))
  const form = document.querySelector('[data-publish-dialog]')
  assert.ok(form, 'the dialog is open')
  await act(async () => { form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })) })
  assert.equal(sent.length, 0, 'nothing is sent without a name and a topic')
  assert.match(document.body.textContent, /No email needed/)
  await typeInto(document.querySelector('[data-field="authorName"]'), 'Sam the baker')
  await typeInto(document.querySelector('[data-field="tags"]'), 'space, apollo')
  // the topic: MUI's select opens on a press and takes the option clicked
  const combo = document.querySelector('[data-publish-dialog] [role="combobox"]')
  await act(async () => { combo.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true, button: 0 })) })
  await click(document.querySelector('li[data-value="history"]'))
  await click(document.querySelector('[data-field="unlisted"]'))
  await act(async () => { form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })) })
  assert.deepEqual(sent, [{ draftId: 'b1', topic: 'history', authorName: 'Sam the baker', tags: ['space', 'apollo'], visibility: 'unlisted' }])
  assert.deepEqual(done, { url: 'https://app.example/library/race', status: 'published', visibility: 'unlisted' })
  void host
})

test('the publish dialog never says "public" for a course whose credits go to review: it says review, and that the link already works', async () => {
  // a TEST walk (2026-12-06): a guest's course from someone's post was "public" in the dialog, then "in review" after
  assert.equal(ui.publishListing({ creditCheck: 'posts', guest: true }).state, 'review')
  assert.equal(ui.publishListing({ creditCheck: 'always' }).state, 'review')
  assert.equal(ui.publishListing({ creditCheck: 'posts' }).state, 'maybe')
  assert.equal(ui.publishListing({ creditCheck: 'names', guest: true }).state, 'maybe')
  assert.equal(ui.publishListing({ belowBar: true, creditCheck: 'always' }).state, 'below')
  assert.equal(ui.publishListing({}).state, 'public')
  for (const state of ['review', 'posts', 'names']) {
    assert.match(ui.PUBLISH_LISTING_WORDS[state], /review for the public catalog/)
    assert.match(ui.PUBLISH_LISTING_WORDS[state], /Anyone with the link can already open it/)
    assert.doesNotMatch(ui.PUBLISH_LISTING_WORDS[state], /is public/)
  }
  const cases = [
    [{ guest: true, creditCheck: 'posts' }, 'review'],
    [{ guest: false, defaultName: 'Ann Baker', creditCheck: 'always' }, 'review'],
    [{ guest: false, defaultName: 'Ann Baker', creditCheck: 'posts' }, 'maybe'],
    [{ guest: false, defaultName: 'Ann Baker' }, 'public'],
  ]
  for (const [props, state] of cases) {
    const shown = await render(h(CoursePublishDialog, { open: true, draftId: 'b1', title: 'From a post', onPublish: async () => ({}), onClose() {}, ...props }))
    const bars = document.querySelectorAll('[data-publish-listing]')
    const bar = bars[bars.length - 1]
    assert.equal(bar.getAttribute('data-publish-listing'), state, JSON.stringify(props))
    if (state === 'public') assert.match(bar.textContent, /Your course is public/)
    else {
      assert.doesNotMatch(bar.textContent, /Your course is public/)
      assert.match(bar.textContent, /in review for the public catalog|goes to review for the public catalog/)
      assert.match(bar.textContent, /Anyone with the link can already open it/)
    }
    await shown.unmount()
  }
  // the builder page hands the dialog what the server's view says about the credits
  assert.match(read('web/app/imports/ui/pages/CourseBuilder.jsx'), /<CoursePublishDialog[^>]*creditCheck=\{draft\?\.creditCheck \|\| null\}/)
})

test('the publish dialog says what stops a publish in the server\'s words, on the field it is about', async () => {
  const refusals = [
    Object.assign(new Error('x'), { error: 'author_name', reason: 'Your author name can\'t say "official". Use your own name.', details: { field: 'authorName' } }),
    Object.assign(new Error('x'), { error: 'quality_failed', reason: 'Not ready to publish yet: At least 4 exhibits.' }),
  ]
  for (const refusal of refusals) {
    const shown = await render(h(CoursePublishDialog, { open: true, draftId: 'b1', title: 'T', guest: false, defaultName: 'Ann Baker', onPublish: async () => { throw refusal }, onClose() {} }))
    const forms = document.querySelectorAll('[data-publish-dialog]')
    const form = forms[forms.length - 1]
    const combo = form.querySelector('[role="combobox"]')
    await act(async () => { combo.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true, button: 0 })) })
    const options = document.querySelectorAll('li[data-value="science"]')
    await click(options[options.length - 1])
    await act(async () => { form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })) })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    assert.match(document.body.textContent, refusal.details ? /can't say "official"/ : /Not ready to publish yet: At least 4 exhibits/)
    await shown.unmount()
  }
})

test('useCourseBuild: a visitor becomes a guest on the first send, then the interview, the draft, keep, Fix this and the preview\'s answers', async () => {
  const calls = []
  let users = 0
  const draft = { draftId: 'b1', stage: 'interview', topic: 'The race to the Moon', chips: { audience: [], minutes: [] }, sections: [] }
  const readyDraft = { draftId: 'b1', stage: 'ready', topic: 'The race to the Moon', title: 'T', sections: [{ sectionId: 's1', title: 'A', status: 'proposed', steps: [], versions: 1 }], budget: { canGenerate: true }, quality: { ok: true, items: [] } }
  const answers = {
    'courses.build.start': draft,
    'courses.build.answer': readyDraft,
    'courses.build.keep': { ...readyDraft, sections: [{ ...readyDraft.sections[0], status: 'kept' }] },
    'courses.build.revise': { ...readyDraft, sections: [{ ...readyDraft.sections[0], pending: { title: 'A2', steps: [] }, versions: 2 }] },
    'courses.build.preview': { draftId: 'b1', course: { slates: [], tour: { steps: [] } }, eras: [], slates: { slates: 1, stops: 1, boards: 0 } },
    'courses.build.try': { componentId: 'c1', correct: true, preview: true },
  }
  let api = null
  function Probe() { api = useCourseBuild({ call: async (m, i) => { calls.push([m, i]); return structuredClone(answers[m]) }, ensureUser: async () => { users += 1 }, initialTopic: 'The race to the Moon', reducedMotion: true }); return null }
  await render(h(Probe))
  assert.equal(api.value, 'The race to the Moon', 'the link\'s topic waits in the message box: nothing runs until the person sends it')
  assert.equal(calls.length, 0)
  await act(async () => { await api.send() })
  assert.equal(users, 1, 'the guest is made on the first send')
  assert.deepEqual(calls[0], ['courses.build.start', { topic: 'The race to the Moon' }])
  await act(async () => { api.pick('audience', 'new') })
  await act(async () => { await api.send() })
  assert.deepEqual(calls[1], ['courses.build.answer', { draftId: 'b1', audience: 'new' }])
  assert.equal(api.draft.stage, 'ready')
  await act(async () => { await new Promise((r) => setTimeout(r, 10)) })
  assert.ok(calls.some(([m]) => m === 'courses.build.preview'), 'the preview follows the draft')
  await act(async () => { await api.act('keep', 's1') })
  assert.deepEqual(calls.find(([m]) => m === 'courses.build.keep'), ['courses.build.keep', { draftId: 'b1', sectionId: 's1' }])
  await act(async () => { await api.fix({ action: 'revise', sectionId: 's1', message: 'Add 1 more exhibits, each with a source.' }) })
  assert.deepEqual(calls.find(([m]) => m === 'courses.build.revise'), ['courses.build.revise', { draftId: 'b1', sectionId: 's1', message: 'Add 1 more exhibits, each with a source.' }])
  await act(async () => { await api.act('showChange', 's1') })
  const tried = await api.tryAnswer({ componentId: 'c1', answer: { placements: [] } })
  assert.equal(tried.preview, true)
  assert.deepEqual(calls.find(([m]) => m === 'courses.build.try')[1], { draftId: 'b1', componentId: 'c1', answer: { placements: [] } })
  await act(async () => { await api.act('revise', 's1') })
  assert.equal(api.mode.mode, 'revise')
})

test('useCourseBuild: a busy day comes back as a notice in the server\'s words, and nothing else changes', async () => {
  let api = null
  function Probe() {
    api = useCourseBuild({ call: async () => { throw Object.assign(new Error('busy'), { error: 'course_busy', reason: 'Course building is busy today, try tomorrow.' }) }, initialTopic: 'Moon', reducedMotion: true })
    return null
  }
  await render(h(Probe))
  await act(async () => { await api.send() })
  assert.deepEqual([api.notice.busy, api.notice.text], [true, 'Course building is busy today, try tomorrow.'])
  assert.equal(api.draft, null)
  assert.equal(api.value, 'Moon', 'the topic stays to send again')
})

// ---- wiring -------------------------------------------------------------------------------------------------------------

test('the route, noindex, the guest on first send, and the preview is learn mode over compiled slates only', () => {
  const routes = read('web/app/imports/ui/SBRoutes.jsx')
  assert.match(routes, /<Route path="\/courses\/new" element={<CourseBuilder \/>} \/>/)
  assert.match(read('web/app/server/startup.js'), /pathname === '\/courses\/new'[\s\S]{0,120}noindex/)
  const page = read('web/app/imports/ui/pages/CourseBuilder.jsx')
  assert.match(page, /if \(!Meteor\.userId\(\)\) await createAnonymousUser\(\)/)
  assert.match(page, /noindex/)
  const player = read('web/app/imports/ui/components/learn/builder/CoursePreviewPlayer.jsx')
  assert.match(player, /mode: 'learn'/)
  assert.match(player, /previewSlate\(/)
  assert.match(player, /CourseBar/)
  for (const file of [page, player]) assert.doesNotMatch(file, /PlayerSteps|CoursePlayerView/, 'no DOM player: compileCourse slates are the only renderer')
  const taking = read('web/app/imports/ui/components/learn/useComponentTaking.js')
  assert.match(taking, /fromRef\.current\.respond \? fromRef\.current\.respond\(input\)/)
})

test('useCourseBuild: "Just build it" sends the audience and the length already picked', async () => {
  const calls = []
  const draft = { draftId: 'b1', stage: 'interview', topic: 'The race to the Moon', chips: { audience: [], minutes: [] }, sections: [] }
  const answers = { 'courses.build.start': draft, 'courses.build.answer': { ...draft, stage: 'failed', failure: { code: 'few_sources' } } }
  let api = null
  function Probe() { api = useCourseBuild({ call: async (m, i) => { calls.push([m, i]); return structuredClone(answers[m]) }, initialTopic: 'The race to the Moon', reducedMotion: true }); return null }
  await render(h(Probe))
  await act(async () => { await api.send() })
  await act(async () => { api.pick('audience', 'new'); api.pick('minutes', 10) })
  await act(async () => { await api.skip() })
  assert.deepEqual(calls.find(([m]) => m === 'courses.build.answer'), ['courses.build.answer', { draftId: 'b1', skip: true, audience: 'new', minutes: 10 }])
  assert.deepEqual(ui.skipInput('b1', {}), { draftId: 'b1', skip: true })
})

// ---- courses from your own resources (owner 2026-12-05: in conversation; "go now" builds at once) ------------------

test('the message box: links or a long paste are the person\'s own material; a resource course talks it through', () => {
  assert.equal(ui.composerMode(null).maxLength, ui.PASTE_MAX, 'room to paste a post')
  assert.equal(ui.composerMode({ stage: 'interview', from: 'resources' }).mode, 'talk')
  assert.equal(ui.composerMode({ stage: 'interview', from: 'resources' }).maxLength, 600)
  assert.equal(ui.composerMode({ stage: 'interview' }).mode, 'angle', 'a topic course keeps its angle')
  assert.equal(ui.wantsResourceCourse('turn this into a course https://blog.slatebox.com/a-post/'), true)
  assert.equal(ui.wantsResourceCourse('how vaccines were invented'), false)
  const all = Object.values(ui.RESOURCE_WORDS).map((w) => (typeof w === 'function' ? w(2) : w)).join(' ')
  assert.doesNotMatch(all, /\bAI\b/)
  assert.doesNotMatch(all, /colour|organis|behaviour|favourite|centre\b|licence/i)
})

test('useCourseBuild: two shared posts are read, confirmed in one click, talked through, then built', async () => {
  const calls = []
  let users = 0
  const read = (n) => ({ resourceId: `r${n}`, readable: true, kind: 'url', title: `Post ${n}`, author: 'Tim Heckel', words: 900 })
  const talking = { draftId: 'b9', stage: 'interview', from: 'resources', topic: 'Slatebox', chips: { audience: [{ id: 'new', label: 'New to it' }], minutes: [{ id: 10, label: '10 minutes' }], skip: 'Just build it' }, talk: { reply: 'I read both posts.', questions: ['Who is it for?'] }, resources: [], sections: [] }
  const answers = {
    'courses.resources.add': (input) => (input.url.endsWith('/a/') ? read(1) : read(2)),
    'courses.build.start': () => talking,
    'courses.build.talk': () => ({ ...talking, stage: 'working', working: 'research' }),
  }
  let api = null
  function Probe() { api = useCourseBuild({ call: async (m, i) => { calls.push([m, i]); return structuredClone(answers[m](i)) }, ensureUser: async () => { users += 1 }, reducedMotion: true, poll: 60_000 }); return null }
  await render(h(Probe))
  await act(async () => { api.setValue('make one course from my posts https://blog.slatebox.com/a/ and https://blog.slatebox.com/b/') })
  await act(async () => { await api.send() })
  assert.equal(users, 1, 'a guest or the account, made on the first send')
  assert.deepEqual(calls.map(([m, i]) => [m, i.url]), [['courses.resources.add', 'https://blog.slatebox.com/a/'], ['courses.resources.add', 'https://blog.slatebox.com/b/']])
  assert.equal(api.shared.items.length, 2)
  assert.equal(api.shared.go, false)
  assert.equal(api.draft, null, 'nothing starts before the person confirms')
  await act(async () => { await api.startShared({ go: false }) })
  assert.deepEqual(calls[2], ['courses.build.start', { resources: ['r1', 'r2'], attest: true, brief: 'make one course from my posts and' }])
  assert.equal(api.mode.mode, 'talk')
  await act(async () => { api.setValue('for new teammates, 10 minutes') })
  await act(async () => { await api.send() })
  assert.deepEqual(calls[3], ['courses.build.talk', { draftId: 'b9', message: 'for new teammates, 10 minutes' }])
  assert.deepEqual(api.said, ['for new teammates, 10 minutes'])
  assert.equal(api.draft.stage, 'working')
})

test('useCourseBuild: one post and "go now": read, one click to confirm, built with no questions', async () => {
  const calls = []
  const answers = {
    'courses.resources.add': () => ({ resourceId: 'r1', readable: true, kind: 'url', title: 'Post', author: 'Tim Heckel', words: 1200 }),
    'courses.build.start': () => ({ draftId: 'b1', stage: 'working', working: 'research', from: 'resources', sections: [] }),
  }
  let api = null
  function Probe() { api = useCourseBuild({ call: async (m, i) => { calls.push([m, i]); return structuredClone(answers[m](i)) }, reducedMotion: true, poll: 60_000 }); return null }
  await render(h(Probe))
  await act(async () => { api.setValue('go now https://blog.slatebox.com/a/') })
  await act(async () => { await api.send() })
  assert.equal(api.shared.go, true)
  await act(async () => { await api.startShared({ go: api.shared.go }) })
  assert.deepEqual(calls[1], ['courses.build.start', { resources: ['r1'], attest: true, brief: 'go now', go: true }])
  assert.equal(api.draft.stage, 'working')
  assert.ok(!calls.some(([m]) => m === 'courses.build.talk' || m === 'courses.build.answer'), 'no questions asked')
})

test('the conversation: what Slatebox read, the one-click confirmation, the talk, and the upgrade card (Pro on Cloud, none on self-host)', async () => {
  let started = null
  const shared = { message: 'go now https://blog.slatebox.com/a/', items: [{ resourceId: 'r1', title: 'Post one', author: 'Tim Heckel', words: 1200 }], unreadable: [{ label: 'https://news.example/x', message: 'That page is behind a paywall, so Slatebox will not read it.' }], brief: 'go now', go: true, reading: 0 }
  const { host } = await render(h(CourseBuilderTurns, { draft: null, shared, onStart: (o) => { started = o } }))
  assert.match(host.textContent, /Post one · Tim Heckel · 1,200 words/)
  assert.match(host.textContent, /behind a paywall/)
  const go = host.querySelector('[data-builder-attest-go="go"]')
  assert.equal(go.textContent, 'I wrote this or have the right to use it · Build now', 'one click confirms and builds')
  assert.equal(host.querySelectorAll('[data-builder-attest-go]').length, 1, '"go now": nothing else to choose')
  await click(go)
  assert.deepEqual(started, { go: true, credit: '' })
  // no "go now": continue (talk) or build now
  const talkFirst = await render(h(CourseBuilderTurns, { draft: null, shared: { ...shared, go: false, brief: '' }, onStart: () => {} }))
  assert.deepEqual(texts(talkFirst.host, '[data-builder-attest-go]'), ['I wrote this or have the right to use it · Continue', 'Build now'])
  // the talk
  const draft = { draftId: 'b1', stage: 'interview', from: 'resources', topic: 'Slatebox', chips: { audience: [], minutes: [], skip: 'Just build it' }, talk: { reply: 'I read "Post one" by Tim Heckel.', questions: ['Who is it for?'] }, sections: [], freeTry: true }
  const talk = await render(h(CourseBuilderTurns, { draft, shared, said: ['for new teammates'] }))
  assert.match(talk.host.textContent, /I read "Post one" by Tim Heckel\./)
  assert.match(talk.host.textContent, /for new teammates/)
  assert.match(talk.host.textContent, /free try/)
  assert.equal(talk.host.querySelector('[data-builder-skip]').textContent, 'Build it now')
  // the upgrade: Cloud offers Get Pro (a guest too) and the free try for a saved account; self-host names no plan
  let pro = 0
  const cloud = await render(h(CourseBuilderTurns, { draft: null, upgrade: ui.upgradeCard({ error: 'course_resource_upgrade', reason: 'Making a course from your own posts and files is part of Slatebox Pro.', details: { upgrade: true, tier: 'guest' } }), onGetPro: () => { pro += 1 } }))
  await click(cloud.host.querySelector('[data-builder-get-pro]'))
  assert.equal(pro, 1)
  assert.equal(cloud.host.querySelector('[data-builder-save-account]').getAttribute('href'), '/signup')
  const self = await render(h(CourseBuilderTurns, { draft: null, upgrade: ui.upgradeCard({ error: 'course_resource_upgrade', reason: 'Your administrator has not turned on courses from your own posts and files on this server.', details: { upgrade: false } }) }))
  none(self.host.querySelector('[data-builder-get-pro]'))
  assert.doesNotMatch(self.host.textContent, /Pro|price/)
})

// ---- a blocker is never a dead end (fix/builder-coach-blocker) -------------------------------------------------------
test('the author\'s own fix: the call it sends is built from what they typed, the right answer placed among the others; never an empty or sourceless one', () => {
  const manual = ui.manualFixView({ action: 'question', sectionId: 's1', stepId: 's1-check', text: 'Or add a question to the knowledge check at the end of "Branches" yourself: it has 2 and needs 3.', label: 'Fix this myself', sources: [{ id: 'a1', title: 'Pro Git' }] })
  assert.deepEqual(manual.sources, [{ id: 'a1', title: 'Pro Git' }])
  assert.equal(ui.manualFixView({ action: 'question', sectionId: 's1', text: 'x', sources: [] }), null, 'nothing to cite: no form that could never save')
  assert.equal(ui.manualFixView({ action: 'rewrite', sectionId: 's1', text: 'x' }), null)
  assert.ok(ui.manualFixView({ action: 'discard', sectionId: 's2', text: 'Or leave it out.' }))
  assert.equal(ui.manualFixInput(manual, { prompt: '', right: 'a', others: ['b'], sourceId: 'a1' }).error, ui.MANUAL_FORM_WORDS.needQuestion)
  assert.equal(ui.manualFixInput(manual, { prompt: 'What is a branch?', right: 'A pointer', others: ['', ''], sourceId: 'a1' }).error, ui.MANUAL_FORM_WORDS.needAnswers)
  assert.equal(ui.manualFixInput(manual, { prompt: 'What is a branch?', right: 'A pointer', others: ['a pointer'], sourceId: 'a1' }).error, ui.MANUAL_FORM_WORDS.needAnswers)
  assert.equal(ui.manualFixInput(manual, { prompt: 'What is a branch?', right: 'A pointer', others: ['A copy'], sourceId: '' }).error, ui.MANUAL_FORM_WORDS.needSource)
  const { input } = ui.manualFixInput(manual, { prompt: 'What is a branch?', right: 'A pointer to a commit', others: ['A copy of the repo', ' A folder '], sourceId: 'a1' })
  assert.deepEqual({ ...input, component: { ...input.component, question: { ...input.component.question, choices: [...input.component.question.choices].sort() } } }, {
    sectionId: 's1', action: 'question', stepId: 's1-check',
    component: { kind: 'check', question: { type: 'single', prompt: 'What is a branch?', choices: ['A copy of the repo', 'A folder', 'A pointer to a commit'], answer: 'A pointer to a commit', citeIds: ['a1'] } },
  })
  const cite = ui.manualFixView({ action: 'cite', sectionId: 'overview', stepId: 'overview-3', text: 'Or pick the source behind the estimate "How many?" in "Overview" yourself.', sources: [{ id: 'a2', title: 'NASA' }] })
  assert.deepEqual(ui.manualFixInput(cite, { sourceId: 'a2' }).input, { sectionId: 'overview', action: 'cite', stepId: 'overview-3', citeIds: ['a2'] })
})

test('the fix-it-myself source menu: every option a 44 px row below sm, desktop unchanged (TEST v2.13.1 walk read 25 px mid-animation)', async () => {
  // The walk measured the first option's box while the menu was still growing in (MUI Grow starts at scaleY 0.5625:
  // 44 x 0.5625 = 25 px); a settled Chromium render of this form at 390 measures 44. This pins the rule itself.
  const w = world()
  const out = await ready(w)
  const draft = { ...out, coaching: { ...out.coaching, usable: false, meetsBar: false, summary: 'Before you can share it: Every step that states facts cites a source in the course.', suggestions: [
    { id: 'fix-1', sectionId: 's1', section: 'The start', text: 'In "The start": Name the source behind each fact it states.', blocking: true, manual: { action: 'cite', sectionId: 's1', stepId: 's1-2', text: 'Or pick the source behind the prediction in "The start" yourself.', label: 'Fix this myself', sources: [{ id: 'a1', title: 'Apollo 11 mission overview' }, { id: 'a2', title: 'NASA history' }] } },
  ] } }
  const { host, unmount } = await render(h(CourseBuilderTurns, { draft, onAction() {}, onFix() {}, onPublish() {}, onFocusSection() {}, onFixMyself: async () => draft }))
  await click(host.querySelector('[data-builder-fix-myself="cite"]'))
  const combo = host.querySelector('[data-manual-form="cite"] [role="combobox"]')
  await act(async () => { combo.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true, button: 0 })) })
  const options = [...document.querySelectorAll('[role="option"]')]
  assert.deepEqual(options.map((o) => o.textContent), ['Apollo 11 mission overview', 'NASA history'])
  const css = [...document.querySelectorAll('style')].map((st) => st.textContent || [...(st.sheet?.cssRules || [])].map((r) => r.cssText).join('\n')).join('\n').replace(/\s+/g, '')
  for (const option of options) {
    const own = [...option.classList].filter((c) => /^css-/.test(c))
    assert.ok(own.some((c) => css.includes(`@media(min-width:0px){.${c}{min-height:44px;}}`)), `a 44 px row below sm: ${option.textContent}`)
    assert.ok(own.some((c) => css.includes(`@media(min-width:600px){.${c}{min-height:auto;}}`)), `desktop unchanged: ${option.textContent}`)
  }
  await act(async () => { document.querySelector('[role="option"]').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })) })
  await unmount()
})

test('a blocker the agent could not fix shows Fix this myself: it opens the exact step, says what is missing, and saves the author\'s question', async () => {
  const w = world()
  const out = await ready(w)
  const draft = { ...out, coaching: { ...out.coaching, usable: false, meetsBar: false, summary: 'Your course is built and you can play it here. Before you can share it: A knowledge check of 3 or more questions in each section.', ask: 'You can make this change yourself: choose Fix this myself, and I will check the course again as soon as you save it.', suggestions: [
    { id: 'fix-1', sectionId: 's1', section: 'The start', text: 'In "The start": Its knowledge check needs more questions.', blocking: true, manual: { action: 'question', sectionId: 's1', stepId: 's1-check', text: 'Or add a question to the knowledge check at the end of "The start" yourself: it has 2 and needs 3.', label: 'Fix this myself', sources: [{ id: 'a1', title: 'Apollo 11 mission overview' }] } },
    { id: 'fix-2', sectionId: 's2', section: 'Apollo', text: 'In "Apollo": The course holds together for publishing.', blocking: true, manual: { action: 'discard', sectionId: 's2', text: 'Or leave "Apollo" out of the course: what keeps it from being shared goes with it.', label: 'Leave it out' } },
  ] } }
  const sent = []
  const focused = []
  const { host } = await render(h(CourseBuilderTurns, { draft, onAction() {}, onFix() {}, onPublish() {}, onFocusSection: (id) => focused.push(id), onFixMyself: async (m, input) => { sent.push([m.action, input]); return draft } }))
  const coaching = host.querySelector('[data-builder-coaching]')
  assert.match(coaching.textContent, /it has 2 and needs 3/)
  assert.doesNotMatch(coaching.textContent, /\bs\d(?:-check)?\b|\ba\d\b/, 'no internal ids on screen')
  assert.equal(coaching.querySelector('[data-coaching-suggestion="fix-1"]').getAttribute('data-blocking'), 'yes')
  await click(host.querySelector('[data-builder-fix-myself="question"]'))
  const form = host.querySelector('[data-manual-form="question"]')
  assert.ok(form, 'Fix this myself opens the step')
  assert.deepEqual(focused, ['s1'], 'and the live slate flies to its section')
  await click(form.querySelector('[data-manual-save]'))
  assert.equal(sent.length, 0, 'an empty question is not sent')
  assert.match(form.textContent, new RegExp(ui.MANUAL_FORM_WORDS.needQuestion))
  await typeInto(form.querySelector('[data-field="prompt"]'), 'Who launched Sputnik?')
  await typeInto(form.querySelector('[data-field="right"]'), 'The Soviet Union')
  await typeInto(form.querySelector('[data-field="other-0"]'), 'The United States')
  await click(form.querySelector('[data-manual-save]'))
  assert.equal(sent.length, 1)
  assert.equal(sent[0][0], 'question')
  assert.equal(sent[0][1].stepId, 's1-check')
  assert.equal(sent[0][1].component.question.answer, 'The Soviet Union')
  assert.deepEqual(sent[0][1].component.question.citeIds, ['a1'])
  none(host.querySelector('[data-manual-form="question"]'), 'saved: the form closes')
  await click(host.querySelector('[data-builder-fix-myself="discard"]'))
  assert.deepEqual(sent[1], ['discard', null], 'leave it out goes straight to discard')
})

test('the preview note never lies over the player\'s Back and Next or a stop\'s title on a phone (TEST v2.13.2/3 walks at 390)', () => {
  const src = readFileSync(new URL('../web/app/imports/ui/components/learn/builder/CoursePreviewPlayer.jsx', import.meta.url), 'utf8')
  assert.match(src, /export const PHONE_NOTE = '@media \(max-width:599\.98px\)'/)
  const note = src.slice(src.indexOf('data-preview-note'), src.indexOf('BUILDER_WORDS.previewNote'))
  assert.match(note, /bottom: 12/, 'desktop keeps the note at the foot')
  assert.match(note, /pointerEvents: 'none'/, 'the note never takes a tap')
  // beside Ask Slatebox it lay over Back (1440, 2027-01-02): it ends before the buttons, and goes where no room is left
  assert.match(note, /right: FOOT_ROOM, bottom: 12, zIndex: 5, containerType: 'inline-size'/)
  assert.match(note, /'@container \(max-width: 219\.98px\)': \{ display: 'none' \}/)
  assert.match(note, /\[PHONE_NOTE\]: \{ display: 'none' \}/, 'below sm the short stage goes without it (it lay over Back and Next, then over each title)')
})

// Owner rule (2026-12-13): a course never asks what that run has not taught. The page's Publish button waits for it
// like any item that refuses a publish (the builder's checklist says usable: false), the item shows its fix, and a
// refusal from the server is shown in its own words (what to teach first, and that the draft is saved).
test('a course that asks before it teaches: Publish waits, the item shows its fix, and the refusal is said in the server\'s words', async () => {
  const { qualityBar } = await import(new URL('../web/app/imports/api/common/learn/course-quality.mjs', import.meta.url).href)
  const { teachRefusal } = await import(new URL('../web/app/server/learn/public-publish.mjs', import.meta.url).href)
  const untaught = { id: 'teach-before-test', label: 'Every question and guess comes after the stops that teach what it asks', pass: false, severity: 'error', detail: '1 of 9 questions and guesses ask what was not taught before them: stop 5 (overviewc3-1, a guess), "How tall was the Saturn V rocket?": the answer: 363 not taught before it.', fixHint: 'A course may only ask what an earlier stop taught.', fix: { action: 'revise', sectionId: 'overview', message: 'Teach it first.' } }
  const items = [untaught, { id: 'rubric', label: 'Quality review', pass: true, severity: 'error' }]
  const bar = qualityBar({ items })
  const view = ui.checklistView({ ok: false, usable: bar.usable, meetsBar: bar.meetsBar, items }, { canGenerate: true })
  assert.equal(view.ok, false, 'Publish waits: it is not shared link only either')
  assert.equal(view.usable, false)
  const item = view.items.find((i) => i.id === 'teach-before-test')
  assert.deepEqual([item.hint, item.fix?.action], ['A course may only ask what an earlier stop taught.', 'revise'], 'the fix is right there')
  const said = ui.refusalWords({ error: 'quality_failed', reason: teachRefusal(untaught) }).text
  assert.match(said, /^Not published yet: this course asks something before it teaches it\. A course may only ask what an earlier stop taught\./)
  assert.match(said, /Your draft is saved\. Make the builder's suggested change, or revise the section it names, then publish again\.$/)
})

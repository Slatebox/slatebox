// The fullest explanations of our own courses on the road a learner's page takes: the course compiled and stored as the
// publisher stores it, its boards as the server hands them out (courseSlateBoards), the phone's column as the player lays it,
// and the engine itself drawing it. (course-explanation-fits.test.mjs holds the sums over all 57 and the camera; its boards
// were made by hand, with fields the server left out, and it was green while no course showed the cure: 2026-12-31.)
// Run: node --import ./scripts/one-engine.mjs --test scripts/course-explanation-real.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { measureText } from '../web/app/imports/api/common/infographics/components/text.mjs'

const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/library/x/play', pretendToBeVisual: true })
for (const key of Object.getOwnPropertyNames(win).filter((name) => /^[A-Z]/.test(name) && !(name in globalThis))) Object.defineProperty(globalThis, key, { value: win[key], configurable: true, writable: true })
for (const key of ['window', 'document', 'navigator', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) Object.defineProperty(globalThis, key, { value: key === 'window' ? win : typeof win[key] === 'function' ? win[key].bind(win) : win[key], configurable: true, writable: true })
win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.ResizeObserver = win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
// what jsdom doesn't measure: a word's width by the font's own widths, a text's height by the lines the engine cut it into
const widthOf = (text, font) => measureText(String(text), { family: 'Inter', size: Number(/([\d.]+)px/.exec(font)?.[1]) || 14, weight: 400, italic: /italic/.test(font) }, 1e6, { lineHeight: 1.3 }).width
win.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText(text) { return { width: widthOf(text, this.font) } } })
const linesOf = (text) => Math.max(1, text.querySelectorAll?.('tspan').length || 0)
win.SVGElement.prototype.getBBox = function box() {
  if (this.tagName !== 'text') return { x: 0, y: 0, width: 100, height: 40 }
  return this.textContent.trim() ? { x: 0, y: 0, width: 100, height: linesOf(this) * Number(this.getAttribute('font-size') || 14) * 1.3 } : { x: 0, y: 0, width: 0, height: 0 }
}
win.SVGElement.prototype.getComputedTextLength = () => 50
// (the page has the slate's fonts: the engine waits seconds for one it can't find)
const families = new Set()
Object.defineProperty(win.document, 'fonts', { value: { forEach: (each) => families.forEach((family) => each({ family })), load: async () => [{}], check: () => true, ready: Promise.resolve(), status: 'loaded', addEventListener() {}, removeEventListener() {} } })

const { Slatebox } = await import('slateboxjs')
await import('slateboxjs/workshops/behaviour')
const { applyPlanToJSON } = await import('slateboxjs/operations')
const { validateWorkshop } = await import('slateboxjs/workshops/model')
const { compiledCourse } = await import('../web/app/server/learn/course-pack.mjs')
const { courseSlateDoc } = await import('../web/app/server/learn/course-publish.mjs')
const { courseSlateBoards, courseSlateCopy } = await import('../web/app/server/methods/presentationStepSlateRead.mjs')
const { LIBRARY_COURSES } = await import('../web/app/imports/api/common/learn/library-courses/index.mjs')
const { courseBoardSpecs } = await import('../web/app/imports/api/common/learn/course-play.mjs')
const { phoneSlate, phoneStep } = await import('../web/app/imports/api/common/learn/course-phone-play.mjs')
const { boxOfNote } = await import('../web/app/imports/api/common/infographics/model.mjs')
const { visibleBox } = await import('../web/app/imports/ui/components/presentations/learnMode.mjs')
const { mountLiveDeck } = await import('../web/app/imports/ui/components/presentations/livePresenter.mjs')
test.after(() => win.close())

const FULLEST = [['incident-response', 'q-predict-login'], ['ai-literacy-at-work', 'q-predict-article-4'], ['git-for-teams', 'q-predict-undo'], ['secure-your-startup', 'q-predict-coverage'], ['backprop-from-scratch', 'q-predict-sign']]
const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })

/** Stop `q` of course `slug` on a screen of width by height, drawn by the engine; the stop after it stands ready too. */
async function played(slug, q, { width, height }) {
  const compiled = compiledCourse(LIBRARY_COURSES.find((one) => one.slug === slug))
  const at = compiled.tour.steps.findIndex((step) => step.id === q)
  const steps = [compiled.tour.steps[at], compiled.tour.steps.slice(at + 1).find((step) => step.slate === compiled.tour.steps[at].slate)]
  const slate = compiled.slates.find(({ key }) => key === steps[0].slate) || compiled.slates[0]
  const doc = courseSlateDoc(slate, { ids: { slateId: 'c', shareId: 'c' }, itemId: 'i', version: 1, now: 0, applyPlan: applyPlanToJSON, validate: validateWorkshop })
  let json = JSON.parse(courseSlateCopy(doc)), boards = courseBoardSpecs(courseSlateBoards(doc)), deck = { ...compiled.tour, steps: steps.map((step) => ({ ...step })) }
  if (width < 600) {
    const laid = phoneSlate(json, boards)
    json = laid.json; boards = laid.specs
    for (const step of deck.steps) if (laid.stops[step.id]) Object.assign(step, phoneStep(step, laid.stops[step.id]))
  }
  // (only this question's own notes are drawn: a whole course takes jsdom a minute)
  json = { ...json, nodes: json.nodes.filter(({ options: o }) => String(o.id).startsWith(`${q}__`) && !o.behindElements) }
  for (const { options: o } of json.nodes) if (o.fontFamily) families.add(String(o.fontFamily).split(',')[0].replace(/['"]/g, '').trim())
  const host = win.document.body.appendChild(win.document.createElement('div'))
  host.id = `host-${q}-${width}`
  Object.defineProperty(host, 'clientWidth', { value: width }); Object.defineProperty(host, 'clientHeight', { value: height })
  let canvas = null
  const own = { slate: function Kept(...args) { const facade = new Slatebox.slate(...args), init = facade.init.bind(facade); this.init = async () => { const ready = await init(); canvas = ready.v2; return ready } } }
  const board = boards.find((one) => one.stepId === q)
  const player = await mountLiveDeck({
    host, Slatebox: own, deck, reduced: true, mode: 'learn', slateJSON: json,
    learn: { boards: [board], attach: () => ({ setReadOnly() {}, whenDrawn: async () => {}, pulse() {}, destroy() {}, update() {} }) },
  })
  await player.goTo(0, { instant: true })
  const words = compiled.releases?.[slate.key]?.[board.id]?.reveal ?? compiled.releases?.[board.id]?.reveal
  const box = (id) => { const { y, height: tall } = boxOfNote(canvas.nodes.one(id).options); return { top: y, bottom: y + tall } }
  return {
    player, words,
    answer: async () => { player.setGate(board.id, { answered: true }); assert.equal(player.fill([{ id: `${q}__reveal`, text: words }]), 1); await wait(400) },
    said: () => { const g = canvas.nodes.one(`${q}__reveal`), text = g.textElement.node, tall = text.getBBox().height, { top, bottom } = box(`${q}__reveal`); return { lines: linesOf(text), top: (top + bottom - tall) / 2, bottom: (top + bottom + tall) / 2, size: Number(text.getAttribute('font-size')) } },
    frame: () => box(`${q}__plate`), question: () => box(`${q}__prompt`),
    view: () => { const vb = canvas.canvas.viewbox(); const seen = visibleBox({ x: vb.x, y: vb.y, width: vb.width, height: vb.height }, { w: width, h: height }, Math.ceil(Math.hypot(width, height)) + 4); return { top: seen.y, bottom: seen.y + seen.height, scale: width / seen.width } },
    done: () => { player.destroy(); host.remove() },
  }
}

for (const [width, height] of [[1440, 900], [390, 844], [375, 667]]) {
  test(`the five fullest explanations are read to their end at ${width} by ${height}, as the server hands their boards out`, async () => {
    for (const [slug, q] of FULLEST) {
      const s = await played(slug, q, { width, height }), name = `${width} ${q}`
      const before = s.frame()
      await s.answer()
      const said = s.said(), frame = s.frame()
      assert.ok(said.lines >= 2, `${name}: the engine wrapped it, ${said.lines} lines`)
      assert.ok(said.bottom <= frame.bottom - 4, `${name}: its words end at ${said.bottom}, its frame at ${frame.bottom} (${before.bottom} before)`)
      const whole = (what) => what.top >= s.view().top && what.bottom <= s.view().bottom
      if (!whole(said)) {
        assert.ok(width < 600 && whole(s.question()), `${name}: a phone shows the question first`)
        await s.player.next(); await wait(60)
        assert.equal(s.player.index(), 0, `${name}: Next shows the explanation, not the next stop`)
      }
      assert.ok(whole(said), `${name}: every word is on the screen ${JSON.stringify({ said, view: s.view() })}`)
      if (width < 600) assert.ok(said.size * s.view().scale >= 14, `${name}: letters of ${(said.size * s.view().scale).toFixed(1)} px`)
      s.done()
    }
  })
}

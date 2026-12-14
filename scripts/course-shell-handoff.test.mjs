// The course shell's hand-off to the player is still (r7 TEST walk 2026-12-14): on a phone the first stop's words moved
// about 29 px and its card about 33 px as the player took over (about 6 px wide), and the shell had no Close.
//
//   - the shell's bar is the player's bar (CourseBar.jsx) row for row: the crumb row with its 40 px Close (44 on a touch
//     phone, the theme's PHONE_TAP), the 8 px track with a segment per stop, the place line and the guest line a visitor
//     gets once the player signs them in as a guest. So the bar the shell measures is as tall as the one the player
//     measures, and the stop is framed in the same place (before: 111 px against the player's 144 on a phone);
//   - its Close goes where the player's goes (the course's page), with the player's words;
//   - its words are set at the engine's size, but for a 2% bias that keeps the server's paint the largest (Chrome counts
//     the engine's SVG words too: at no bias the player's paint became the LCP at 2.4 s), and a top-aligned note's words
//     hang where the engine hangs them;
//   - the matte stays on the screen, as the player's matteRect keeps it.
//
// Measured on TEST v2.36.0 data with this shell spliced into the served page (r7 hand-off probe): words moved
// dx/dy 11/29 px at 390, 0/12 at 412, 1/7 at 1440 before; within 1 px at all three after; the card within 1.4 px.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { JSDOM } from 'jsdom'
import 'slateboxjs/workshops/behaviour'
import { COURSE_SHELL, COURSE_SHELL_CLOSE, COURSE_SHELL_ID, courseShellBar, courseShellClosePath, courseShellHtml, courseShellView } from '../web/app/server/first-load/course-shell.mjs'
import { SHELL_BOARD } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { compileCourse, forClient } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { courseSlateDoc } from '../web/app/server/learn/course-publish.mjs'
import { courseSlateBoards } from '../web/app/server/methods/presentationStepSlateRead.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { courseBarModel } from '../web/app/imports/api/common/learn/course-bar.mjs'
import { GUEST_BAR_WORDS } from '../web/app/imports/api/common/learn/course-start.mjs'
import { QUICK_WORDS } from '../web/app/imports/api/common/learn/course-quick.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-literacy-at-work')
const COMPILED = forClient(compileCourse(AI.script, { path: AI.steps }))
const SLATE = COMPILED.slates[0]
const DOC = courseSlateDoc(SLATE, { ids: { slateId: 'crs1', shareId: 'share1' }, itemId: 'builtin-course-ai-literacy-at-work', version: 7, now: 1, applyPlan: applyPlanToJSON, validate: validateWorkshop })
const SLATE_JSON = { options: { containerStyle: DOC.options.containerStyle || { backgroundColor: SLATE.background } }, nodes: DOC.nodes }
const viewOf = (search) => courseShellView({ title: AI.title, minutes: 40, tour: COMPILED.tour, script: AI.script, slate: SLATE_JSON, boards: courseSlateBoards(DOC), search })
const shellOf = (search, slug = AI.slug) => courseShellHtml({ ...viewOf(search), slug })

test('the shell\'s bar says what the player\'s bar says at that stop: the crumb, a segment per stop, the line', () => {
  const view = viewOf('?run=quick')
  assert.equal(view.bar.crumb.course, `${QUICK_WORDS.title} · ${AI.title}`)
  assert.ok(view.bar.crumb.stop, 'the stop is named in the crumb, as the player names it')
  assert.equal(view.bar.segments.filter((s) => s.on).length, 1)
  assert.equal(view.bar.segments[0].on, true, 'the first stop is the lit one')
  assert.equal(view.bar.line, view.line)
  // as the bar model says it for the tour the shell plays (course-bar.mjs courseBarModel, as useCourseBar builds it)
  const start = view.bar.segments.length
  const model = courseBarModel({ title: `${QUICK_WORDS.title} · ${AI.title}`, eras: AI.script.eras, tour: { steps: Array.from({ length: start }, (_, i) => ({ id: `s${i}` })) }, index: 0 })
  assert.equal(model.segments.length, start)
  const html = shellOf('?run=quick')
  const dom = new JSDOM(`<!doctype html><body>${html}`).window.document
  const bar = dom.querySelector('.sb-cbar')
  assert.equal(bar.querySelectorAll('.sb-ctrack i').length, view.bar.segments.length)
  assert.equal(bar.querySelectorAll('.sb-ctrack i.on').length, 1)
  assert.ok(bar.querySelector('.sb-ccrumb').textContent.includes(view.bar.crumb.stop))
  assert.equal(bar.querySelector('.sb-cline').textContent, view.bar.line)
  assert.deepEqual(courseShellBar({ title: AI.title, tour: { steps: [{ id: 'a', era: 'opening' }, { id: 'b' }] }, script: AI.script, index: 1, quick: false, minutes: 4 }).segments.map((s) => s.on), [false, true])
})

test('the shell carries the guest line and the Close the player\'s bar has, with the player\'s words and places', () => {
  const html = shellOf('?run=quick')
  const dom = new JSDOM(`<!doctype html><body>${html}`).window.document
  const close = dom.querySelector('[data-course-shell-close]')
  assert.ok(close, 'the shell has a Close')
  assert.equal(close.getAttribute('href'), `/library/${AI.slug}`)
  // the player's Close: CourseBar's own label, and CoursePlayer's way out (the course's page)
  const courseBar = read('web/app/imports/ui/components/learn/CourseBar.jsx')
  assert.ok(courseBar.includes(`closeLabel = '${COURSE_SHELL_CLOSE}'`), 'the same words as the player\'s Close')
  assert.equal(close.getAttribute('aria-label'), COURSE_SHELL_CLOSE)
  assert.match(read('web/app/imports/ui/pages/CoursePlayer.jsx'), /const onClose = useCallback\(\(\) => navigate\(`\/library\/\$\{state\?\.item\?\.slug \|\| slug\}`\)/)
  assert.equal(close.closest('[aria-hidden="true"]'), null, 'Close is never hidden from a screen reader')
  // a bad slug goes to the library, never into the page as given
  assert.equal(courseShellClosePath('../x'), '/library')
  assert.equal(courseShellClosePath(undefined), '/library')
  // the guest line: the player's words, its Create account coming back to this stop
  const guest = dom.querySelector('.sb-cguest')
  assert.ok(guest.textContent.startsWith(GUEST_BAR_WORDS.line))
  const create = guest.querySelector('a')
  assert.equal(create.textContent, GUEST_BAR_WORDS.action)
  assert.equal(create.getAttribute('href'), `/signup?course=${AI.slug}&step=${viewOf('?run=quick').stopId}`)
  // someone with a session sees the title alone: no guest line and no stop, but the way out stays
  const only = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, { runScripts: 'dangerously', url: `https://app.slatebox.test/library/${AI.slug}/play?run=quick`, beforeParse(win) {
    win.localStorage.setItem('Meteor.loginToken', 'abc')
  } }).window.document.getElementById(COURSE_SHELL_ID)
  assert.equal(only.className, 'sb-only')
  assert.match(html, /\.sb-only \.sb-cguest\{display:none\}/)
  assert.ok(only.querySelector('[data-course-shell-close]'))
})

test('the shell sets a note\'s words at the engine\'s size but for 2%, and hangs top-aligned words where the engine does', () => {
  assert.equal(COURSE_SHELL.textBias, 1.02)
  assert.ok(SHELL_BOARD.textBias > COURSE_SHELL.textBias, 'the canvas shell keeps its own bias')
  const view = viewOf('?run=quick')
  const prompt = DOC.nodes.find((n) => n.options.id === `${view.stopId}__prompt`)?.options
  const drawn = view.wide.notes.find((n) => n.text && prompt.text.startsWith(n.text.slice(0, 30)))
  assert.ok(drawn.fontSize / prompt.fontSize <= 1.03, `${drawn.fontSize} vs ${prompt.fontSize}`)
  assert.match(shellOf('?run=quick'), /\.sb-n\[style\*="align-items:flex-start"\]>span\{margin-top:-\.21em\}/)
})

test('the shell\'s matte stays on the screen, as the player\'s matteRect keeps it', () => {
  const html = shellOf('?run=quick')
  for (const [w, h] of [[412, 823], [390, 664], [1440, 900]]) {
    const el = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, { runScripts: 'dangerously', url: `https://app.slatebox.test/library/${AI.slug}/play?run=quick`, beforeParse(win) {
      Object.defineProperty(win, 'innerWidth', { value: w, configurable: true })
      Object.defineProperty(win, 'innerHeight', { value: h, configurable: true })
    } }).window.document.getElementById(COURSE_SHELL_ID)
    const m = el.querySelector('.sb-cmatte').style
    const [left, top, width, height] = [m.left, m.top, m.width, m.height].map(parseFloat)
    assert.ok(left >= 0 && top >= 0, `${w}: ${left},${top}`)
    assert.ok(left + width <= w + 1e-6 && top + height <= h + 1e-6, `${w}: ${left + width} x ${top + height}`)
  }
})

// ---- in Chromium: the bar is as tall as the player's -------------------------------------------------------------------

const { chromium, devices } = createRequire(import.meta.url)('playwright')

test('in Chromium the shell\'s bar is as tall as a guest\'s course bar: 144.2 px on a touch phone, 152.2 wide', async () => {
  // the player's bar for a guest (CourseBar.jsx): padding 12/20 (16/28 from 900), gap 8, the crumb row (Close: 40, 44 on
  // a touch phone), the track (8), the place line (12/1.5) and the guest line (13/1.4). Measured on TEST v2.36.0.
  const courseBar = read('web/app/imports/ui/components/learn/CourseBar.jsx')
  for (const rule of ["pt: { xs: 1.5, md: 2 }, pb: { xs: 2.5, md: 3.5 }", 'gap: 1', 'minHeight: 8', 'fontSize: 12, letterSpacing: \'0.06em\', lineHeight: 1.5', 'fontSize: 13, lineHeight: 1.4']) {
    assert.ok(courseBar.includes(rule), `CourseBar still has ${rule}`)
  }
  const browser = await chromium.launch()
  try {
    for (const [name, opts, want, row] of [
      ['390', { ...devices['iPhone 13'] }, 144.2, 44],
      ['412', { ...devices['Pixel 7'] }, 144.2, 44],
      ['1440', { viewport: { width: 1440, height: 900 } }, 152.2, 40],
    ]) {
      const ctx = await browser.newContext(opts)
      const page = await ctx.newPage()
      // the faces never load here (no server): the guest line holds one line all the same
      await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${shellOf('?run=quick')}</body></html>`)
      const got = await page.evaluate(() => {
        const bar = document.querySelector('#sb-course .sb-cbar')
        const close = bar.querySelector('[data-course-shell-close]').getBoundingClientRect()
        const m = document.querySelector('#sb-course .sb-cmatte').getBoundingClientRect()
        return { h: bar.getBoundingClientRect().height, rows: [...bar.children].map((c) => c.getBoundingClientRect().height), close: [close.width, close.height], matte: [m.left, m.right], W: innerWidth }
      })
      assert.ok(Math.abs(got.h - want) < 0.6, `${name}: bar ${got.h} (rows ${got.rows}) vs ${want}`)
      assert.deepEqual(got.close, [row, row], `${name}: Close ${got.close}`)
      assert.ok(got.matte[0] >= 0 && got.matte[1] <= got.W, `${name}: matte ${got.matte}`)
      await ctx.close()
    }
  } finally {
    await browser.close()
  }
})

import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import 'slateboxjs/workshops/behaviour'
import { none } from './dom-assert.mjs'

// r8 TEST walk C (2026-12-14): on a full course at 390 (incident-response) the hand-off from the server's first stop to
// the player moved the words +6.5/+18.3 px and the card +7/+19.6 px, and the card shrank by 14x19 px. The player's bar
// added "· Quick run, about 10 minutes" to the place line (it wraps to its own row at 390); the shell's bar did not, so
// the player's bar was about 20 px taller and framed the stop lower and smaller.
//
// Both bars now read their lines from one place (course-bar-lines.mjs). Here:
//   - the rules (when the quick run is offered, when the guest line shows) and the words;
//   - parity: the real CourseBar, filled as CourseSlatePlayer fills it, says line for line what the shell's bar says,
//     for a full course and a quick run (a visitor, who plays as a guest), and someone signed in sees no guest line in
//     the player and the title alone in the shell;
//   - geometry, in Chromium: the real CourseBar (with the app's theme) and the shell's bar stand as tall as each other at
//     390, 412 and 1440 on a full course and a quick run, so the stop framed under them lands within 2 px.

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const appImport = (name) => import(pathToFileURL(appRequire.resolve(name)).href)
const { JSDOM } = await appImport('jsdom')
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const lib = (path) => import(new URL(`../web/app/${path}`, import.meta.url).href)

const { courseBarLines, guestLineShown, quickOfferShown, barLinesText } = await lib('imports/api/common/learn/course-bar-lines.mjs')
const { COURSE_SHELL_ID, COURSE_FRAME, courseShellFit, courseShellHtml, courseShellLinesText, courseShellView } = await lib('server/first-load/course-shell.mjs')
const { compileCourse, forClient } = await lib('imports/api/common/learn/course-compile.mjs')
const { courseSlateDoc } = await lib('server/learn/course-publish.mjs')
const { courseSlateBoards } = await lib('server/methods/presentationStepSlateRead.mjs')
const { LIBRARY_COURSES } = await lib('imports/api/common/learn/library-courses/index.mjs')
const { courseBarModel } = await lib('imports/api/common/learn/course-bar.mjs')
const { QUICK_WORDS, quickTour, offersQuick } = await lib('imports/api/common/learn/course-quick.mjs')
const { QUICK_MINUTES, openingFirst } = await lib('imports/api/common/learn/course-opening.mjs')
const { heldQuestions } = await lib('imports/api/common/learn/course-play.mjs')
const { GUEST_BAR_WORDS } = await lib('imports/api/common/learn/course-start.mjs')
const { applyPlanToJSON } = await import('slateboxjs/operations')
const { validateWorkshop } = await import('slateboxjs/workshops/model')

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// ---- the courses, as the server's shell reads them and as the player plays them ----------------------------------------

const MINUTES = 40
function courseOf(slug) {
  const entry = LIBRARY_COURSES.find((e) => e.slug === slug)
  const compiled = forClient(compileCourse(entry.script, { path: entry.steps }))
  const doc = courseSlateDoc(compiled.slates[0], { ids: { slateId: 'crs1', shareId: 'share1' }, itemId: `builtin-course-${slug}`, version: 7, now: 1, applyPlan: applyPlanToJSON, validate: validateWorkshop })
  const slate = { options: { containerStyle: doc.options.containerStyle || { backgroundColor: compiled.slates[0].background } }, nodes: doc.nodes }
  return { entry, compiled, doc, slate }
}
const COURSES = ['incident-response', 'ai-literacy-at-work'].map(courseOf)
const RUNS = [['full', ''], ['quick', '?run=quick']]

/** The shell's view for a visitor (the startup's read), with the slug the startup adds. */
const shellView = ({ entry, compiled, doc, slate }, search) => ({ ...courseShellView({ title: entry.title, minutes: MINUTES, tour: compiled.tour, script: entry.script, slate, boards: courseSlateBoards(doc), search }), slug: entry.slug })

/**
 * The course bar as CourseSlatePlayer fills it on its first stop, built independently of the shell: the tour it plays
 * (openingFirst over the quick run's stops or the held tour), useCourseBar's model, and the lines through the player's
 * own calls (course-bar-lines.mjs).
 */
function playerBar({ entry, compiled }, quickRun, account = 'guest') {
  const held = heldQuestions(compiled.tour)
  const quickStops = quickRun ? quickTour(held, entry.script) : null
  const tour = openingFirst(quickStops || held, { from: quickStops ? held : null })
  const index = 0
  const bar = courseBarModel({ title: quickRun ? `${QUICK_WORDS.title} · ${entry.title}` : entry.title, eras: entry.script.eras, tour, index, reached: index, minutes: quickRun ? QUICK_MINUTES : MINUTES, grouped: quickRun })
  const lines = courseBarLines({
    line: bar.line, slug: entry.slug, stopId: tour.steps[index].id, guest: guestLineShown({ account, recalling: false }),
    offer: quickOfferShown({ script: entry.script, tour, index, quickRun, recalling: false, complete: false }),
  })
  return { bar, lines, tour }
}

// ---- 1. the rules and the words ----------------------------------------------------------------------------------------

test('the quick run is offered on a full course\'s opening only, and the guest line to someone with no account', () => {
  const { entry, compiled } = COURSES[0]
  assert.ok(offersQuick(entry.script), 'incident-response offers a quick run')
  const tour = openingFirst(heldQuestions(compiled.tour))
  const cover = tour.steps.findIndex((s) => s.id === '~overview')
  assert.ok(cover > 0, 'the course has a cover after its opening')
  assert.equal(quickOfferShown({ script: entry.script, tour, index: 0 }), true)
  assert.equal(quickOfferShown({ script: entry.script, tour, index: cover }), true, 'up to the cover')
  assert.equal(quickOfferShown({ script: entry.script, tour, index: cover + 1 }), false, 'never past it')
  assert.equal(quickOfferShown({ script: entry.script, tour, index: 0, quickRun: true }), false, 'never in the quick run itself')
  assert.equal(quickOfferShown({ script: entry.script, tour, index: 0, recalling: true }), false, 'never in a quick recall')
  assert.equal(quickOfferShown({ script: entry.script, tour, index: 0, complete: true }), false, 'never once the course is done')
  assert.equal(quickOfferShown({ script: { ...entry.script, steps: entry.script.steps.map(({ quick, ...s }) => s) }, tour, index: 0 }), false, 'never for a course without one')
  assert.equal(quickOfferShown({}), false)
  assert.equal(guestLineShown({ account: 'none' }), true)
  assert.equal(guestLineShown({ account: 'guest' }), true)
  assert.equal(guestLineShown({ account: 'member' }), false)
  assert.equal(guestLineShown({ account: 'loading' }), false)
  assert.equal(guestLineShown({ account: 'guest', recalling: true }), false)
  const lines = courseBarLines({ line: 'Stop 1 of 45 · about 40 min', offer: true, guest: true, slug: 'incident-response', stopId: 'warm-up' })
  assert.deepEqual(lines, {
    place: 'Stop 1 of 45 · about 40 min',
    offer: { label: 'Quick run, about 10 minutes', href: '/library/incident-response/play?run=quick' },
    guest: { line: GUEST_BAR_WORDS.line, action: GUEST_BAR_WORDS.action, to: '/signup?course=incident-response&step=warm-up' },
  })
  assert.deepEqual(barLinesText(lines), ['Stop 1 of 45 · about 40 min · Quick run, about 10 minutes', 'Guest: progress saved in this browser only. Create account'])
  assert.equal(courseBarLines({ line: null, offer: true }).offer, null, 'no offer without a place line to stand beside')
  assert.doesNotMatch(Object.values(QUICK_WORDS).concat(Object.values(GUEST_BAR_WORDS)).join(' '), /\bAI\b/)
})

test('both bars take their lines from course-bar-lines.mjs, and neither spells the words itself', () => {
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const barLines = courseBarLines\(\{/)
  assert.match(player, /offer=\{barLines\.offer\}/)
  assert.doesNotMatch(player, /GUEST_BAR_WORDS|QUICK_WORDS\.offer/, 'the player names no bar words of its own')
  const shell = read('web/app/server/first-load/course-shell.mjs')
  assert.match(shell, /return courseBarLines\(\{ line: view\?\.bar\?\.line/)
  assert.match(shell, /offer: quickOfferShown\(\{ script, tour, index, quickRun: quick \}\)/)
  assert.doesNotMatch(shell, /GUEST_BAR_WORDS|QUICK_WORDS\.offer/, 'the shell names no bar words of its own')
})

// ---- 2. parity: the player's real bar and the shell's bar say the same lines -------------------------------------------

// One document for every render, set up before React and MUI load (emotion keeps one cache); its rules kept as written.
const dom = new JSDOM('<!doctype html><html><head></head><body style="margin:0"></body></html>', { url: 'http://localhost/library/incident-response/play', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true, stop() {} }), call: async () => null, watch: () => () => {} }
const rules = []
const insert = win.CSSStyleSheet.prototype.insertRule
win.CSSStyleSheet.prototype.insertRule = function rule(text, index) { rules.push(text); try { return insert.call(this, text, index) } catch { return 0 } }
const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { ThemeProvider } = await import('app:@mui/material/styles')
const { default: sbTheme } = await lib('imports/ui/common/muiThemes.js')
const { default: CourseBar } = await lib('imports/ui/components/learn/CourseBar.jsx')

/** The player's bar rendered (the app's theme around it): its markup and MUI's styles. */
async function renderBar(course, quickRun, account = 'guest') {
  const { bar, lines } = playerBar(course, quickRun, account)
  win.document.body.innerHTML = '<div id="root"></div>'
  const app = createRoot(win.document.getElementById('root'))
  await act(async () => {
    app.render(React.createElement(ThemeProvider, { theme: sbTheme }, React.createElement(CourseBar, { bar, type: course.entry.script.type, onGo() {}, onClose() {}, guest: lines.guest, offer: lines.offer })))
  })
  const el = win.document.querySelector('[data-course-bar]')
  const text = [el.querySelector('[data-bar-place]')?.textContent, el.querySelector('[data-course-guest-line]')?.textContent].filter(Boolean)
  const styles = [...[...win.document.head.querySelectorAll('style')].map((s) => s.textContent), ...rules].join('\n')
  const body = win.document.body.innerHTML
  await act(async () => { app.unmount() })
  return { text, styles, body, lines }
}

/** The shell's bar lines as its HTML draws them (what is on screen: the place line with its offer, the guest line). */
function shellText(html) {
  const doc = new JSDOM(`<!doctype html><body>${html}`).window.document
  const bar = doc.querySelector(`#${COURSE_SHELL_ID} .sb-cbar`)
  return [bar.querySelector('.sb-cline')?.textContent, bar.querySelector('.sb-cguest')?.textContent].filter(Boolean)
}

for (const course of COURSES) {
  for (const [kind, search] of RUNS) {
    test(`${course.entry.slug}, ${kind}: the shell's bar says what the player's bar says, line for line`, async () => {
      const view = shellView(course, search)
      assert.ok(view.wide && view.phone, 'the shell draws the first stop')
      const html = courseShellHtml(view)
      const player = await renderBar(course, kind === 'quick')
      assert.deepEqual(shellText(html), player.text, 'the words on screen')
      assert.deepEqual(courseShellLinesText(view), barLinesText(player.lines), 'the lines as both read them')
      // a full course offers the quick run on its opening (it wraps to its own row at 390: the walk's 18 px); a quick run does not
      assert.equal(player.text[0].includes(QUICK_WORDS.offer), kind === 'full')
      const offer = new JSDOM(`<!doctype html><body>${html}`).window.document.querySelector('[data-course-shell-quick-offer]')
      if (kind === 'full') {
        assert.equal(offer?.getAttribute('href'), `/library/${course.entry.slug}/play?run=quick`)
        none(offer.closest('[aria-hidden="true"]'), 'the link is never hidden from a screen reader')
      } else none(offer)
    })
  }
}

test('signed in: the player\'s bar has no guest line, and the shell shows the title alone (none of the lines)', async () => {
  const course = COURSES[0]
  const member = await renderBar(course, false, 'member')
  assert.equal(member.lines.guest, null)
  assert.equal(member.text.length, 1, 'the place line only')
  // the shell for someone with a session: the title alone (their place is the server's), every line hidden
  const html = courseShellHtml(shellView(course, ''))
  const el = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, { runScripts: 'dangerously', url: `https://app.slatebox.test/library/${course.entry.slug}/play`, beforeParse(w) {
    w.localStorage.setItem('Meteor.loginToken', 'abc')
  } }).window.document.getElementById(COURSE_SHELL_ID)
  assert.equal(el.className, 'sb-only')
  assert.match(html, /#sb-course\.sb-only \.sb-cline,#sb-course\.sb-only \.sb-cguest\{display:none\}/, 'the place line (with its offer) and the guest line go')
  assert.ok(el.querySelector('.sb-cline [data-course-shell-quick-offer]'), 'the offer is inside the place line, so it goes with it')
  // a quick recall opens on the title alone too, with no lines at all
  const recall = shellView(course, '?recall=1')
  assert.deepEqual(courseShellLinesText(recall), [])
})

// ---- 3. geometry: the two bars stand as tall as each other, so the stop lands in the same place -------------------------

const SIZES = [
  ['390', { ...devices['iPhone 13'] }],
  ['412', { ...devices['Pixel 7'] }],
  ['1440', { viewport: { width: 1440, height: 900 } }],
]

test('in Chromium, at 390, 412 and 1440, the shell\'s bar is as tall as the player\'s on a full course and a quick run, and the stop moves 2 px or less', async () => {
  const browser = await chromium.launch()
  try {
    for (const course of COURSES) {
      for (const [kind, search] of RUNS) {
        const view = shellView(course, search)
        const html = courseShellHtml(view)
        const player = await renderBar(course, kind === 'quick')
        for (const [size, opts] of SIZES) {
          const ctx = await browser.newContext(opts)
          const page = await ctx.newPage()
          const head = '<meta name="viewport" content="width=device-width,initial-scale=1">'
          // served as the app serves them: the shell with its own block faces, the player's bar under the app's fonts.css
          // (the guest line fills a phone's width in Manrope: in a fallback face it would wrap where the app's does not)
          const pages = {
            '/shell': `<!doctype html><html><head>${head}</head><body style="margin:0">${html}</body></html>`,
            '/player': `<!doctype html><html><head>${head}<link rel="stylesheet" href="/fonts/fonts.css"><style>${player.styles}</style></head><body style="margin:0">${player.body}</body></html>`,
          }
          await page.route('http://sb.test/**', (route) => {
            const path = new URL(route.request().url()).pathname
            if (pages[path]) return route.fulfill({ contentType: 'text/html', body: pages[path] })
            if (/^\/fonts\/[a-z0-9/._-]+$/i.test(path) && !path.includes('..')) {
              try { return route.fulfill({ contentType: path.endsWith('.css') ? 'text/css' : 'font/woff2', body: readFileSync(new URL(`../web/app/public${path}`, import.meta.url)) }) } catch { /* not served */ }
            }
            return route.fulfill({ status: 404, body: '' })
          })
          await page.goto('http://sb.test/shell')
          await page.evaluate(() => document.fonts.ready)
          const shell = await page.evaluate(() => {
            const bar = document.querySelector('#sb-course .sb-cbar')
            const area = document.querySelector('#sb-course .sb-cw')
            return { h: bar.getBoundingClientRect().height, off: bar.offsetHeight, line: bar.querySelector('.sb-cline').getBoundingClientRect().height, transform: area?.style.transform || '', W: innerWidth, H: innerHeight }
          })
          await page.goto('http://sb.test/player')
          await page.evaluate(async () => { await Promise.all([...document.querySelectorAll('[data-course-bar] *')].map((el) => document.fonts.load(`${getComputedStyle(el).fontWeight} 13px ${getComputedStyle(el).fontFamily}`).catch(() => null))); await document.fonts.ready })
          const got = await page.evaluate(() => {
            const bar = document.querySelector('[data-course-bar]')
            return { h: bar.getBoundingClientRect().height, line: bar.querySelector('[data-bar-place]').getBoundingClientRect().height }
          })
          await ctx.close()
          const at = `${course.entry.slug} ${kind} ${size}`
          assert.ok(Math.abs(shell.h - got.h) <= 1, `${at}: shell bar ${shell.h} vs player bar ${got.h} (place line ${shell.line} vs ${got.line})`)
          assert.ok(Math.abs(shell.line - got.line) <= 1, `${at}: the place line ${shell.line} vs ${got.line}`)
          // where the stop lands: the shell's own framing (its script) against the player's, with each bar's height
          const area = view.phone && shell.W < 600 ? view.phone : view.wide
          const fit = (bar) => courseShellFit({ w: shell.W, h: shell.H }, area, { fill: view.fill, extra: view.extra, bar })
          const [a, b] = [fit(shell.h), fit(got.h)]
          const word = area.notes.find((n) => n.text)
          const move = Math.max(Math.abs((a.x + word.x * a.scale) - (b.x + word.x * b.scale)), Math.abs((a.y + word.y * a.scale) - (b.y + word.y * b.scale)))
          assert.ok(move <= 2, `${at}: the stop's words move ${move.toFixed(2)} px at the hand-off`)
          const m = /translate\(([-\d.]+)px, ?([-\d.]+)px\) scale\(([-\d.]+)\)/.exec(shell.transform)
          assert.ok(m, `${at}: the shell framed the stop (${shell.transform})`)
          // (the script reads the bar's offsetHeight, a whole number of px)
          const own = fit(shell.off)
          assert.ok(Math.abs(Number(m[1]) - own.x) <= 0.5 && Math.abs(Number(m[2]) - own.y) <= 0.5 && Math.abs(Number(m[3]) / own.scale - 1) < 1e-3, `${at}: the shell's script frames as courseShellFit does under its bar (${shell.transform} vs ${JSON.stringify(own)})`)
          // at 390 and 412 the offer takes its own row on a full course (the walk's case): the bar is taller than a quick run's
          if (kind === 'full' && size !== '1440') assert.ok(got.line >= 30, `${at}: the place line wraps to two rows (${got.line})`)
        }
      }
    }
  } finally {
    await browser.close()
  }
})

test('the frame the shell reserves for its bar is never below what a full course\'s bar takes on a phone', () => {
  // the shell's script caps the bar it measures at COURSE_FRAME.bar + 48: a guest's full-course bar at 390 (crumb 44,
  // track 8, two place rows 36, guest line 18, padding 32, gaps 24 = 162) stays under that cap
  assert.ok(COURSE_FRAME.bar + 48 >= 162 + 6, `cap ${COURSE_FRAME.bar + 48}`)
})

test('in Chromium, at 320, 390 and 1440, both bars keep their ground behind every line: light art behind them never shows as a strip', async () => {
  const browser = await chromium.launch()
  try {
    for (const [kind, search] of RUNS) {
      const player = await renderBar(COURSES[0], kind === 'quick')
      const bars = { player: `<style>${player.styles}</style>${player.body}`, shell: courseShellHtml(shellView(COURSES[0], search)) }
      for (const [who, html] of Object.entries(bars)) {
        for (const width of [320, 390, 1440]) {
          const page = await browser.newPage({ viewport: { width, height: 800 } })
          await page.setContent(`<!doctype html><html><head><style>html,body{margin:0;background:#fff}</style></head><body>${html}</body></html>`)
          // the bar alone, over white: the lightest a slate can be under it
          const bar = await page.evaluate(() => {
            const el = document.querySelector('[data-course-bar], .sb-cbar')
            document.body.append(el)
            el.style.position = 'fixed'
            // (the shell's rules are written under its own id)
            if (el.matches('.sb-cbar')) { const box = Object.assign(document.createElement('div'), { id: 'sb-course' }); box.style.cssText = 'position:static;background:none'; document.querySelector('#sb-course').remove(); document.body.append(box); box.append(el) }
            return { height: el.getBoundingClientRect().height, words: Math.max(...[...el.querySelectorAll('p')].map((p) => p.getBoundingClientRect().bottom)) }
          })
          const png = (await page.screenshot({ clip: { x: 0, y: 0, width: 4, height: Math.ceil(bar.height) + 40 } })).toString('base64')
          const levels = await page.evaluate(async (data) => {
            const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
            const draw = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')
            draw.drawImage(image, 0, 0)
            return Array.from({ length: image.height }, (_, y) => Math.max(...draw.getImageData(1, y, 1, 1).data.slice(0, 3)))
          }, png)
          await page.close()
          const at = `${who} ${kind} ${width}`
          assert.equal(levels.at(-1), 255, `${at}: white under the bar`)
          const light = levels.slice(0, Math.floor(bar.words) - 1).findIndex((level) => level > levels[2] + 16)
          assert.equal(light, -1, `${at}: the ground lets light through from ${light}px, and the words end at ${Math.round(bar.words)}px of ${Math.round(bar.height)}px`)
        }
      }
    }
  } finally {
    await browser.close()
  }
})

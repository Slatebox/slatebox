// Course player keyboard and focus (TEST keyboard walk at 1440, 2026-12-06, items K1 to K6, and the after-save toast):
//   K1  Submit/Check, Try again, the question turns and the sounds switch wear a solid 3px focus ring (MUI's own was a
//       faint ripple only).
//   K2  the keyboard answer row's focus ring stands out at least 3:1 against the era's panel (it was #254b3b, about
//       1.3:1 on a dark era).
//   K3  a board answered from the keyboard row keeps its notes out of the tab order, and the engine's editor words
//       ("Node added", "Node selected") are never said in learn mode.
//   K4  a held marker's slider names it once.
//   K5  the keyboard row waits for the stop's rest beat (the board on screen).
//   K6  the page's order runs top to bottom (course bar, strip, stop, Back and Next), and Back on the first stop is out
//       of the tab order.
//   nit the 60 s "Your account is ready" toast on a course being played sits bottom left, never over the course title.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import 'slateboxjs/workshops/behaviour'
import { mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { compileCourse, forClient } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { ERA_PALETTES, contrastRatio } from '../web/app/imports/api/common/learn/course-script.mjs'
import { FOCUS_CONTRAST, FOCUS_RING_VAR, focusRingColor, keyAnswerable, keysOnScreen, sliderName } from '../web/app/imports/api/common/learn/key-focus.mjs'
import { afterSavePlace } from '../web/app/imports/ui/common/guestRegistration.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const wait = (ms = 50) => new Promise((resolve) => setTimeout(resolve, ms))
const THEME_RING = '#254b3b' // the theme's primary.main: the ring the walk measured at about 1.3:1

const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const { camera: _journeys, ...CLASSIC } = AI.script
const COURSE = forClient(compileCourse(CLASSIC, { path: AI.steps }))
const SLATE = COURSE.slates[0]
const TOUR = { ...COURSE.tour, steps: COURSE.tour.steps.filter((s) => s.slate === SLATE.key) }

// ---- K2: the ring's contrast ---------------------------------------------------------------------------------------

test('K2: the focus ring stands out 3:1 against every era panel of every library course (the theme ring did not)', () => {
  const palettes = [...Object.values(ERA_PALETTES)]
  for (const entry of LIBRARY_COURSES) for (const era of entry.script?.eras || []) if (era.palette) palettes.push(era.palette)
  assert.ok(palettes.length >= 4)
  let failedBefore = 0
  for (const p of palettes) {
    const ring = focusRingColor(p)
    assert.ok(contrastRatio(ring, p.bg2) >= FOCUS_CONTRAST, `${ring} on ${p.bg2}: ${contrastRatio(ring, p.bg2).toFixed(2)}:1`)
    if (contrastRatio(THEME_RING, p.bg2) < FOCUS_CONTRAST) failedBefore += 1
  }
  // the walk's measure: the old ring on the AI course's era panels (about 1.3:1 on era 3, under 2:1 on every one)
  const ai = AI.script.eras.map((era) => contrastRatio(THEME_RING, era.palette.bg2))
  assert.ok(ai.every((ratio) => ratio < 2), ai.join(', '))
  assert.ok(Math.min(...ai) < 1.35)
  assert.ok(failedBefore >= 4, 'the theme ring failed on the dark eras')
  // the era's accent leads (the gold Back and Next wear), its ink when the accent is too close to the ground
  assert.equal(focusRingColor(ERA_PALETTES.opening), ERA_PALETTES.opening.accent)
  assert.equal(focusRingColor({ bg2: '#2b2119', accent: '#3a2c22', ink: '#f6efe3' }), '#f6efe3')
  // neither: white or black, whichever stands out more
  assert.equal(focusRingColor({ bg2: '#202020', accent: '#252525', ink: '#2a2a2a' }), '#ffffff')
  assert.equal(focusRingColor({ bg2: '#f4f4f4', accent: '#eeeeee', ink: '#e8e8e8' }), '#000000')
  // no palette: the theme's own ring (a white strip, where it reads at about 10:1)
  assert.equal(focusRingColor(null), null)
  assert.ok(contrastRatio(THEME_RING, '#ffffff') >= FOCUS_CONTRAST)
})

test('K2: the keyboard rows draw a 3px ring in the panel\'s ring color, and the panels set it', () => {
  // the two keyboard rows: the column row and the line or tree row
  const rows = ['Check', 'Round2'].map((name) => `${name}Keys.jsx`)
  for (const file of rows) {
    const src = read(`imports/ui/components/learn/${file}`)
    assert.match(src, /'&:focus-visible': \{ outline: '3px solid', outlineColor: \(theme\) => `var\(--sb-focus-ring, \$\{theme\.palette\.primary\.main\}\)`, outlineOffset: 2 \}/, file)
    assert.doesNotMatch(src, /outline: '2px solid', outlineColor: 'primary\.main'/, `${file}: the old 1.3:1 ring is gone`)
  }
  assert.equal(FOCUS_RING_VAR, '--sb-focus-ring')
  assert.match(read('imports/ui/components/learn/BoardKeys.jsx'), /const ring = focusRingColor\(palette\)[\s\S]*\[FOCUS_RING_VAR\]: ring/)
  assert.match(read('imports/ui/components/learn/CheckBar.jsx'), /const worn = \(p\) => \(\{\n  \[FOCUS_RING_VAR\]: focusRingColor\(p\) \|\| undefined,/)
})

test('K2: the ring resolves through MUI to the panel variable, the theme ring as its fallback', async () => {
  const { unstable_styleFunctionSx: styleSx } = appRequire('@mui/system')
  const { createTheme } = appRequire('@mui/material/styles')
  const theme = createTheme({ palette: { primary: { main: THEME_RING } } })
  const css = styleSx({ theme, sx: { '&:focus-visible': { outline: '3px solid', outlineColor: (t) => `var(--sb-focus-ring, ${t.palette.primary.main})`, outlineOffset: 2 } } })
  assert.deepEqual(css['&:focus-visible'], { outline: '3px solid', outlineColor: `var(--sb-focus-ring, ${THEME_RING})`, outlineOffset: 2 })
  const dom = new JSDOM('<!doctype html><div id="panel"><button id="chip">AlexNet</button></div>')
  const panel = dom.window.document.getElementById('panel')
  panel.style.setProperty('--sb-focus-ring', focusRingColor(ERA_PALETTES.opening))
  assert.equal(dom.window.getComputedStyle(panel).getPropertyValue('--sb-focus-ring').trim(), ERA_PALETTES.opening.accent)
})

// ---- K1: the strip's buttons ---------------------------------------------------------------------------------------

test('K1: Submit, Try again, the question turns and the sounds switch wear the solid ring', () => {
  const src = read('imports/ui/components/learn/CheckBar.jsx')
  assert.match(src, /export const FOCUS_RING = \{\n  '&\.Mui-focusVisible, &:focus-visible': \{\n    outline: '3px solid', outlineColor: \(theme\) => `var\(\$\{FOCUS_RING_VAR\}, \$\{theme\.palette\.primary\.main\}\)`, outlineOffset: 2,/)
  // Submit and Try again take their sx from `control`, the question turns from `turnSx`: both carry the ring
  assert.match(src, /const control = \{ size: 'small', disabled: busy \|\| !attempt, sx: \{[^}]*\.\.\.FOCUS_RING \} \}/)
  assert.match(src, /const turnSx = \{[^}]*\.\.\.FOCUS_RING \}/)
  assert.match(src, /data-check-submit="".*onClick=\{check\.submit\}/)
  assert.match(src, /<Button \{\.\.\.control\} sx=\{\{ \.\.\.control\.sx,[^}]*\}\}.*data-check-submit=""/)
  assert.match(src, /<Button \{\.\.\.control\} sx=\{\{ \.\.\.control\.sx,[^}]*\}\}.*data-check-again=""/)
  assert.match(src, /data-check-sounds=\{on \? 'on' : 'off'\}.*sx=\{\{ p: 0\.5, \.\.\.FOCUS_RING \}\}/)
})

// ---- K4, K5: the row's words and when it shows ------------------------------------------------------------------------

test('K4: a held marker\'s slider names it once; a range\'s parts name the part', () => {
  assert.equal(sliderName('OpenAI is founded'), 'OpenAI is founded')
  assert.equal(sliderName('My answer', null), 'My answer')
  assert.equal(sliderName('My range', 'Low end'), 'Low end')
  assert.equal(sliderName('My range', 'Whole range'), 'Whole range')
  const src = read('imports/ui/components/learn/Round2Keys.jsx')
  assert.match(src, /aria-label=\{sliderName\(chip\.label, stage\.range \? label : null\)\}/)
  assert.doesNotMatch(src, /aria-label=\{`\$\{chip\.label\}: \$\{label\}`\}/)
  assert.match(src, /slider\('move', null, 0\)/)
  // the group still names the marker, so a range's "Low end" is said inside "Move My range along the line"
  assert.match(src, /aria-label=\{`Move \$\{chip\.label\} along the line/)
})

test('K5: the keyboard row waits for the stop\'s rest beat', () => {
  assert.equal(keysOnScreen({ beat: 0, beats: 3, rest: 1 }), false, 'the approach beat: still on the chapter card')
  assert.equal(keysOnScreen({ beat: 1, beats: 3, rest: 1 }), true, 'the rest: the board on screen')
  assert.equal(keysOnScreen({ beat: 2, beats: 3, rest: 1 }), true, 'the follow-through')
  assert.equal(keysOnScreen({ beat: 0, beats: 1 }), true, 'a stop of one beat')
  assert.equal(keysOnScreen(null), true)
  const player = read('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const keysShown = keysOnScreen\(course\.beat\)/)
  assert.match(player, /<CheckBar [^>]*keys=\{keysShown\} \/>/)
  assert.match(player, /<BoardKeys [^>]*keys=\{keysShown\} \/>/)
  assert.match(read('imports/ui/components/learn/CheckBar.jsx'), /\{keys && !visitor && \(round2KeyMode\(check\.board\) \? <Round2Keys check=\{check\} \/> : <CheckKeys check=\{check\} \/>\)\}/)
  assert.match(read('imports/ui/components/learn/BoardKeys.jsx'), /if \(!keys \|\| !check\?\.taking/)
  const bar = read('imports/ui/components/learn/useCourseBar.jsx')
  assert.match(bar, /const on = \{ beat, beats, id: beatId, rest \}/)
})

// ---- K3, K5, K6 in the presenter (jsdom, the real Camera) --------------------------------------------------------------

async function stage(learn = {}, { start = null, linked = [] } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const win = dom.window
  const doc = win.document
  const host = doc.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: 1440, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: 900, configurable: true })
  let vb = { x: 0, y: 0, width: 1000, height: 1000 }
  const said = []
  const slate = {
    canvas: { viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, width, height] = args; vb = { x, y, width, height }; return this } },
    nodes: { allNodes: [], one: () => null },
    loadJSON: async () => {},
    disablePanZoom() {}, enablePanZoom() {},
    effect() { return true },
    announce(words) { said.push(words) },
    destroy() {},
  }
  slate.camera = new Camera(slate)
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: slate }) } }
  const ns = 'http://www.w3.org/2000/svg'
  // the slate's own source links, drawn as the engine draws a linked note
  const drawLinks = () => {
    const canvas = doc.querySelector('.sbp-canvas'), svg = canvas.querySelector('svg') || canvas.appendChild(doc.createElementNS(ns, 'svg'))
    for (const n of linked) {
      const g = svg.appendChild(doc.createElementNS(ns, 'g')), a = g.appendChild(doc.createElementNS(ns, 'a'))
      g.setAttribute('data-node-id', n.id)
      a.setAttribute('href', n.style.link)
    }
  }
  const attach = (_slate, model, opts) => {
    const canvas = doc.querySelector('.sbp-canvas')
    let svg = canvas.querySelector('svg')
    if (!svg) { svg = doc.createElementNS(ns, 'svg'); canvas.appendChild(svg) }
    for (const card of model.cards || []) {
      const g = doc.createElementNS(ns, 'g')
      g.setAttribute('data-node-id', `${opts.scope}:card-${card.id}`)
      g.setAttribute('tabindex', '0')
      // a link the note holds (a source link): a control of its own, kept in reach
      const a = doc.createElementNS(ns, 'a')
      a.setAttribute('href', 'https://example.org/source')
      a.setAttribute('tabindex', '0')
      g.appendChild(a)
      svg.appendChild(g)
    }
    return { model, opts, setReadOnly() {}, whenDrawn: async () => {}, pulse() { return true }, destroy() {} }
  }
  const steps = []
  const player = await mountLiveDeck({
    host, Slatebox, slateJSON: { options: { containerStyle: { backgroundColor: '#10231c' } }, nodes: linked.map((n) => ({ options: { id: n.id, xPos: n.x, yPos: n.y, width: n.width, height: n.height } })) }, deck: TOUR, name: SLATE.title,
    onStep: (e) => steps.push(e), mode: 'learn', start,
    learn: { boards: SLATE.boards, attach, isMet: () => true, onAnswer: async () => true, ...learn },
  })
  if (linked.length) drawLinks()
  return { doc, host, player, slate, said, steps, q: (sel) => host.querySelector(sel) }
}
const stopOf = (pred) => TOUR.steps.findIndex((s) => (s.gate?.component || s.boards?.[0]) && pred(SLATE.boards.find((b) => b.id === (s.gate?.component || s.boards?.[0]))))

test('Tab reaches the sources the screen shows: on a lesson\'s last page each of its links, and none of them while another page is framed', async () => {
  const linked = SLATE.nodes.filter((n) => n.style?.link)
  const s = await stage({}, { linked })
  const reach = () => [...s.host.querySelectorAll('g[data-node-id] > a')].filter((a) => a.getAttribute('tabindex') !== '-1').map((a) => a.parentNode.getAttribute('data-node-id')).filter((id) => linked.some((n) => n.id === id))
  const inside = (box) => linked.filter((n) => n.x >= box.x && n.x + n.width <= box.x + box.width && n.y >= box.y && n.y + n.height <= box.y + box.height).map((n) => n.id)
  let pages = 0
  for (const [i, step] of TOUR.steps.entries()) for (const [b, beat] of (step.beats || []).entries()) {
    if (!beat.page || !inside(beat.box).length || pages > 5) continue
    pages += 1
    await s.player.goTo(i, { instant: true, beat: b }) // eslint-disable-line no-await-in-loop
    await wait() // eslint-disable-line no-await-in-loop
    assert.deepEqual(reach().sort(), inside(beat.box).sort(), `${step.id} ${beat.id}`)
    await s.player.goTo(i, { instant: true }) // eslint-disable-line no-await-in-loop
    await wait() // eslint-disable-line no-await-in-loop
    assert.deepEqual(reach().sort(), inside(step.box).sort(), `${step.id}: back on its first page`)
  }
  assert.ok(pages > 3, `${pages} pages with links`)
  s.player.destroy()
})

test('K3: a board answered from the keyboard row keeps its notes out of the tab order; its links and a written board stay', async () => {
  const s = await stage({ keyAnswered: (spec) => keyAnswerable(spec?.model) })
  const keyedStop = stopOf((b) => b && keyAnswerable(b.model))
  const writtenStop = stopOf((b) => b && !keyAnswerable(b.model))
  assert.ok(keyedStop >= 0 && writtenStop >= 0, 'the course has both kinds')
  const boardAt = (i) => SLATE.boards.find((b) => b.id === (TOUR.steps[i].gate?.component || TOUR.steps[i].boards?.[0]))
  const notesOf = (b) => [...s.host.querySelectorAll(`g[data-node-id^="${b.scope}:"]`)]
  await s.player.goTo(keyedStop, { instant: true })
  await wait()
  const keyed = boardAt(keyedStop)
  assert.ok(notesOf(keyed).length > 0)
  for (const g of notesOf(keyed)) {
    assert.equal(g.getAttribute('tabindex'), '-1', `${g.getAttribute('data-node-id')}: not a Tab stop that only selects`)
    assert.equal(g.querySelector('a').getAttribute('tabindex'), '0', 'a link the note holds stays in reach')
  }
  await s.player.goTo(writtenStop, { instant: true })
  await wait()
  const written = boardAt(writtenStop)
  for (const g of notesOf(written)) assert.equal(g.getAttribute('tabindex'), '0', 'a written reflection opens from its card by keyboard')
  for (const g of notesOf(keyed)) assert.equal(g.getAttribute('tabindex'), '-1')
  s.player.destroy()
  // without the option (the builder's preview, present mode) nothing changes: the current board's notes are in reach
  const plain = await stage()
  await plain.player.goTo(keyedStop, { instant: true })
  await wait()
  assert.ok([...plain.host.querySelectorAll(`g[data-node-id^="${keyed.scope}:"]`)].every((g) => g.getAttribute('tabindex') === '0'))
  plain.player.destroy()
})

test('K3: a keyboard-answered board drawn later (the player names its first stop: boards drawn on demand) keeps its notes out of the tab order too', async () => {
  // CourseSlatePlayer passes start, so only the first stop's boards are drawn at mount (course cold load, 2026-12-13);
  // a board drawn when Next reaches its stop is the keyboard row's as much as one drawn at mount
  const s = await stage({ keyAnswered: (spec) => keyAnswerable(spec?.model) }, { start: 0 })
  const keyedStop = TOUR.steps.findIndex((st, i) => i > 0 && (st.gate?.component || st.boards?.[0]) && keyAnswerable(SLATE.boards.find((b) => b.id === (st.gate?.component || st.boards?.[0]))?.model))
  assert.ok(keyedStop > 0, 'a keyboard-answered stop after the first')
  const keyed = SLATE.boards.find((b) => b.id === (TOUR.steps[keyedStop].gate?.component || TOUR.steps[keyedStop].boards?.[0]))
  const notesOf = () => [...s.host.querySelectorAll(`g[data-node-id^="${keyed.scope}:"]`)]
  assert.equal(notesOf().length, 0, 'not drawn before its stop')
  await s.player.goTo(keyedStop, { instant: true })
  await wait()
  assert.ok(notesOf().length > 0, 'drawn on the way to its stop')
  for (const g of notesOf()) {
    assert.equal(g.getAttribute('tabindex'), '-1', `${g.getAttribute('data-node-id')}: not a Tab stop that only selects`)
    assert.equal(g.querySelector('a').getAttribute('tabindex'), '0', 'a link the note holds stays in reach')
  }
  s.player.destroy()
})

test('K3: the engine\'s editor words are never said in learn mode', async () => {
  const s = await stage()
  s.slate.announce('Node added: DeepMind again')
  s.slate.announce('Node selected: How computers see')
  assert.deepEqual(s.said, [])
  s.player.destroy()
})

test('K5: each settled move tells the host the stop\'s rest beat', async () => {
  const s = await stage()
  await s.player.goTo(0, { instant: true })
  await wait()
  const settled = s.steps.filter((e) => !e.flying).at(-1)
  assert.ok(Number.isInteger(settled.rest) && settled.rest >= 0)
  assert.ok(settled.rest < settled.beats)
  s.player.destroy()
})

test('K6: Back on the first stop leaves the tab order (and says why), and comes back after it', async () => {
  const s = await stage()
  await s.player.goTo(0, { instant: true })
  await wait()
  const back = s.q('[data-learn-back]')
  assert.equal(back.getAttribute('aria-disabled'), 'true')
  assert.equal(back.getAttribute('tabindex'), '-1')
  await s.player.goTo(1, { instant: true })
  await wait()
  assert.equal(back.getAttribute('aria-disabled'), 'false')
  assert.equal(back.getAttribute('tabindex'), null)
  s.player.destroy()
})

test('K6: the course page reads top to bottom: bar, strip and keyboard row, then the stage with Back and Next', () => {
  const src = read('imports/ui/components/learn/CourseSlatePlayer.jsx')
  const at = (needle) => { const i = src.indexOf(needle); assert.ok(i >= 0, needle); return i }
  const stageAt = at('<div ref={hostRef} data-course-stage=""')
  assert.ok(at('<CourseBar bar={course.bar}') < stageAt, 'the course bar (Close, the steps) before the stage')
  assert.ok(at('{strip && <CheckBar') < stageAt, 'the check strip before the stage')
  assert.ok(at('<BoardKeys check={taking}') < stageAt, 'the keyboard row before the stage')
  assert.match(src.slice(stageAt), /^<div ref=\{hostRef\} data-course-stage="" style=\{\{ position: 'absolute', inset: 0, overflow: 'clip', zIndex: 0 \}\} \/>\n    <\/Box>\n  \)\n\}/)
  assert.match(src, /keyAnswered: \(board\) => keyAnswerable\(board\?\.model\)/)
})

// ---- the after-save toast -----------------------------------------------------------------------------------------------

test('the after-save toast on a course being played sits bottom left, clear of the course title', () => {
  assert.equal(afterSavePlace('/library/ai-2010-2026/play?step=x-alexnet'), 'course')
  assert.equal(afterSavePlace('/library/ai-2010-2026/play'), 'course')
  assert.equal(afterSavePlace('/library/ai-2010-2026'), null)
  assert.equal(afterSavePlace('/canvas/abc'), null)
  assert.equal(afterSavePlace(''), null)
  assert.match(read('imports/ui/common/Register.jsx'), /const place = afterSavePlace\(back \|\| window\.location\.pathname\)[\s\S]*autoHide: 60000,\n\s*\.\.\.\(place && \{ place \}\),/)
  const main = read('client/main.jsx')
  assert.match(main, /anchorOrigin=\{message\.place === 'course' \? \{ vertical: 'bottom', horizontal: 'left' \} : \{/)
  assert.match(main, /\.\.\.\(message\.place === 'course' && \{ bottom: \{ xs: 80, sm: 24 \}/)
})

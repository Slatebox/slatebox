// The address bar names the stop on screen, never one press behind (r7 TEST walk 2026-12-14: five Next presses 2.2 s
// apart left ?step=ch-open while stop 5, ch-incidents~frame, was on screen; the player put the stop in the address only
// once the camera had landed). CourseSlatePlayer now hands every move to CoursePlayer's onPlace as it starts, so a
// reload or a shared link lands on the stop the learner is looking at, mid-flight included. A quick recall still never
// moves the address.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import 'slateboxjs/workshops/behaviour'
import { mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { compileCourse, forClient } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { stopUrl } from '../web/app/imports/api/common/learn/course-quick.mjs'
import { courseShellStart } from '../web/app/server/first-load/course-shell.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const ENTRY = LIBRARY_COURSES.find((c) => c.slug === 'incident-response')
const COMPILED = forClient(compileCourse(ENTRY.script, { path: ENTRY.steps }))

test('the player hands each move to onPlace as it starts, not only once the camera lands', () => {
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  const handler = player.slice(player.indexOf('onStep: (event) => {'), player.indexOf('learn: {', player.indexOf('onStep: (event) => {')))
  assert.match(handler, /\n\s+if \(!recalling\) onPlace\?\.\(event\.step\)\n/, 'every move, flying or landed')
  assert.doesNotMatch(handler, /if \(!event\.flying\) \{[^}]*onPlace/, 'never only on landing')
  // the page writes the stop into the address (replaceState: Back is not filled with stops)
  assert.match(read('web/app/imports/ui/pages/CoursePlayer.jsx'), /const to = stopUrl\(window\.location\.pathname, window\.location\.search, stop\?\.id\)\n\s+if \(to\) window\.history\.replaceState/)
})

test('pressing Next puts the next stop in the address at once, mid-flight, and a reload opens there', async () => {
  const slate = COMPILED.slates[0]
  const tour = { ...COMPILED.tour, steps: COMPILED.tour.steps.filter((s) => s.slate === slate.key) }
  const dom = new JSDOM('<!doctype html><html><body><div id="host"></div></body></html>', { url: `https://app.slatebox.test/library/${ENTRY.slug}/play` })
  const win = dom.window
  const host = win.document.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: 1440, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: 900, configurable: true })
  let vb = { x: 0, y: 0, width: 1000, height: 1000 }
  const engine = {
    canvas: { viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, width, height] = args; vb = { x, y, width, height }; return this } },
    nodes: { allNodes: [], one: () => null },
    loadJSON: async () => {}, disablePanZoom() {}, enablePanZoom() {}, effect() { return true }, destroy() {},
  }
  engine.camera = new Camera(engine)
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: engine }) } }
  const attach = (_slate, model, opts) => ({ model, opts, setReadOnly() {}, whenDrawn: async () => {}, pulse() { return true }, destroy() {}, update() {} })
  // CoursePlayer's onPlace, on this window; called as the player's own handler calls it (read from its source: on every
  // move, or only once landed)
  const player0 = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  const handler = player0.slice(player0.indexOf('onStep: (event) => {'), player0.indexOf('learn: {', player0.indexOf('onStep: (event) => {')))
  const everyMove = /\n\s+if \(!recalling\) onPlace\?\.\(event\.step\)\n/.test(handler)
  const onPlace = (stop) => {
    const to = stopUrl(win.location.pathname, win.location.search, stop?.id)
    if (to) win.history.replaceState(win.history.state, '', to)
  }
  const recalling = false
  const player = await mountLiveDeck({
    host, Slatebox, slateJSON: { options: { containerStyle: { backgroundColor: '#10231c' } }, nodes: [] }, deck: tour, name: 'course', mode: 'learn', reduced: false, start: 0,
    onStep: (event) => { if (!recalling && (everyMove || !event.flying)) onPlace?.(event.step) },
    learn: { boards: slate.boards, attach, onAnswer: async () => true, isMet: () => true },
  })
  const step = () => new URLSearchParams(win.location.search).get('step')
  await player.goTo(0, { instant: true })
  assert.equal(step(), tour.steps[0].id)
  for (let i = 1; i <= 5; i += 1) {
    const moving = player.goTo(i)
    // the camera is still in the air: the address already names the stop it is going to
    assert.equal(step(), tour.steps[i].id, `press ${i}: the address moved as the flight started`)
    await moving
    assert.equal(step(), tour.steps[i].id)
    // a reload opens on the stop in the address (the shell and the player read ?step= alike: course-play.mjs askedStart)
    assert.equal(courseShellStart({ tour: COMPILED.tour, script: ENTRY.script, search: win.location.search }).stop.id, tour.steps[i].id)
  }
  player.destroy()
})

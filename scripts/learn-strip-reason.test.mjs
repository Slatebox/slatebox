// Once a board is answered the strip over it says why the answer is right, and grows by it: for every one of our own courses'
// boards, on a phone, a small phone, a zoomed phone and a wide screen, the stop is framed anew and stands whole below it.
// And a station whose board gives up room it does not use (api.fit) keeps its explanation in its frame, whichever comes
// first. The explanations themselves, and when the camera waits: course-explanation-fits.test.mjs.
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import 'slateboxjs/workshops/behaviour'
import { mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { frameGrowth } from '../web/app/imports/api/common/learn/reveal-frame.mjs'
import { textHeight } from '../web/app/imports/api/common/learn/course-layout.mjs'
import { phoneSlate, phoneStep, playsPhone } from '../web/app/imports/api/common/learn/course-phone-play.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { courseAsGiven } from './lib/as-given.mjs'

/** A slate of `nodes` in the presenter at one stop, as the course player mounts it. */
async function play({ slate, tour, w, h, stop, bar = 0, topFor = undefined }) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const host = dom.window.document.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: w })
  Object.defineProperty(host, 'clientHeight', { value: h })
  const laid = playsPhone(w) ? phoneSlate(slate.json, slate.boards) : null
  const notes = new Map((laid ? laid.json : slate.json).nodes.map(({ options }) => [String(options.id), { ...options, x: options.xPos ?? options.x, y: options.yPos ?? options.y }]))
  const steps = tour.steps.filter((step) => step.slate === slate.key).map((step) => (laid?.stops[step.id] ? phoneStep(step, laid.stops[step.id]) : { ...step }))
  let view = { x: 0, y: 0, width: w, height: h }
  const slateOn = {
    canvas: { viewbox(...at) { if (!at.length || at[0] == null) return { ...view }; const [x, y, width, height] = at; view = { x, y, width, height }; return this } },
    nodes: {
      allNodes: [],
      one: (id) => {
        const options = notes.get(String(id))
        return options ? {
          options,
          setSize(width, height) { Object.assign(options, { width, height }) },
          position(x, y) { Object.assign(options, { x, y }) },
          setText(text) { options.text = text; options.height = Math.max(options.height, Math.ceil(textHeight(text, { family: options.fontFamily, size: options.fontSize }, options.width))) },
        } : null
      },
    },
    loadJSON: async () => {}, disablePanZoom() {}, enablePanZoom() {}, effect: () => true, destroy() {},
  }
  slateOn.camera = new Camera(slateOn)
  const player = await mountLiveDeck({
    host, Slatebox: { slate: function Facade() { this.init = async () => ({ v2: slateOn }) } }, slateJSON: { options: {}, nodes: [...notes.values()].map((one) => ({ options: { ...one, xPos: one.x, yPos: one.y } })) }, deck: { ...tour, steps }, reduced: true, name: 'Course', onStep() {}, mode: 'learn',
    learn: { boards: laid ? laid.specs : slate.boards, attach: () => ({ setReadOnly() {}, whenDrawn: async () => {}, pulse: () => true, destroy() {} }), isMet: () => true, topFor },
  })
  if (bar) player.setTop(bar)
  await player.goTo(steps.findIndex((step) => step.id === stop), { instant: true })
  return { player, notes, steps, camera: slateOn.camera, step: steps.find((step) => step.id === stop), on: ({ x, y, width, height, fontSize }) => {
      const { cx, cy, scale, dy } = slateOn.camera.current()
      return { left: w / 2 + (x - cx) * scale, right: w / 2 + (x + width - cx) * scale, top: h / 2 + dy + (y - cy) * scale, bottom: h / 2 + dy + (y + height - cy) * scale, letters: fontSize * scale }
    }, pan: () => host.querySelector('[data-learn-controls]').parentNode.dispatchEvent(new dom.window.WheelEvent('wheel', { bubbles: true, deltaY: 5 })), done: () => { player.destroy(); dom.window.close() } }
}

const answered = LIBRARY_COURSES.flatMap((entry) => {
  const { slates, releases } = compiledCourse(entry), given = courseAsGiven(entry), { tour } = given
  return slates.flatMap((slate) => slate.boards.filter((board) => releases[board.id]?.reveal || releases[board.id]?.explain).map((board) => ({
    name: `${entry.slug} ${board.id}`, slate: given.slates.find((one) => one.key === slate.key), tour, board, words: board.reveal && releases[board.id].reveal, reasons: Object.values(releases[board.id].explain || {}),
    stop: (tour.steps.find((step) => step.gate?.component === board.id) || tour.steps.find((step) => step.boards?.includes(board.id)))?.id,
  })))
})
const asked = answered.filter((one) => one.words)
const reasoned = answered.filter((one) => !one.words && one.reasons.length)

/** The stop framed anew as it is after an answer: the presenter waits a moment for everything the answer brings. */
async function settled(s, grown = () => {}) {
  mock.timers.enable({ apis: ['setTimeout'] })
  try { grown(); mock.timers.tick(200) } finally { mock.timers.reset() }
  await new Promise(setImmediate)
}

// The strip over the board says why the answer is right, and grows by it: the stop goes below it, once.
const BAR = 52, STRIP = 58
/** How much taller the strip gets by a reason of 15 px in a window `w` by `h` (CheckBar.jsx: at most 30 % of the window). */
const grownBy = (words, w, h) => Math.round(Math.min(h * 0.3, Math.ceil(words.length / (Math.min(760, w - 40) / 7.2)) * 21 + 4))
for (const [w, h] of [[390, 844], [320, 640], [300, 649], [1440, 900]]) {
  test(`${w} by ${h}: once the strip says a reason, every board of our courses stands whole below it`, async () => {
    assert.ok(reasoned.length > 200, `${reasoned.length} boards`)
    const wrong = []
    let covered = 0
    for (const { name, slate, tour, board, reasons, stop } of reasoned) {
      let room = STRIP
      const s = await play({ slate, tour, w, h, stop, bar: BAR, topFor: () => room }), plate = s.notes.get(board.plate)
      const longest = reasons.reduce((a, b) => (b.length > a.length ? b : a)), before = s.on(plate)
      if (before.top < BAR + room) wrong.push(`${name}: under the strip before there is a reason`)
      room = STRIP + grownBy(longest, w, h)
      if (before.top < BAR + room) covered += 1
      await settled(s, () => s.player.settle(() => true))
      const at = s.on(plate)
      if (at.top < BAR + room) wrong.push(`${name}: ${Math.round(BAR + room - at.top)} px under the strip`)
      if (at.bottom > (w < 600 ? h - 60 : h)) wrong.push(`${name}: its foot is ${Math.round(at.bottom - h)} px past the window`)
      if (at.left < 0 || at.right > w) wrong.push(`${name}: cut at the side`)
      s.done()
    }
    console.log(`${w}: ${covered} of ${reasoned.length} boards would lie under the strip as they stood`)
    assert.ok(covered > 0, 'some would be covered')
    assert.deepEqual(wrong, [])
  })
}

test('a station that gives up room its board does not use keeps its explanation in its frame, whichever comes first', async () => {
  const wrong = []
  let grew = 0
  for (const [w, h] of [[390, 844], [1440, 900]]) for (const { name, slate, tour, board, words, stop } of asked.slice(0, 24)) {
    const ends = []
    for (const first of ['words', 'room']) {
      const s = await play({ slate, tour, w, h, stop }), plate = s.notes.get(board.plate), note = s.notes.get(board.reveal.note)
      const at = () => s.steps[s.player.index()], was = { plate: plate.height, note: { ...note }, box: at().box }
      const slot = { height: note.height, foot: plate.y + plate.height - note.y - note.height }
      const fit = () => assert.equal(s.player.fit(board.id, 30), true), say = () => s.player.fill([{ id: board.reveal.note, text: words }])
      if (first === 'words') { say(); fit() } else { fit(); say() }
      const more = frameGrowth({ slot, drawn: note.height })
      if (more) grew += 1
      if (plate.height !== was.plate - 30 + more) wrong.push(`${w} ${name}, ${first} first: a frame of ${plate.height}, not ${was.plate - 30 + more}`)
      if (note.y !== was.note.y - 30) wrong.push(`${w} ${name}, ${first} first: its explanation stays where it was`)
      s.player.fit(board.id, 0)
      if (plate.height !== was.plate + more || note.y !== was.note.y) wrong.push(`${w} ${name}, ${first} first: not as before once the room is back`)
      ends.push(JSON.stringify([plate.height, note.y, at().box]))
      s.done()
    }
    if (ends[0] !== ends[1]) wrong.push(`${w} ${name}: it ends otherwise when the room goes first: ${ends.join(' / ')}`)
  }
  assert.ok(grew > 5, `${grew} frames grew`)
  assert.deepEqual(wrong, [])
})

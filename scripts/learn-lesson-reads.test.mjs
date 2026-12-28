// The lesson step is read, not squinted at (owner 2026-12-27: "everything should feel like high quality"). Before: a
// lesson's words drew at 3 to 5 px at 1440 by 900 and 2 to 3 px at 390 at the stop's rest, with the next question's board
// in view under it. Every step of every library course is framed here with the engine camera's own sums, in the room the
// course bar and the buttons leave, and its words are measured.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cameraFor, viewboxFor } from 'slateboxjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { cleanBeats, playedBeats } from '../web/app/imports/api/common/learn/course-journey.mjs'
import { phoneSlate, phoneStep } from '../web/app/imports/api/common/learn/course-phone-play.mjs'
import { stepTarget } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { matteBox } from '../web/app/imports/ui/components/presentations/learnMode.mjs'

/** The course bar at the top, and the check strip a question's stop has under it. */
const BAR = 72, STRIP = 42
const SCREENS = [{ w: 1440, h: 900, least: 18 }, { w: 390, h: 844, least: 16 }]
/** Stops that show the course from far out. */
const WIDE = new Set(['overview', 'map', 'frame', 'door'])
/** What is read once, small, by whoever wants it: who said it, a file's name, its license, and lines of code. */
const FINE = /__(?:quote-by|by|meta|license|file|l\d+|n\d+|foot)$/
const COMPILED = LIBRARY_COURSES.map((e) => ({ slug: e.slug, entry: e, out: compileCourse(e.script, { path: e.steps }) }))

/** A slate and its tour as a screen plays them: on a phone, its own column. */
function played(out, screen) {
  const phone = screen.w < 600
  const slates = new Map(out.slates.map((s) => {
    const json = { nodes: s.nodes.map((n) => ({ words: n.text, options: { id: n.id, xPos: n.x, yPos: n.y, width: n.width, height: n.height, fontSize: n.style?.fontSize } })) }
    const laid = phone ? phoneSlate(json, s.boards) : { json, stops: {} }
    return [s.key, { stops: laid.stops, notes: laid.json.nodes.map((n) => ({ id: n.options.id, text: n.words, x: n.options.xPos, y: n.options.yPos, width: n.options.width, height: n.options.height, size: n.options.fontSize })) }]
  }))
  const steps = out.tour.steps.map((s) => (slates.get(s.slate).stops[s.id] ? phoneStep(s, slates.get(s.slate).stops[s.id]) : s))
  return { slates, steps, phone }
}
/** What the presenter's camera shows at a beat (livePresenter adjust: a phone fills its width, the bar kept clear). */
function shown(step, beat, screen) {
  const phone = screen.w < 600
  const box = beat.rest ? beat.box || step.box : beat.box
  const target = stepTarget({ box, camera: { fill: phone ? 0.96 : beat.rest ? step.camera.fill : beat.fill }, deep: step.deep || beat.move === 'push' }, {})
  const top = BAR + 12 + (step.gate || step.boards ? STRIP : 0)
  const view = { w: screen.w, h: screen.h }
  const rect = viewboxFor(cameraFor(target.bbox, view, { ...target, top: Math.max(target.top, top) }), view)
  return { box, rect, k: screen.w / rect.width, top, bottom: target.bottom }
}
const meets = (n, b) => n.x + n.width > b.x + 1 && n.x < b.x + b.width - 1 && n.y + n.height > b.y + 1 && n.y < b.y + b.height - 1
const boxOf = ({ x, y, width, height }) => ({ x, y, width, height })
/** The beats a person reads at: a stop's rest, a lesson's further pages, a push into its paper. */
const readBeats = (step, phone) => playedBeats(step, { phone }).filter((b) => b.rest || b.page || (b.move === 'push' && b.after))

for (const screen of SCREENS) {
  test(`at ${screen.w} by ${screen.h} every lesson, chapter, paper and question of every course is read at ${screen.least} px, whole and alone`, () => {
    const small = [], cut = [], crowded = []
    let read = 0
    for (const { slug, out } of COMPILED) {
      const { slates, steps, phone } = played(out, screen)
      for (const step of steps.filter((s) => !WIDE.has(s.kind))) {
        const notes = slates.get(step.slate).notes.filter((n) => n.text)
        for (const beat of readBeats(step, phone)) {
          const { box, rect, k, top, bottom } = shown(step, beat, screen)
          const at = `${slug} ${step.id} ${beat.id}`
          // within a twentieth: a page's height decides the last pixel. On a phone a question stands with its whole board, so
          // a tall board sets how close both are framed
          const least = phone && (step.gate || step.boards) ? 13 : screen.least * 0.95
          assert.ok(k > 0.2 && k < 4, `${at}: framed at ${k}`)
          for (const n of notes.filter((q) => meets(q, box))) {
            read += 1
            // reading text: more than a label
            if (n.text.length >= 40 && !FINE.test(n.id) && n.size * k < least) small.push(`${at} ${n.id} ${(n.size * k).toFixed(1)}`)
            const y0 = (n.y - rect.y) * k, y1 = y0 + n.height * k, x0 = (n.x - rect.x) * k, x1 = x0 + n.width * k
            if (x0 < -1 || x1 > screen.w + 1 || y0 < top - 1 || y1 > screen.h - bottom + 1) cut.push(`${at} ${n.id}`)
          }
          // the player lays the era's ground over everything around it (learnMode.mjs matteBox)
          if (matteBox(step, beat, screen.w) !== (beat.rest ? step.box : beat.box) && !(beat.rest && step.narrow)) crowded.push(at)
        }
      }
    }
    assert.ok(read > 4000, `${read} notes measured`)
    assert.deepEqual(cut.slice(0, 8), [], `${cut.length} notes cut, or under the bar or the buttons`)
    assert.deepEqual(crowded.slice(0, 8), [], `${crowded.length} stops show their neighbors`)
    assert.deepEqual(small.slice(0, 8), [], `${small.length} notes under ${screen.least} px`)
  })
}

test('a lesson too long for one page goes on to the next before anything else, says every word once, and none stands on two pages', () => {
  let long = 0
  for (const { slug, entry, out } of COMPILED) {
    const notes = out.slates.flatMap((s) => s.nodes)
    for (const x of entry.script.steps.filter((s) => s.kind === 'exhibit')) {
      const step = out.tour.steps.find((s) => s.id === x.id)
      const own = notes.filter((n) => String(n.id).startsWith(`${x.id}__`) && n.text)
      for (const said of [x.title, x.whatChanged, x.whyItMattered, x.quote && `“${x.quote.text}”`, x.beforeAfter?.before, x.beforeAfter?.after].filter(Boolean)) {
        assert.equal(own.filter((n) => n.text === said.trim()).length >= 1, true, `${slug} ${x.id}: ${said.slice(0, 40)}`)
      }
      // (its list of sources is a page of its own, after its paper: the test under this one)
      const tray = notes.find((n) => n.id === `${x.id}__sources`)
      const pages = (step.beats || []).filter((b) => b.page && !(tray && meets(tray, b.box)))
      if (!pages.length) continue
      long += 1
      const rest = step.beats.findIndex((b) => b.rest)
      assert.deepEqual(step.beats.slice(rest + 1, rest + 1 + pages.length), pages, `${slug} ${x.id}: its pages come right after its first`)
      const boxes = [step.box, ...pages.map((b) => b.box)]
      const facts = own.filter((n) => /__fact\d+$/.test(n.id))
      for (const n of facts) assert.equal(boxes.filter((b) => meets(n, b)).length, 1, `${slug} ${n.id}: on one page`)
      // the deck a course is played from keeps them (server/methods/presentationDeck.mjs)
      assert.equal(cleanBeats(step.beats).filter((b) => b.page).length, step.beats.filter((b) => b.page).length)
    }
  }
  assert.ok(long > 10, `${long} lessons of more than one page`)
})

for (const screen of SCREENS) {
  test(`at ${screen.w} by ${screen.h} every source a course links is framed by one of its steps, so Tab and a thumb reach it`, () => {
    const lost = []
    let links = 0, listed = 0
    for (const { slug, out } of COMPILED) {
      const { slates, steps, phone } = played(out, screen)
      const linked = new Map()
      for (const s of out.slates) for (const n of s.nodes.filter((q) => q.style?.link)) {
        links += 1
        const at = slates.get(s.key).notes.find((q) => q.id === n.id)
        const frames = steps.filter((q) => q.slate === s.key && !WIDE.has(q.kind)).flatMap((q) => readBeats(q, phone).map((b) => ({ id: q.id, box: b.rest ? q.box : b.box })))
        // (as the presenter has it, livePresenter inStop: a control is the frame's that holds its middle)
        const mx = at.x + at.width / 2, my = at.y + at.height / 2
        const holding = frames.filter(({ box }) => mx >= box.x && mx <= box.x + box.width && my >= box.y && my <= box.y + box.height)
        if (/__src\d+__card$/.test(n.id)) listed += 1
        linked.set(n.id, holding.length)
      }
      for (const [id, frames] of linked) if (!frames) lost.push(`${slug} ${id}`)
    }
    assert.ok(links > 180 && listed > 60, `${links} links, ${listed} of them on a list of sources`)
    assert.deepEqual(lost.slice(0, 8), [], `${lost.length} sources no step frames`)
  })
}

test('a question stands on a plate as wide as it needs: its board is never lost in the middle of an empty one', () => {
  const lost = []
  for (const { slug, out } of COMPILED) for (const s of out.slates) for (const b of s.boards.filter((q) => q.plate)) {
    const plate = s.nodes.find((n) => n.id === b.plate)
    // as wide as the board and its margins, or narrower than a screen framing it by its height would show
    const byHeight = plate.height * (1440 * 0.95) / (704 * 0.95)
    if (b.footprint.width < plate.width * 0.75 && plate.width > byHeight + 130 && plate.width > 1000) lost.push(`${slug} ${b.id} ${b.footprint.width} on ${plate.width}`)
  }
  assert.deepEqual(lost.slice(0, 8), [])
})

test('a phone gets the whole lesson in its own column: no page taller than it shows at full size, no two parts on top of each other', () => {
  for (const { slug, entry, out } of COMPILED) {
    const { slates, steps } = played(out, SCREENS[1])
    for (const x of entry.script.steps.filter((s) => ['exhibit', 'chapter', 'video', 'exercise'].includes(s.kind))) {
      const step = steps.find((s) => s.id === x.id)
      assert.equal(step.phone, true, `${slug} ${x.id}: on the phone's column`)
      const boxes = [step.box, ...(step.beats || []).filter((b) => b.page).map((b) => b.box)]
      // (a phone shows about 1050 at full width; a long paper is framed from a little further out, which the first test measures)
      for (const b of boxes) assert.ok(b.width === 580 && b.height <= 1160, `${slug} ${x.id}: a page ${b.width} by ${b.height}`)
      const own = slates.get(step.slate).notes.filter((n) => n.text && String(n.id).startsWith(`${x.id}__`) && !/__(?:before|after)$/.test(n.id))
      own.forEach((a, i) => own.slice(i + 1).forEach((b) => assert.ok(!(Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 6 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 6), `${slug}: ${a.id} on ${b.id}`)))
    }
  }
})

test('the first question of a check is framed about as close as if it stood alone: the check\'s own line costs it little', () => {
  const far = []
  let read = 0
  for (const { slug, out } of COMPILED) {
    const { slates, steps } = played(out, SCREENS[0])
    for (const step of steps.filter((s) => s.kind === 'eraCheck' && steps.some((q) => q.id === `${s.id}~q2`))) {
      const rest = readBeats(step, false).find((b) => b.rest)
      const { box, k } = shown(step, rest, SCREENS[0])
      const own = slates.get(step.slate).notes.find((n) => /__plate$/.test(n.id) && n.id !== `${step.id}__plate` && meets(n, box))
      const alone = shown({ ...step, box: boxOf(own) }, { ...rest, box: boxOf(own) }, SCREENS[0]).k
      read += 1
      if (k < Math.min(0.85, alone * 0.86)) far.push(`${slug} ${step.id} ${(k / alone).toFixed(2)}`)
    }
  }
  assert.ok(read > 60, `${read} checks of several questions`)
  // and what it takes to pass is read there, on a wide screen: nothing else says it
  let lines = 0
  for (const { slug, out } of COMPILED) for (const step of out.tour.steps.filter((s) => s.kind === 'eraCheck' && out.tour.steps.some((q) => q.id === `${s.id}~q2`))) {
    lines += 1
    const line = out.slates.find((s) => s.key === step.slate).nodes.find((n) => n.id === `${step.id}__prompt`)
    assert.ok(line.y >= step.box.y && line.y + line.height <= step.box.y + step.box.height, `${slug} ${step.id}`)
  }
  assert.equal(lines, read)
  assert.deepEqual(far, [])
})

test('on a phone a line of code with one long word is read as large as the others: the engine breaks it at its points', () => {
  const small = []
  let long = 0
  for (const { slug, out } of COMPILED) for (const n of [...played(out, SCREENS[1]).slates.values()].flatMap((s) => s.notes).filter((q) => /__code__l\d+$/.test(q.id) && q.text)) {
    // as the engine wraps (core/wrapText.ts): a word up to twice the line is shrunk whole, a longer one breaks after / . - _ ? & = #
    const room = (n.width - 10) / (n.size * 0.6)
    const pieces = n.text.trim().split(' ').flatMap((w) => (w.length > 2 * room ? w.split(/(?<=[/.\-_?&=#])(?=.)/u) : [w]))
    const widest = Math.max(...pieces.map((w) => w.length))
    if (n.text.trim().split(' ').some((w) => w.length > room)) long += 1
    if (widest > room / 0.85) small.push(`${slug} ${n.id} drawn at ${(room / widest).toFixed(2)}`)
  }
  assert.ok(long >= 2, `${long} lines with a long word`)
  assert.deepEqual(small, [])
})

test('a long line of code, a credit and a video\'s caption take the rows they wrap to, and what follows stands under them', () => {
  let wrapped = 0
  for (const { slug, out } of COMPILED) for (const phone of [false, true]) {
    const { slates } = played(out, SCREENS[phone ? 1 : 0])
    for (const n of [...slates.values()].flatMap((s) => s.notes).filter((q) => /__(?:code__l\d+|code__license|quote-by|caption)$/.test(q.id) && q.text && !/__code__caption$/.test(q.id))) {
      // a monospace letter is 0.6 of its size wide, and its row 1.45 tall in code, 1.3 elsewhere: the fewest rows its letters fit in
      const least = Math.ceil((n.text.trim().length * 0.6 * n.size) / n.width)
      if (least > 1) wrapped += 1
      assert.ok(n.height >= least * n.size * (/__l\d+$/.test(n.id) ? 1.4 : 1.25), `${slug} ${n.id}${phone ? ' on a phone' : ''}: ${least} rows in ${n.height}`)
    }
  }
  assert.ok(wrapped > 10, `${wrapped} lines wrap`)
})

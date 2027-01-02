// A course stop on a phone (phone-layout, 2026-12-04): stations were 1200 to 1800 wide, so a phone framing one edge to
// edge drew its words at 4 to 6px. The compiler now lays out every station again for a narrow screen (course-phone.mjs)
// and keeps it on its board record as `phone`; the player moves the same notes there and attaches the same board in the
// engine's narrow learn arrangement (course-phone-play.mjs). Proven here on every board both courses compile to (prod
// and TEST seeds): every station has its phone station, beside the slate and clear of it and of each other, the board
// inside its plate, framed close enough to read; the player applies it to the same notes and boards only on a phone;
// and the tall desktop stations (an estimate, a tree) are framed close enough at 1440 to read at about 13px.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { axisLayout } from 'slateboxjs/boards/axis'
import { nestLayout } from 'slateboxjs/boards/nest'
import { LIBRARY_COURSES, seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { forClient, STATION_FILL } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { boardFootprint } from '../web/app/imports/api/common/learn/course-layout.mjs'
import { PHONE, PHONE_CHROME, FLOW_ACROSS, axisLessonSize, calloutWidth, withStations } from '../web/app/imports/api/common/learn/course-phone.mjs'
import { PHONE_MAX_WIDTH, phoneSlate, phoneTour, playsPhone, restation } from '../web/app/imports/api/common/learn/course-phone-play.mjs'
import { courseSlateDoc, courseSlatePlan } from '../web/app/server/learn/course-publish.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { validateWorkshop } from 'slateboxjs/workshops/model'

const app = (p) => readFileSync(new URL('../web/app/' + p, import.meta.url), 'utf8')
const ENTRIES = [...LIBRARY_COURSES.map((e) => ['prod', e]), ...seededLibraryCourses('test').map((e) => ['test', e])]
const COMPILED = ENTRIES.map(([env, entry]) => ({ env, slug: entry.slug, c: compiledCourse(entry) }))
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const inside = (inner, outer, slack = 0) => inner.x >= outer.x - slack && inner.y >= outer.y - slack && inner.x + inner.width <= outer.x + outer.width + slack && inner.y + inner.height <= outer.y + outer.height + slack
/** The stops that answer on a board (its gate, or one of its boards). */
const stopsOf = (tour, id) => tour.steps.filter((s) => s.gate?.component === id || (s.boards || []).includes(id))
/** A phone of 390 x 844 shows the slate between the course bar and strip (about 175px) and the controls (about 110px). */
const PHONE_VIEW = { width: 390, height: 844 - 175 - 110 }
const phoneScale = (box) => Math.min(PHONE_VIEW.width * 0.96 / box.width, PHONE_VIEW.height * 0.96 / box.height)

test('every station board of both courses has its phone station: origin, narrow learn arrangement, its notes and its stops', () => {
  for (const { env, slug, c } of COMPILED) {
    for (const slate of c.slates) {
      for (const b of slate.boards) {
        const where = `${env}/${slug} ${b.id}`
        assert.ok(b.phone?.origin, `${where}: a phone station`)
        assert.equal(b.phone.chrome, PHONE_CHROME, where)
        if (b.model.kind === 'axis' || b.model.kind === 'nest') assert.deepEqual(b.phone.layout, { narrow: true, width: PHONE.board }, where)
        else assert.ok(b.phone.layout.lanesPerRow || b.phone.stations || (b.model.lanes.length === 1 && b.phone.layout.laneWidth === PHONE.board), `${where}: columns to a row, a flow's slots ${FLOW_ACROSS} across, or one column the board's width`)
        // the notes it moves are the station's own (or, for a group's first question and the finale, its unit's), and exist
        const ids = new Set(slate.nodes.map((n) => n.id))
        for (const id of Object.keys(b.phone.notes)) assert.ok(ids.has(id), `${where}: moves ${id}, a note on the slate`)
        if (b.plate && Object.keys(b.phone.notes).length) assert.ok(b.phone.notes[b.plate], `${where}: its own plate moves with it`)
      }
      // every stop that answers on a board is framed on a phone
      for (const step of c.tour.steps.filter((s) => s.slate === slate.key && (s.gate?.component || s.boards?.length))) {
        const framed = slate.boards.some((b) => b.phone.stops[step.id])
        assert.ok(framed, `${env}/${slug} ${step.id}: framed on a phone`)
      }
    }
  }
})

test('the phone column stands beside the slate, clear of it; its stations clear of each other, every board inside its plate', () => {
  for (const { env, slug, c } of COMPILED) {
    for (const slate of c.slates) {
      const right = Math.max(...slate.nodes.map((n) => n.x + n.width))
      const units = slate.boards.map((b) => ({ b, box: Object.values(b.phone.stops)[0] })).filter((u) => u.box)
      for (const { b, box } of units) {
        assert.ok(box.x > right, `${env}/${slug} ${b.id}: right of everything the slate holds`)
        for (const o of units) if (o.b !== b) assert.ok(!overlaps(box, o.box), `${env}/${slug} ${b.id} clear of ${o.b.id}`)
      }
      for (const b of slate.boards) {
        const plate = b.phone.notes[b.plate] || Object.values(slate.boards.find((o) => Object.values(o.phone.notes).length && o.phone.notes[b.plate])?.phone.notes || {})[0]
        const own = Object.values(b.phone.stops)[0] || slate.boards.map((o) => Object.values(o.phone.stops)[0]).find((s) => s && inside({ ...b.phone.origin, width: 1, height: 1 }, s))
        assert.ok(own, `${env}/${slug} ${b.id}: inside a phone stop`)
        // the board's drawn box (its own narrow learn geometry) stays inside its stop
        let size = null
        if (b.model.kind === 'axis') size = axisLessonSize(b.model, b.phone.layout)
        else if (b.model.kind === 'nest') size = nestLayout(b.model, { ...b.phone.layout, lesson: true })
        else if (!b.phone.stations) size = boardFootprint(b.model, b.phone.style, b.phone.layout)
        if (size) assert.ok(inside({ ...b.phone.origin, width: size.width, height: size.height }, own, 1), `${env}/${slug} ${b.id}: its board inside its phone stop`)
        assert.ok(plate, `${env}/${slug} ${b.id}: a plate on the phone`)
      }
    }
  }
})

test('a phone frames every station close enough to read: a board\'s words at 18 or more, at 11px or more on a 390 phone', () => {
  const rows = []
  for (const { env, slug, c } of COMPILED) {
    for (const slate of c.slates) {
      for (const b of slate.boards) {
        for (const [stopId, box] of Object.entries(b.phone.stops)) {
          const s = phoneScale(box)
          rows.push({ env, slug, stopId, s })
          // the words of a board on a phone: a kit's narrow learn type (18), a board of columns' 20 and counters at 18
          const small = b.model.kind === 'axis' ? axisLayout(b.model, { ...b.phone.layout, lesson: true }).parts.find((p) => p.name.startsWith('card-'))?.fontSize ?? 18
            : b.model.kind === 'nest' ? 19 : Math.min(b.phone.style.fontSize, b.phone.style.captionFontSize)
          assert.ok(small >= 18, `${env}/${slug} ${stopId}: a board's words at ${small}`)
          // a station (not the finale's card over its rating) is never framed from further out than about 0.45
          if (!stopId.startsWith('f-')) assert.ok(s >= 0.44, `${env}/${slug} ${stopId}: framed at ${s.toFixed(2)} on a phone`)
        }
      }
    }
  }
  // most of a course's stops are framed at 0.6 or closer (its words at 11px and more)
  const close = rows.filter((r) => r.s >= 0.6).length
  assert.ok(close / rows.length >= 0.6, `${close} of ${rows.length} phone stops framed at 0.6 or closer`)
})

test('a phone station is the same board: the same model the server grades (a flow restationed only in the player)', () => {
  for (const { c } of COMPILED) {
    const client = forClient(c)
    for (const slate of client.slates) for (const b of slate.boards) {
      assert.equal(b.phone.model, undefined, `${b.id}: no second model`)
      if (b.phone.stations) {
        const moved = withStations(b.model, b.phone.stations)
        assert.deepEqual(moved.lanes.map((l) => l.id), b.model.lanes.map((l) => l.id))
        assert.deepEqual(moved.cards, b.model.cards)
        assert.ok(Object.values(b.phone.stations).every((st) => st.row <= 2 && st.column < FLOW_ACROSS))
      }
    }
  }
})

test('the publisher keeps a board\'s phone station on its record, as any learn field (never on the notes)', () => {
  const { c } = COMPILED[0]
  const slate = c.slates[0]
  const doc = courseSlateDoc(slate, { ids: { slateId: 's1', shareId: 'sh1' }, itemId: 'i', version: 1, now: new Date(0), applyPlan: applyPlanToJSON, validate: validateWorkshop })
  const records = [doc.creative?.learn, ...Object.values(doc.boards || {}).map((r) => r.learn)].filter(Boolean)
  assert.ok(records.length && records.every((l) => l.phone?.origin), 'every board record keeps phone')
  assert.ok(!courseSlatePlan(slate).some((op) => JSON.stringify(op).includes('"phone"')), 'no note carries it')
})

test('a flow on a phone goes level or straight down from slot to slot, never slanting across the board', () => {
  let flows = 0
  for (const { slug, c } of COMPILED) for (const slate of c.slates) for (const b of slate.boards.filter((one) => one.phone?.stations)) {
    const at = b.model.lanes.filter((l) => l.id !== b.model.quiz.tray).map((l) => b.phone.stations[l.id])
    flows += 1
    for (const [i, to] of at.entries()) if (i) assert.equal(Math.abs(to.column - at[i - 1].column) + Math.abs(to.row - at[i - 1].row), 1, `${slug} ${b.id}: slot ${i} to ${i + 1}`)
  }
  assert.ok(flows > 20, String(flows))
})

test('a tree is told the room its station keeps for it, so it stands in the middle of its plate', () => {
  let trees = 0
  for (const { slug, c } of COMPILED) for (const slate of c.slates) for (const b of slate.boards.filter((one) => one.model.nest?.layout === 'tree' && !slate.nodes.some((n) => n.id === `${one.id.replace(/__board$/, '')}__callout`))) {
    trees += 1
    assert.equal(b.layout?.width, b.footprint.width, `${slug} ${b.id}`)
    const plate = slate.nodes.find((n) => n.id === b.plate)
    assert.ok(Math.abs((b.origin.x - plate.x) - (plate.x + plate.width - b.origin.x - b.footprint.width)) <= 2, `${slug} ${b.id}: as far from the left as from the right`)
  }
  assert.ok(trees > 20, String(trees))
})

test('the player applies it: the same notes moved and resized, each board drawn there, the stops framed there; nothing else', () => {
  const { c } = COMPILED.find((x) => x.slug === 'ai-2010-2026')
  const slate = c.slates[0]
  const json = { options: {}, nodes: slate.nodes.map((n) => ({ options: { id: n.id, xPos: n.x, yPos: n.y, width: n.width, height: n.height, fontSize: n.style.fontSize, text: n.text || '' } })) }
  const specs = slate.boards.map(({ footprint: _f, plate: _p, prompt: _q, ...b }) => b)
  const out = phoneSlate(json, specs)
  assert.equal(out.json.nodes.length, json.nodes.length)
  const estimate = specs.find((b) => b.stepId === 'q-estimate-alexnet')
  const plate = out.json.nodes.find((n) => n.options.id === slate.boards.find((b) => b.id === estimate.id).plate).options
  assert.deepEqual([plate.xPos, plate.yPos, plate.width], [estimate.phone.notes[slate.boards.find((b) => b.id === estimate.id).plate].x, estimate.phone.notes[slate.boards.find((b) => b.id === estimate.id).plate].y, estimate.phone.notes[slate.boards.find((b) => b.id === estimate.id).plate].width])
  const drawn = out.specs.find((b) => b.id === estimate.id)
  assert.deepEqual(drawn.origin, estimate.phone.origin)
  assert.deepEqual(drawn.layout, { narrow: true, width: PHONE.board })
  assert.equal(drawn.chromeMaxScale, PHONE_CHROME)
  assert.equal(drawn.model, estimate.model, 'the same model object')
  assert.deepEqual(out.stops['q-estimate-alexnet'], estimate.phone.stops['q-estimate-alexnet'])
  // a note no station moves is untouched; words and art are never changed
  // (an era's plaque; the timeline a page has at its foot is laid out for the phone with the page)
  const plaque = json.nodes.find((n) => n.options.id === 'era-1__plaque')
  assert.ok(plaque)
  assert.equal(out.json.nodes.find((n) => n.options.id === 'era-1__plaque'), plaque)
  // a lesson is read on the phone's column too (learn-lesson-reads.test.mjs): its page's notes are moved there
  assert.notEqual(out.json.nodes.find((n) => n.options.id === 'x-alexnet__room'), json.nodes.find((n) => n.options.id === 'x-alexnet__room'))
  for (const [i, n] of out.json.nodes.entries()) assert.equal(n.options.text, json.nodes[i].options.text)
  // a flow drawn three across on a phone: its lanes restationed, its cards and grading the same
  const flow = out.specs.find((b) => b.model.lanes?.some((l) => l.station))
  assert.ok(flow.model.lanes.every((l) => l.station.column < FLOW_ACROSS))
  // another question on the same board, its slots named by itself: the same places, in order
  const other = { ...flow.model, lanes: specs.find((b) => b.id === flow.id).model.lanes.map((l) => ({ ...l, id: l.id === flow.model.quiz.tray ? l.id : l.id + '-other' })) }
  assert.deepEqual(restation(other, flow.stations).lanes.map((l) => l.station), flow.model.lanes.map((l) => l.station))
  assert.equal(restation(other, undefined), other, 'a wide screen keeps the flow as it is')
  // the tour: a copy with the phone boxes, the course's own untouched
  const tour = phoneTour(c.tour, out.stops)
  assert.notEqual(tour, c.tour)
  assert.deepEqual(tour.steps.find((s) => s.id === 'q-estimate-alexnet').box, out.stops['q-estimate-alexnet'])
  assert.notDeepEqual(c.tour.steps.find((s) => s.id === 'q-estimate-alexnet').box, out.stops['q-estimate-alexnet'])
  // a slate compiled before phone stations comes back as it was
  const old = phoneSlate(json, specs.map(({ phone: _p, ...b }) => b))
  assert.equal(old.json, json)
  assert.deepEqual(old.stops, {})
})

test('only a phone plays it: under 600px wide; the player decides once and passes a copy of the tour', () => {
  assert.equal(PHONE_MAX_WIDTH, 600)
  assert.ok(playsPhone(390) && playsPhone(360) && !playsPhone(600) && !playsPhone(1440) && !playsPhone(0))
  const player = app('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const phone = playsPhone\(/)
  assert.match(player, /if \(phone\) \{[^}]*\(\{ json, boards \} = layOnPhone\(\{ json, boards \}, deck\.steps\)\)/)
  assert.match(player, /host, Slatebox, slateJSON, deck, slateKey: first/)
  const presenter = app('imports/ui/components/presentations/livePresenter.mjs')
  assert.match(presenter, /chromeMaxScale: Number\.isFinite\(spec\.chromeMaxScale\) \? spec\.chromeMaxScale : 1\.6/)
  // the builder's slate never reads a phone station (an editor's view); its preview does: there the author takes the course as a learner
  assert.doesNotMatch(app('imports/ui/components/learn/builder/CourseLiveSlate.jsx'), /phoneSlate|course-phone-play/)
  // the check strip leaves out its how-to line on a phone (the board's own line says it); a grade still shows
  const strip = app('imports/ui/components/learn/CheckBar.jsx')
  assert.match(strip, /const hintOnly = !visitor && !said && !graded && !note/)
  assert.match(strip, /'@media \(max-width: 599\.95px\)': \{ display: 'none' \}/)
})

test('at 1440 an estimate and a tree are framed close enough to read at about 13px (they were 9 to 10)', () => {
  // the desktop player: 1440 x 900, the course bar and a graded stop's strip over it (about 175px), the controls under it
  const view = { width: 1440, height: 900 - 175 - 50 }
  for (const { env, slug, c } of COMPILED) {
    for (const step of c.tour.steps) {
      const id = step.gate?.component || step.boards?.[0]
      if (!id) continue
      const b = c.slates.flatMap((s) => s.boards).find((x) => x.id === id)
      if (!['estimate', 'tree'].includes(b.kind)) continue
      assert.equal(step.camera.fill, STATION_FILL, `${step.id}: a station is framed close`)
      const s = Math.min(view.width * STATION_FILL / step.box.width, view.height * STATION_FILL / step.box.height)
      // the smallest words each kit draws in learn mode: an estimate's chips, tray and counter at 19 (its ticks 20); a
      // tree's cards at 18
      const least = b.kind === 'estimate' ? Math.min(...axisLayout(b.model, { lesson: true }).parts.filter((p) => p.fontSize).map((p) => p.fontSize)) : 18
      assert.ok(s * least >= 12.5, `${env}/${slug} ${step.id}: framed at ${s.toFixed(3)} (${(s * least).toFixed(1)}px)`)
    }
  }
})

test('an estimate\'s station holds it at its tallest: its tray waiting in the spread\'s room, or answered with the spread', () => {
  for (const { c } of COMPILED) {
    for (const b of c.slates.flatMap((s) => s.boards).filter((x) => x.kind === 'estimate')) {
      const waiting = axisLayout(b.model, { lesson: true })
      assert.ok(waiting.histTop !== null, `${b.id}: keeps room for the class's spread`)
      assert.ok(waiting.trayTop < waiting.histTop + 86, `${b.id}: its tray waits in the spread's room`)
      assert.ok(b.footprint.height >= axisLessonSize(b.model).height, `${b.id}: its station holds it answered too`)
    }
  }
})

// ---- review fixes (phone-layout review, 2026-12-04): measured in the real player at 390 and 1440
test('a phone callout holds its words on one line ("Question 2 of 3" wrapped to two in 220)', () => {
  for (const { env, slug, c } of COMPILED) {
    for (const slate of c.slates) {
      const text = new Map(slate.nodes.map((n) => [n.id, n.text || '']))
      for (const b of slate.boards) {
        for (const [id, g] of Object.entries(b.phone.notes)) {
          if (!id.endsWith('__callout')) continue
          const words = text.get(id)
          assert.ok(g.width >= calloutWidth(words) && g.width >= words.length * 0.74 * PHONE.callout.size + 48, `${env}/${slug} ${id}: "${words}" in ${g.width}`)
          assert.ok(g.width <= PHONE.width - 2 * PHONE.pad, `${env}/${slug} ${id}: inside its plate`)
          const plate = b.phone.notes[id.replace('__callout', '__plate')]
          if (plate) assert.ok(Math.abs(g.x + g.width / 2 - (plate.x + PHONE.width / 2)) < 2, `${env}/${slug} ${id}: centred on its plate`)
        }
      }
    }
  }
})

test('a phone station is the phone\'s width: columns wrapped into rows never widen it (a finale\'s six ratings were 626)', () => {
  for (const { env, slug, c } of COMPILED) {
    for (const slate of c.slates) {
      for (const b of slate.boards) {
        if (b.model.lanes?.some((l) => l.station)) continue
        for (const [id, box] of Object.entries(b.phone.stops)) assert.equal(box.width, PHONE.width, `${env}/${slug} ${id}: ${box.width} wide`)
      }
    }
  }
  // the measure itself: six columns three to a row are three columns wide and two rows tall
  const six = { version: 1, title: 'Rate', lanes: [1, 2, 3, 4, 5, 6].map((n) => ({ id: 'l' + n, label: 'Lane ' + n })), cards: [{ id: 'c', laneId: 'l1', label: 'Me' }] }
  const five = { ...six, lanes: six.lanes.slice(0, 5) }
  const layout = { lanesPerRow: 3, laneWidth: 170 }
  assert.equal(boardFootprint(six, {}, layout).width, boardFootprint(five, {}, layout).width)
  assert.equal(boardFootprint(six, {}, layout).height, boardFootprint(five, {}, layout).height)
})

test('columns on a phone: a ranking side by side; a check whose answer holds a word too long to wrap, two to a row', () => {
  const boards = COMPILED.flatMap(({ c }) => c.slates.flatMap((s) => s.boards))
  for (const b of boards.filter((x) => x.kind === 'rank')) assert.equal(b.phone.layout.lanesPerRow, 2, `${b.id}: tray and order side by side`)
  const cisa = boards.find((b) => (b.model.quiz?.questions || []).some((q) => (q.labels || []).some((l) => /report@cisa\.gov/.test(l))))
  assert.ok(cisa, 'the incident check is in the TEST seed')
  assert.equal(cisa.phone.layout.lanesPerRow, 2)
  for (const b of boards.filter((x) => x.phone.layout?.lanesPerRow === 3)) {
    const names = [...(b.model.quiz?.questions || []).flatMap((q) => q.labels || []), ...b.model.lanes.map((l) => l.label)]
    assert.ok(names.every((n) => String(n).split(/\s+/).every((w) => w.length <= 11)), `${b.id}: every name wraps in a third of the row`)
  }
})

test('a check group on a phone: its own plate stands clear of the first question\'s stop (no sliver under the strip)', () => {
  for (const { env, slug, c } of COMPILED) {
    for (const slate of c.slates) {
      for (const b of slate.boards) {
        for (const [id, g] of Object.entries(b.phone.notes)) {
          const stop = Object.values(b.phone.stops)[0]
          if (!id.endsWith('__plate') || !stop || g.y + g.height > stop.y) continue
          assert.ok(stop.y - (g.y + g.height) >= 200, `${env}/${slug} ${id}: ${stop.y - (g.y + g.height)} above its first question`)
        }
      }
    }
  }
})

test('every graded stop is framed under the docked strip, a check group\'s earlier questions too (their board is in step.boards)', () => {
  const player = app('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const id = step\?\.gate\?\.component \|\| step\?\.boards\?\.\[0\]/)
  // the strip's own room under the course bar: it is tucked STRIP_TUCK up into the bar, and placed by the same constant
  assert.match(player, /stripRef\.current - STRIP_TUCK \+ 8/)
  assert.match(player, /<CheckBar check=\{taking\} top=\{Math\.max\(0, barHeight - STRIP_TUCK\)\}/)
})

test('a tree on a phone: its station holds the outline answered (every card a row), not only its start', () => {
  for (const { env, slug, c } of COMPILED) {
    for (const b of c.slates.flatMap((s) => s.boards).filter((x) => x.model.kind === 'nest')) {
      const root = b.model.cards.find((card) => card.role === 'root')
      const answered = validateWorkshop({ ...b.model, cards: b.model.cards.map((card) => (card.laneId === 'tray' ? { ...card, laneId: root.laneId, parentId: root.id } : card)) })
      const drawn = nestLayout(answered, { ...b.phone.layout, lesson: true })
      const stop = Object.values(b.phone.stops)[0]
      assert.ok(b.phone.origin.y + drawn.height <= stop.y + stop.height, `${env}/${slug} ${b.id}: the answered outline (${drawn.height}) stays on its stop`)
    }
  }
})

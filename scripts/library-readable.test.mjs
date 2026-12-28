// Every presentation in the library's gallery, step by step, on a wide screen and on a phone: there is time to read it, nothing that is
// lit is cut, nothing stands there as a ghost, and no letters are too small. One rule for all of them, measured on the camera the player uses:
// library-decks/reading.mjs (time), presentationCamera.mjs and the engine's cameraFor (what is on the screen), livePresenter.mjs (what is lit).
// Run: node --import ./scripts/one-engine.mjs --test scripts/library-readable.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { MOST_WORDS, WORDS_A_MINUTE, countWords, newWords, readMs, timed, wordsOn } from '../web/app/imports/api/common/library-decks/reading.mjs'
import { BRIEF_BOARDS } from '../web/app/imports/api/common/library-decks/brief-boards.mjs'
import { SHOWCASE_BOARDS } from '../web/app/imports/api/common/library-decks/showcase-boards.mjs'
import { BRIEF_TALKS, LIBRARY_TALKS, SHOWCASE_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { lineWidth } from '../web/app/imports/api/common/library-talks/type.mjs'
import { emphasis } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { litOnScreen, placesOn, stepForScreen, stepTarget } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { slateNoteBoxes } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { composed, notesOf } from '../web/app/imports/ui/components/presentations/video/compose.mjs'
import { SHAPES } from '../web/app/imports/ui/components/presentations/video/plan.mjs'

const from = createRequire(new URL('../web/app/package.json', import.meta.url)), { applyPlanToJSON } = from('slateboxjs/operations'), { cameraFor } = from('slateboxjs')
// what the player's bar keeps at the foot of the screen, and the smallest letters there may be
const SCREENS = [{ w: 1440, h: 900, bar: 68, least: 14 }, { w: 390, h: 844, bar: 60, least: 12 }]
const RISES = 1700

const all = () => new Map([...CATALOG_DECKS, ...LIBRARY_TALKS, ...BRIEF_TALKS, ...BRIEF_BOARDS, ...SHOWCASE_TALKS, ...SHOWCASE_BOARDS].map((entry) => [entry.slug, () => entry.build(applyPlanToJSON, true)]))

/** What is wrong with a presentation: a line for each fault. */
export function faults({ slate, deck }) {
  const notes = new Map(slate.nodes.map(({ options }) => [String(options.id), options])), words = wordsOn(deck.steps, new Map([...notes].map(([id, o]) => [id, o.text]))), out = []
  deck.steps.forEach((step, i) => { const has = step.duration + (step.lift ? RISES : 0); if (i && has < readMs(words[i])) out.push(`${step.id}: ${words[i]} new words in ${has} ms`) })
  for (const screen of SCREENS) {
    const places = placesOn(deck, screen), boxes = slateNoteBoxes(slate.nodes.map(({ options }) => { const at = places.get(String(options.id)); return { options: at ? { ...options, xPos: at.x, yPos: at.y } : options } }), {})
    deck.steps.forEach((written, i) => {
      if (written.lift) return // in 3D the camera finds its own place: scripts/library-scenes.test.mjs, library-talks.test.mjs
      const step = litOnScreen(written, screen, boxes.boxes, { inset: screen.bar }), aim = stepTarget(stepForScreen(written, screen, { boxes: boxes.boxes }), { inset: screen.bar }), eye = cameraFor(aim.bbox, screen, aim), turn = ((eye.roll || 0) * Math.PI) / 180
      const at = (x, y) => { const dx = (x - eye.cx) * eye.scale, dy = (y - eye.cy) * eye.scale; return [dx * Math.cos(turn) - dy * Math.sin(turn) + screen.w / 2, dx * Math.sin(turn) + dy * Math.cos(turn) + screen.h / 2 + (eye.dy || 0)] }
      const levels = emphasis({ ...deck, steps: deck.steps.map((one, k) => (k === i ? step : one)) }, i, [...notes.keys()], boxes), say = (what) => out.push(`${written.id} at ${screen.w}: ${what}`)
      let seen = 0
      const cards = []
      for (const [id, o] of notes) {
        const level = levels.get(id), b = boxes.boxes.get(id), read = countWords(o.text) > 0
        if (!level || !b || id.startsWith('sb-deco')) continue
        const corners = [at(b.x, b.y), at(b.x + b.width, b.y), at(b.x, b.y + b.height), at(b.x + b.width, b.y + b.height)], [left, right] = [Math.min(...corners.map(([x]) => x)), Math.max(...corners.map(([x]) => x))], [top, foot] = [Math.min(...corners.map(([, y]) => y)), Math.max(...corners.map(([, y]) => y))]
        if (right <= 2 || left >= screen.w - 2 || foot <= 2 || top >= screen.h - 2) continue
        seen += 1
        if (level < 0.95) { if (read) say(`${id} is a ghost`); continue }
        // words written on a card stay on it (a told deck's word boxes are as high as their lines: library-decks/told.mjs)
        const fill = (o.backgroundColor || 'transparent').toLowerCase(), under = deck.scenes && read && cards.findLast(({ card }) => b.x >= card.x && b.x < card.x + card.width && b.y >= card.y && b.y < card.y + card.height), on = under && ['transparent', under.fill].includes(fill) && under.card
        const widest = !on ? 0 : Math.max(...String(o.text).split('\n').map((line) => lineWidth(line, o.fontFamily, o.fontWeight, o.fontSize)))
        if (on && b.height < on.height * 0.9 && (b.y + b.height > on.y + on.height + 2 || b.x + Math.min(b.width, widest) > on.x + on.width - 10)) say(`${id} runs off its card`)
        if (fill !== 'transparent' && b.width > 400 && b.height > 100) cards.push({ card: b, fill })
        if (!read) continue
        if (left < -1 || right > screen.w + 1 || top < -1 || foot > screen.h - screen.bar + 1) say(`${id} is cut`)
        else if (o.fontSize * eye.scale < screen.least) say(`${id} has letters of ${(o.fontSize * eye.scale).toFixed(1)} px`)
      }
      if (!seen) say('nothing is there')
    })
  }
  return out
}

test('the rule: 200 words a minute, a second to look, and only words that were not there before', () => {
  assert.equal(WORDS_A_MINUTE, 200)
  assert.equal(readMs(0), 2500)
  assert.equal(readMs(10), 5500)
  assert.ok(readMs(MOST_WORDS) <= 10000, 'the player keeps no step longer than ten seconds')
  assert.equal(countWords('Up 2,000 meters · and → down'), 5)
  const texts = new Map([['a', 'one two'], ['b', 'three'], ['c', '']]), steps = [{ lit: ['a', 'c'], hide: [] }, { lit: 'all', hide: [] }, { lit: ['a'], hide: [] }]
  assert.deepEqual(newWords(steps, texts), [['a'], ['b'], []])
  const [, second, third] = timed(steps.map((step) => ({ ...step, duration: 1000 })), texts)
  assert.deepEqual([second.duration, third.duration], [readMs(1), readMs(0)])
  assert.equal(timed([{ lit: ['a'], hide: [], duration: 1000, lift: {} }], texts)[0].duration, readMs(2) - RISES, 'the player adds the camera\'s rise itself')
})

for (const [slug, build] of all()) test(`${slug}: time to read it, whole, large enough and without ghosts, on a wide screen and on a phone`, () => { assert.deepEqual(faults(build()), []) })

test('each ends on a thought to leave with, never on a page of sources, and nobody reads the word "deck"', () => {
  for (const [slug, build] of all()) {
    const { slate, deck } = build(), last = deck.steps.at(-1), away = new Set(last.hide || []), seen = slate.nodes.map(({ options }) => options).filter((o) => String(o.text || '').trim() && !away.has(String(o.id)) && (last.lit === 'all' || last.lit.includes(String(o.id)))), big = Math.max(...seen.map((o) => o.fontSize))
    for (const o of seen.filter((one) => one.fontSize === big)) assert.doesNotMatch(o.text, /^(sources?\b|adapted from|based on|draws on)/i, `${slug}: what is largest at the end is no source`)
    assert.ok(!seen.some((o) => /^sources?$/i.test(o.text.trim())), `${slug}: no page headed Source`)
    assert.doesNotMatch(last.kicker || '', /^sources?$/i, slug)
    for (const words of [...slate.nodes.map(({ options }) => options.text), ...deck.steps.flatMap((step) => [step.kicker, step.narrative])]) assert.doesNotMatch(String(words || ''), /\bdecks?\b/i, `${slug}: "presentation" is the word`)
  }
})

test('it is every presentation the library shows of ours', () => { assert.equal(all().size, 37) })

/** The words the edge of a tall or square video's picture runs through, and a step's own words that are not in it: a line for each. Flat steps; in 3D the camera finds its own place. */
export function cutInVideo({ slate, deck }, shape) {
  const { page, by, clear } = SHAPES[shape], room = { y: clear.top, w: page.w, h: page.h - clear.top - clear.foot }, all = notesOf(slate.nodes).filter(({ text }) => text), out = []
  const { steps, from } = composed(deck.steps.map((step) => ({ ...step, lift: step.lift && !step.lift.off ? step.lift : null })), slate.nodes, { page, by, room })
  steps.forEach((step, i) => {
    if (step.lift) return
    const place = step.phone?.place ?? {}, tall = shape === 'tall' || (step.phone && !Object.keys(place).length), { box, fill = 0.94 } = tall && step.phone ? step.phone : { box: step.box, fill: step.camera?.fill }
    const k = Math.min((room.w * fill) / box.width, (room.h * fill) / box.height), w = page.w / k, h = page.h / k, x = box.x + box.width / 2 - w / 2, y = box.y + box.height / 2 - (h * (room.y + room.h / 2)) / page.h
    const away = new Set([...(step.hide ?? []), ...(step.aside ?? []), ...(step.cut ?? [])].map(String)), lit = Array.isArray(step.lit) ? new Set(step.lit.map(String)) : null, own = new Set((step.own ?? []).map(String))
    for (const note of all) {
      if (away.has(note.id) || (lit && !lit.has(note.id))) continue
      const b = { ...note.box, ...(tall ? place[note.id] : null) }, whole = b.x >= x - 1 && b.x + b.width <= x + w + 1 && b.y >= y - 1 && b.y + b.height <= y + h + 1, there = b.x < x + w && b.x + b.width > x && b.y < y + h && b.y + b.height > y
      if (!whole && (there || own.has(note.id))) out.push(`${deck.steps[from[i]].id ?? from[i]} ${shape}: ${note.id} is ${there ? 'cut' : 'not there'}`)
    }
  })
  return out
}
test('no video of a gallery presentation cuts its words, and a step always has its own, tall and square', () => {
  const wrong = [...all()].flatMap(([slug, build]) => { const made = build(); return ['tall', 'square'].flatMap((shape) => cutInVideo(made, shape).map((line) => `${slug} ${line}`)) })
  assert.deepEqual(wrong, [])
})

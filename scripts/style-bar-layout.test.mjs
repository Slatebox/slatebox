import assert from 'node:assert/strict'
import test from 'node:test'
import { placeBar, barMode, barOffWords, NOTE_BAR_WIDTH } from '../web/app/imports/api/common/note-style.mjs'
import { cardBar } from '../web/app/imports/api/common/note-style.mjs'
import { POP_FOOT, placePop } from '../web/app/imports/ui/components/stylebar/pop-place.mjs'

const canvas = (left, width, top = 64, height = 836) => ({ left, top, right: left + width, bottom: top + height, width, height })
const frame = (left, top, width = 220, height = 120, topClearance = 52) =>
  ({ kind: 'node', rect: { left, top, width, height, right: left + width, bottom: top + height }, topClearance, moving: false })

test('the bar sits 12px above the top connect dot, centred on the note', () => {
  const f = frame(560, 460)
  const at = placeBar({ frame: f, bar: { width: 714, height: 48 }, canvas: canvas(0, 1440) })
  assert.equal(at.below, false)
  assert.equal(at.top + 48, 460 - 52 - 12)
  assert.equal(at.left, 560 + 110 - 714 / 2)
})

test('with no room above it flips below the note, clear of the bottom dot', () => {
  const f = frame(560, 90)
  const at = placeBar({ frame: f, bar: { width: 714, height: 48 }, canvas: canvas(0, 1440) })
  assert.equal(at.below, true)
  assert.ok(at.top >= 90 + 120 + 12)
})

test('the bar stays inside the visible canvas, never under the panel beside it', () => {
  for (const [width, panel] of [[1440, 0], [1280, 0], [1024, 0], [1024, 344], [1280, 375], [1440, 375]]) {
    const c = canvas(0, width - panel)
    for (const x of [-100, 0, 300, c.right - 80, c.right + 50]) {
      const mode = barMode({ kind: 'note', canvasWidth: c.width })
      const barWidth = NOTE_BAR_WIDTH[mode]
      const at = placeBar({ frame: frame(x, 400), bar: { width: barWidth, height: 48 }, canvas: c })
      // A note wholly off the canvas (behind the panel) has no bar at all.
      if (!at) { assert.ok(x > c.right, `${width}/${panel} at ${x}: hidden while on the canvas`); continue }
      assert.ok(at.left >= c.left + 8, `${width}/${panel} at ${x}: ${at.left}`)
      assert.ok(at.left + barWidth <= c.right - 8, `${width}/${panel} at ${x}: ${at.left + barWidth} > ${c.right}`)
    }
  }
})

test('compact when the full bar is wider than the canvas less 32px; phone under 600px', () => {
  assert.equal(barMode({ kind: 'note', canvasWidth: 1440 }), 'full')
  // The full note bar is 786 wide since it carries the Line button (owner, 2026-11-21; it was 714).
  assert.equal(barMode({ kind: 'note', canvasWidth: 786 + 32 }), 'full')
  assert.equal(barMode({ kind: 'note', canvasWidth: 786 + 31 }), 'compact')
  assert.equal(barMode({ kind: 'note', canvasWidth: 680 }), 'compact')
  assert.equal(barMode({ kind: 'note', canvasWidth: 390, phone: true }), 'phone')
  assert.ok(NOTE_BAR_WIDTH.compact <= 680 - 32)
})

test('a frame that is moving hides the bar; a note scrolled off the canvas hides it', () => {
  assert.equal(placeBar({ frame: { ...frame(560, 460), moving: true }, bar: { width: 714, height: 48 }, canvas: canvas(0, 1440) }), null)
  assert.equal(placeBar({ frame: frame(2000, 460), bar: { width: 714, height: 48 }, canvas: canvas(0, 1440) }), null)
  assert.equal(placeBar({ frame: { kind: 'none', rect: null }, bar: { width: 714, height: 48 }, canvas: canvas(0, 1440) }), null)
})

test('a workshop card: only lanes it may go to, a move per lane, no colour or shape, a reader sees only Ask', () => {
  const workshop = {
    lanes: [{ id: 'ask', label: 'To ask' }, { id: 'int', label: 'Interviewing' }, { id: 'done', label: 'Done' }],
    cards: [{ id: 'c1', label: 'Initech', laneId: 'int' }],
  }
  const destinations = () => [workshop.lanes[0], workshop.lanes[1]]
  const bar = cardBar({ workshop, cardId: 'c1', destinations, editable: true, canEdit: true, author: false, conversation: true })
  assert.deepEqual(bar.lanes.map(l => [l.id, l.here]), [['ask', false], ['int', true]])
  assert.equal(bar.moveLabel, 'Move to: Interviewing')
  assert.deepEqual(bar.controls, ['edit', 'move', 'ask'])
  assert.equal(bar.controls.includes('colour'), false)
  const author = cardBar({ workshop, cardId: 'c1', destinations, editable: true, canEdit: true, author: true, conversation: true })
  assert.deepEqual(author.controls, ['edit', 'move', 'ask', 'remove'])
  const reader = cardBar({ workshop, cardId: 'c1', destinations, editable: false, canEdit: false, author: false, conversation: true })
  assert.deepEqual(reader.controls, ['ask'])
  const noAsk = cardBar({ workshop, cardId: 'c1', destinations, editable: false, canEdit: false, author: false, conversation: false })
  assert.deepEqual(noAsk.controls, [])
})

test('a card bar sits above its lane; with no room there, above the card itself, never below it', () => {
  const card = frame(560, 300, 220, 60, 44)
  const above = placeBar({ frame: card, bar: { width: 438, height: 44 }, canvas: canvas(0, 1440), anchorTop: 200 })
  assert.equal(above.top, 200 - 44 - 12 - 44)
  // No room above the lane: as high as the canvas allows (over as little of the lane title as it can).
  const high = placeBar({ frame: card, bar: { width: 438, height: 44 }, canvas: canvas(0, 1440), anchorTop: 80 })
  assert.equal(high.below, false)
  assert.equal(high.top, 64 + 8)
  // A card right at the top: placed for the card itself.
  const top = placeBar({ frame: frame(560, 90, 220, 60, 44), bar: { width: 438, height: 44 }, canvas: canvas(0, 1440), anchorTop: 70 })
  assert.equal(top.below, true)
})

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height })

test('a line\'s bar covers neither the line nor the notes at its ends', () => {
  // The attack's case: Welcome! at the default spot, Beta to its lower right, the line between them.
  const welcome = rect(658, 447, 123, 69)
  const beta = rect(940, 615, 120, 70)
  const line = { kind: 'line', rect: rect(775, 510, 165, 105), topClearance: 10, moving: false, avoid: [welcome, beta] }
  for (const width of [549, 360]) {
    const at = placeBar({ frame: line, bar: { width, height: 44 }, canvas: canvas(0, 1440) })
    const box = rect(at.left, at.top, width, 44)
    for (const r of [line.rect, welcome, beta]) assert.ok(!overlaps(box, r), `bar ${JSON.stringify(box)} covers ${JSON.stringify(r)}`)
  }
  // The start note at the top edge: no room above anything, so the bar goes below all of it.
  const top = rect(400, 70, 160, 80)
  const end = rect(700, 300, 160, 80)
  const steep = { kind: 'line', rect: rect(560, 110, 140, 230), topClearance: 10, moving: false, avoid: [top, end] }
  const at = placeBar({ frame: steep, bar: { width: 549, height: 44 }, canvas: canvas(0, 1440) })
  const box = rect(at.left, at.top, 549, 44)
  for (const r of [steep.rect, top, end]) assert.ok(!overlaps(box, r), `bar ${JSON.stringify(box)} covers ${JSON.stringify(r)}`)
})

// r12-1214: a retro card selected during a dot vote put its bar (Edit, Move to, Ask Slatebox) over the vote bar's
// Reveal results (TEST: elementFromPoint at Reveal landed outside [data-voting-bar]; the click never landed).
const voteBar = rect(440, 72, 560, 148) // centred at the top of the canvas, under the header (canvas top 64)
const cardBarSize = { width: 438, height: 44 }

test('a card\'s bar keeps clear of the vote bar along the top of the canvas', () => {
  const card = frame(600, 300, 220, 60, 44)
  // Before: placed above the lane, right over the vote bar.
  const old = placeBar({ frame: card, bar: cardBarSize, canvas: canvas(0, 1440), anchorTop: 250 })
  assert.ok(overlaps(rect(old.left, old.top, cardBarSize.width, cardBarSize.height), voteBar), 'the case covers the vote bar without keepClear')
  // After: just under the vote bar, still above the card.
  const at = placeBar({ frame: card, bar: cardBarSize, canvas: canvas(0, 1440), anchorTop: 250, keepClear: [voteBar] })
  const box = rect(at.left, at.top, cardBarSize.width, cardBarSize.height)
  assert.ok(!overlaps(box, voteBar), `bar ${JSON.stringify(box)} covers the vote bar`)
  assert.equal(at.top, voteBar.bottom + 12)
  assert.ok(box.bottom + 12 <= card.rect.top, 'and it still clears the card')
  // A card right under the vote bar: its bar goes below the card, never over Reveal results.
  const close = frame(600, 240, 220, 60, 44)
  const under = placeBar({ frame: close, bar: cardBarSize, canvas: canvas(0, 1440), anchorTop: 230, keepClear: [voteBar] })
  assert.ok(!overlaps(rect(under.left, under.top, cardBarSize.width, cardBarSize.height), voteBar))
  assert.equal(under.below, true)
  // A note's bar, too (a retro card is a note on the canvas).
  const note = frame(560, 200, 220, 80, 52)
  const noteAt = placeBar({ frame: note, bar: { width: 714, height: 48 }, canvas: canvas(0, 1440), keepClear: [voteBar] })
  assert.ok(!overlaps(rect(noteAt.left, noteAt.top, 714, 48), voteBar))
})

test('a picture that fills the canvas: its bar keeps clear of the photo card at the foot', () => {
  // The words card of a photo just added, 76px up from the foot (PhotoLayer.jsx); the picture leaves room nowhere else.
  const card = rect(490, 764, 460, 60)
  const size = { width: 710, height: 44 }
  const tall = frame(430, 118, 582, 728, 44)
  const whole = rect(0, 64, 1440, 772)
  const old = placeBar({ frame: tall, bar: size, canvas: whole })
  assert.ok(overlaps(rect(old.left, old.top, size.width, size.height), card), 'the case covers the card without keepClear')
  const at = placeBar({ frame: tall, bar: size, canvas: whole, keepClear: [card] })
  assert.ok(!overlaps(rect(at.left, at.top, size.width, size.height), card))
  assert.equal(at.top + size.height, card.top - 12)
  // A phone's card is at the top: the bar goes under it, as it did.
  const top = rect(12, 76, 366, 60)
  assert.equal(placeBar({ frame: frame(20, 60, 350, 700, 44), bar: { width: 290, height: 48 }, canvas: canvas(0, 390), keepClear: [top] }).top >= top.bottom + 12, true)
})

test('bars elsewhere, or none, leave the placement as it was', () => {
  const card = frame(600, 300, 220, 60, 44)
  const plain = placeBar({ frame: card, bar: cardBarSize, canvas: canvas(0, 1440), anchorTop: 250 })
  assert.deepEqual(placeBar({ frame: card, bar: cardBarSize, canvas: canvas(0, 1440), anchorTop: 250, keepClear: [] }), plain)
  assert.deepEqual(placeBar({ frame: card, bar: cardBarSize, canvas: canvas(0, 1440), anchorTop: 250, keepClear: [rect(1200, 72, 200, 40)] }), plain)
  assert.deepEqual(placeBar({ frame: card, bar: cardBarSize, canvas: canvas(0, 1440), anchorTop: 250, keepClear: [rect(440, 72, 0, 0), null] }), plain)
})

test('the style bar passes the facilitation bars along the top of the canvas to placeBar, and places again when they resize', async () => {
  const { readFileSync } = await import('node:fs')
  const src = readFileSync(new URL('../web/app/imports/ui/components/stylebar/StyleBar.jsx', import.meta.url), 'utf8')
  assert.match(src, /keepClear: facilitationRects\(\)/)
  assert.match(src, /'\[data-facilitation-bars\]'/)
  assert.match(src, /new ResizeObserver\(/)
  const canvasSrc = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvasSrc, /data-facilitation-bars=""/, 'Canvas.jsx still names the bars StyleBar keeps clear of')
})

// TEST 2026-12-14 (v2.41.0): StyleBar passes the layer's getBoundingClientRect(), a DOMRect whose sides are prototype
// getters. A spread copy of it lost left/right/bottom, the place came out NaN, and NaN !== NaN made StyleBar set its
// place on every render (React #185, the whole app blank) as soon as a card was selected during a vote.
class RectLike {
  constructor(left, top, width, height) { this._r = { left, top, width, height } }
  get left() { return this._r.left }
  get top() { return this._r.top }
  get width() { return this._r.width }
  get height() { return this._r.height }
  get right() { return this._r.left + this._r.width }
  get bottom() { return this._r.top + this._r.height }
}

test('keepClear works with DOMRect-like rects (sides are getters): the place is always finite', () => {
  const card = frame(600, 300, 220, 60, 44)
  const layer = new RectLike(0, 64, 1440, 836)
  assert.equal({ ...layer }.left, undefined, 'a spread of it really does lose the sides')
  const vote = new RectLike(440, 72, 560, 148)
  for (const anchorTop of [250, null]) {
    const at = placeBar({ frame: card, bar: cardBarSize, canvas: layer, anchorTop, keepClear: [vote] })
    assert.ok(Number.isFinite(at.left) && Number.isFinite(at.top), `finite place ${JSON.stringify(at)}`)
    assert.ok(!overlaps(rect(at.left, at.top, cardBarSize.width, cardBarSize.height), rect(440, 72, 560, 148)))
  }
  const close = placeBar({ frame: frame(600, 240, 220, 60, 44), bar: cardBarSize, canvas: layer, anchorTop: 230, keepClear: [vote] })
  assert.ok(Number.isFinite(close.left) && Number.isFinite(close.top))
})

test('StyleBar never stores a NaN place (NaN !== NaN would set it on every render)', async () => {
  const { readFileSync } = await import('node:fs')
  const src = readFileSync(new URL('../web/app/imports/ui/components/stylebar/StyleBar.jsx', import.meta.url), 'utf8')
  assert.match(src, /Number\.isFinite\(place\.left\) && Number\.isFinite\(place\.top\)/)
})

// The check of 2026-12-24: on a phone with Ask Slatebox open the bar lay over the very line being typed.
test('while somebody types the bar never lies over the words: another place, or it waits until they are done', () => {
  const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height })
  const meets = (at, bar, one) => at.left < one.right && at.left + bar.width > one.left && at.top < one.bottom && at.top + bar.height > one.top
  const bar = { width: 290, height: 60 }
  let waited = 0
  // 520 x 720, 390 x 844 and 320 x 568 with the chat open, 844 x 390 with it open and closed; one to six lines, wherever the note is
  for (const [width, height, size] of [[520, 193, bar], [390, 243, bar], [320, 125, bar], [844, 128, { width: 780, height: 48 }], [844, 270, { width: 780, height: 48 }]]) {
    const area = canvas(0, width, 64, height)
    for (let lines = 1; lines <= 6; lines += 1) for (let y = 70; y < 64 + height; y += 10) {
      const words = box(width / 2 - 60, y, 120, lines * 24)
      const own = placeBar({ frame: frame(width / 2 - 80, y - 28, 160, lines * 24 + 56), bar: size, canvas: area })
      if (!own) continue
      const at = barOffWords({ places: [null, own], bar: size, canvas: area, words, typing: true })
      const roomy = Math.max(words.top - 64, 64 + height - words.bottom) >= size.height + 13
      if (at) assert.ok(!meets(at, size, words), `${width} x ${height}, ${lines} lines at ${y}`)
      else { waited += 1; assert.ok(!roomy, `it waits only where there is no place: ${width} x ${height}, ${lines} lines at ${y}`) }
      const after = barOffWords({ places: [null, own], bar: size, canvas: area, words, typing: false })
      assert.ok(after, 'and it is there once the writing ends')
      if (at) assert.deepEqual(after, at)
      else assert.deepEqual(after, own)
    }
  }
  assert.ok(waited > 0)
  // where nothing is in its way it stands where it always did
  const own = { left: 8, top: 100, below: false }
  assert.equal(barOffWords({ places: [own], bar, canvas: canvas(0, 1440), words: box(200, 300, 100, 24), typing: true }), own)
  assert.equal(barOffWords({ places: [own], bar, canvas: canvas(0, 1440) }), own)
  assert.equal(barOffWords({ places: [null, null], bar, canvas: canvas(0, 1440), words: box(0, 0, 9, 9) }), null)
  // a bar as wide as a phone: the first place no canvas tool and none of the call's buttons lies over
  const tall = canvas(0, 390, 64, 400)
  const words = box(100, 220, 120, 48)
  const over = { left: 50, top: 230 }
  assert.equal(barOffWords({ places: [over], bar, canvas: tall, words, tools: () => [box(330, 60, 42, 100)] }).top, 464 - 8 - 60)
  assert.equal(barOffWords({ places: [over], bar, canvas: tall, words, tools: () => [box(330, 380, 42, 80)] }).top, 72)
  // 320 x 568 in a call: below the note it stood over the call's buttons, under Undo and zoom
  const low = { left: 15, top: 370 }
  const call = [box(62, 420, 196, 44), box(12, 400, 42, 90), box(266, 350, 42, 156)]
  assert.deepEqual(barOffWords({ places: [null, low], bar, canvas: canvas(0, 320, 64, 440), words: box(20, 210, 140, 72), tools: () => call }), { left: 15, top: 72 })
  assert.equal(barOffWords({ places: [null, low], bar, canvas: canvas(0, 320, 64, 440), words: box(20, 80, 140, 72), tools: () => call }), low, 'no place is clear of them: where it always stood')
  // with room beside it, a bar stays at its note, whatever tool it meets
  assert.equal(barOffWords({ places: [low], bar, canvas: canvas(0, 1440), words: box(20, 210, 140, 72), tools: () => call }), low)
})

test('on a phone, the edge a note\'s bar goes to is under a card at the top, never over its button, and above one at the foot', () => {
  // (a line changed by hand on a design: the card that offers the change on its other sizes stood under the bar)
  const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height })
  const area = canvas(0, 390, 65, 723), bar = { width: 290, height: 62 }, words = box(59, 390, 88, 18), foot = () => [box(12, 730, 98, 46), box(118, 738, 109, 38), box(231, 730, 147, 46)]
  const low = { left: 8, top: 676, below: true }, card = box(12, 76, 366, 59), lower = box(12, 650, 366, 59)
  assert.equal(barOffWords({ places: [null, low], bar, canvas: area, words, tools: foot }).top, 73, 'nothing at the top: the edge itself')
  const at = barOffWords({ places: [null, low], bar, canvas: area, words, tools: foot, keepClear: [card] })
  assert.ok(at.top >= card.bottom + 8 && at.top + bar.height <= words.top - 4, `under the card and over the words: ${at.top}`)
  assert.ok(barOffWords({ places: [], bar, canvas: area, words, keepClear: [card] }) === null)
  const high = barOffWords({ places: [{ left: 8, top: 380 }], bar, canvas: area, words: box(59, 80, 88, 320), keepClear: [lower] })
  assert.ok(high.top + bar.height <= lower.top - 8, `above the card at the foot: ${high.top}`)
})

// The zoom slider covered the last control of a panel that opened downward ("More pictures" at 1280 by 900, 2026-12-24).
test('a panel of the bar ends above the controls at the canvas\'s foot, at every size, wherever the note is', () => {
  let scrolled = 0
  for (const [width, height] of [[1440, 900], [1280, 900], [1024, 768], [1024, 560], [680, 700]]) {
    const box = canvas(0, width, 64, height - 64)
    for (const top of [90, 200, 437, 600, height - 130]) for (const left of [20, width / 2 - 110, width - 240]) {
      const f = frame(left, top)
      const at = placeBar({ frame: f, bar: { width: NOTE_BAR_WIDTH[barMode({ kind: 'note', canvasWidth: width })], height: 48 }, canvas: box })
      if (!at) continue
      const barWidth = NOTE_BAR_WIDTH[barMode({ kind: 'note', canvasWidth: width })]
      const bar = { left: at.left, right: at.left + barWidth, top: at.top, bottom: at.top + 48 }
      for (const side of [false, true]) for (const size of [{ width: 180, height: 60 }, { width: 326, height: 330 }, { width: 326, height: 508 }, { width: 420, height: 1100 }]) {
        const said = `${width}x${height}, note at ${left},${top}, panel ${size.height}${side ? ' beside' : ''}`
        const pop = placePop({ box, size, bar, anchor: { left: bar.right - 120 }, note: f.rect, side })
        const shown = Math.min(size.height, pop.maxHeight)
        assert.ok(pop.top >= box.top + 8, `${said}: starts at ${pop.top}`)
        assert.ok(pop.top + shown <= box.bottom - POP_FOOT, `${said}: ends at ${pop.top + shown}`)
        assert.ok(pop.left >= box.left + 8 && pop.left + size.width <= box.right - 8, `${said}: ${pop.left}`)
        assert.ok(shown >= Math.min(size.height, 200), `${said}: only ${shown} tall`)
        const overBar = pop.top < bar.bottom && pop.top + shown > bar.top
        if (Math.max(bar.top - 8 - box.top - 8, box.bottom - POP_FOOT - bar.bottom - 8) >= Math.min(size.height, 200)) assert.ok(!overBar, `${said}: over the bar`)
        if (shown < size.height) scrolled += 1
      }
    }
  }
  assert.ok(scrolled > 0)
})

test('the picture panel at 1280 by 900: under the bar, beside the note, and it scrolls inside', () => {
  const box = canvas(0, 1280)
  const note = { left: 510, right: 770, top: 437, bottom: 527 }
  const bar = { left: 242, right: 1038, top: 339, bottom: 383 }
  assert.deepEqual(placePop({ box, size: { width: 326, height: 508 }, bar, anchor: { left: 930 }, note, side: true }), { left: 782, top: 391, maxHeight: 437 })
  // one that fits is placed whole, straight up from its button
  assert.deepEqual(placePop({ box, size: { width: 200, height: 120 }, bar, anchor: { left: 300 }, note }), { left: 300, top: 211, maxHeight: 259 })
})

test('what the keyboard reaches in a scrolling panel comes wholly into sight; a press moves nothing', async () => {
  const { readFileSync } = await import('node:fs')
  const parts = readFileSync(new URL('../web/app/imports/ui/components/stylebar/parts.jsx', import.meta.url), 'utf8')
  assert.match(parts, /onFocus=\{at\?\.scrolls \? \(event\) => keepInSight\(event\.target\) : undefined\}/)
  // the line itself, on a stand-in for a control
  const keepInSight = new Function(`${/^const keepInSight = .*$/m.exec(parts)[0]}; return keepInSight`)()
  const seen = (keyboard) => { const calls = []; keepInSight({ matches: (what) => what === ':focus-visible' && keyboard, scrollIntoView: (how) => calls.push(how) }); return calls }
  assert.deepEqual([seen(true), seen(false)], [[{ block: 'nearest' }], []])
})

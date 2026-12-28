// The styled steps a worn deck plays read cleanly (the owner on checkout-postmortem, 2026-12-07: "another weird slide…
// a clean up on this is warranted"): no line through a kicker's words, no brace bracketing nothing, no grid line or
// star across a note, a step's headline beside the notes it names (not far off with an empty sky between), and dimmed
// notes whose words still read. Checked on the six showcase decks the library serves (baked by the app's own code)
// and on every style.
import test from 'node:test'
import assert from 'node:assert/strict'
import { showcaseContent } from '../web/app/server/library/showcase.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { STYLES, STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import * as P from '../web/app/imports/ui/components/presentations/presentationPaths.mjs'
import { contrastRatio, litWithGround, readableFloor, slateNoteBoxes, isLabelNote } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { emphasis, stageSurface } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'

// The rules of the styles' own art, on the nine as told flat (3D is on by default, where they wear none).
process.env.SLATEBOX_3D = '0'
const decks = showcasePresentations.map((entry) => ({ slug: entry.slug, ...showcaseContent(entry) }))
const optionsOf = (deck) => new Map(deck.slate.nodes.map((node) => [String(node.options.id), node.options]))
const boxOf = (o) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height })
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const gapBetween = (a, b) => Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width), a.y - (b.y + b.height), b.y - (a.y + a.height))
const isArt = (id) => /^sb-(stage|deco)-/.test(id)
const unitOf = (deck) => {
  const heights = deck.slate.nodes.filter((n) => !isArt(String(n.options.id))).map((n) => n.options.height).sort((a, b) => a - b)
  return heights[Math.floor(heights.length / 2)]
}
const hex = (color) => String(color || '').split('-')[0]

test('a kicker drawn on a shape keeps its words off the shape\'s own color (Blueprint\'s dimension line ran through "Incident review · 14 March")', () => {
  for (const id of STYLE_IDS) {
    const k = STYLES[id].kit.kicker
    if (!k.path) continue
    const ratio = contrastRatio(hex(k.color), hex(k.fill))
    assert.ok(ratio >= 3, `${id}: kicker words ${k.color} on its shape ${k.fill} contrast ${ratio?.toFixed(2)}`)
  }
  // and the title step's kicker on the checkout deck is words alone
  const checkout = decks.find((d) => d.slug === 'checkout-postmortem')
  const kicker = checkout.slate.nodes.find((n) => /^sb-stage-\d+-kicker$/.test(n.options.id) && /Incident review/.test(n.options.text || ''))
  assert.ok(kicker, 'the title kicker is there')
  assert.ok(!kicker.options.vectorPath, 'no outline drawn through its words')
})

test('a brace brackets a column of the step\'s own notes, beside them and as tall as they are; a step without one has none', () => {
  for (const id of STYLE_IDS) assert.notEqual(STYLES[id].kit.brace?.path, P.bolt, `${id}: a brace, never a lone bolt`)
  for (const deck of decks) {
    const opts = optionsOf(deck)
    const U = unitOf(deck)
    const braces = deck.slate.nodes.filter((n) => /^sb-stage-\d+-brace/.test(n.options.id))
    for (const brace of braces) {
      const step = deck.deck.deck.steps.find((s) => (s.own || []).includes(brace.options.id))
      assert.ok(step, `${deck.slug}: ${brace.options.id} belongs to a step`)
      const b = boxOf(brace.options)
      const bracketed = step.nodeIds.map(String).filter((id) => !isArt(id)).map((id) => opts.get(id)).filter(Boolean).map(boxOf)
        .filter((n) => n.y >= b.y - 1 && n.y + n.height <= b.y + b.height + 1 && gapBetween(n, b) <= U * 0.5)
      assert.ok(bracketed.length >= 2, `${deck.slug}: ${brace.options.id} brackets ${bracketed.length} of its step's notes`)
      const top = Math.min(...bracketed.map((n) => n.y))
      const bottom = Math.max(...bracketed.map((n) => n.y + n.height))
      assert.ok(Math.abs(top - b.y) <= 1 && Math.abs(bottom - (b.y + b.height)) <= 1, `${deck.slug}: ${brace.options.id} is as tall as what it brackets`)
    }
  }
})

test('decoration never crosses a note: grid rules stop short of every note, stars and rings keep off every note\'s words', () => {
  for (const deck of decks) {
    const notes = deck.slate.nodes.filter((n) => !/^sb-deco-/.test(n.options.id))
    const decor = deck.slate.nodes.filter((n) => /^sb-deco-/.test(n.options.id))
    for (const d of decor) {
      const o = d.options
      const db = boxOf(o)
      const ring = /A\d/.test(String(o.vectorPath || '')) && String(o.vectorPath).split('M').length > 2
      for (const n of notes) {
        const nb = boxOf(n.options)
        if (ring) {
          // the ring's stroke (its outer circle) must not pass through a note: the note sits wholly inside or outside it
          const cx = db.x + db.width / 2
          const cy = db.y + db.height / 2
          const r = db.width / 2
          const corners = [[nb.x, nb.y], [nb.x + nb.width, nb.y], [nb.x, nb.y + nb.height], [nb.x + nb.width, nb.y + nb.height]].map(([x, y]) => Math.hypot(x - cx, y - cy))
          const nearX = Math.max(nb.x, Math.min(cx, nb.x + nb.width)) - cx
          const nearY = Math.max(nb.y, Math.min(cy, nb.y + nb.height)) - cy
          const inside = Math.max(...corners) < r * 0.98
          const outside = Math.hypot(nearX, nearY) > r
          assert.ok(inside || outside, `${deck.slug}: ${o.id} runs through ${n.options.id}`)
        } else assert.ok(!overlaps(db, nb), `${deck.slug}: ${o.id} crosses ${n.options.id}`)
      }
    }
  }
})

test('a step\'s headline sits beside the notes it names (or with its caption), never far off: the board reads large', () => {
  for (const deck of decks) {
    const opts = optionsOf(deck)
    const U = unitOf(deck)
    deck.deck.deck.steps.forEach((step, index) => {
      const board = step.nodeIds.map(String).filter((id) => !isArt(id)).map((id) => opts.get(id)).filter(Boolean).map(boxOf)
      if (!board.length || step.lit === 'all') return
      const own = (step.own || []).map((id) => opts.get(id)).filter(Boolean)
      for (const head of own.filter((o) => /-headline$/.test(o.id))) {
        const hb = boxOf(head)
        const nearBoard = Math.min(...board.map((b) => gapBetween(hb, b)))
        // set with the caption: the kicker or the words right against it
        const withCaption = own.some((o) => /-(kicker|caption)$/.test(o.id) && gapBetween(hb, boxOf(o)) <= 1)
        assert.ok(nearBoard <= U * 2.5 || withCaption, `${deck.slug} step ${index}: ${head.id} is ${(nearBoard / U).toFixed(1)} units from its notes`)
      }
    })
  }
  // The owner's step: checkout-postmortem's "What changes" frames its row at a readable size, not a strip under a sky.
  const checkout = decks.find((d) => d.slug === 'checkout-postmortem')
  const opts = optionsOf(checkout)
  const step = checkout.deck.deck.steps.find((s) => s.kicker === 'Actions')
  const row = step.nodeIds.map(String).filter((id) => !isArt(id)).map((id) => boxOf(opts.get(id)))
  const rowH = Math.max(...row.map((b) => b.y + b.height)) - Math.min(...row.map((b) => b.y))
  const screenH = (Math.max(step.box.width, (step.box.height * 16) / 9) / step.camera.fill) * 9 / 16
  assert.ok(rowH / screenH >= 0.1, `the row is ${(100 * rowH / screenH).toFixed(1)}% of the screen's height`)
})

test('dimmed notes keep their words readable: at least 3:1 (or most of what they have lit) on every step of every deck', () => {
  for (const deck of decks) {
    const background = stageSurface(deck.deck.deck, deck.slate)
    const notes = slateNoteBoxes(deck.slate.nodes, { background })
    const ids = deck.slate.nodes.map((n) => String(n.options.id))
    const opts = optionsOf(deck)
    deck.deck.deck.steps.forEach((step, index) => {
      if (step.deep) return
      const levels = emphasis(deck.deck.deck, index, ids, notes)
      levels.forEach((level, id) => {
        if (level <= 0 || level >= 1 || /^sb-deco-/.test(id)) return
        const o = opts.get(id)
        if (!String(o.text || '').trim()) return
        const floor = readableFloor(o, background)
        assert.ok(level >= floor, `${deck.slug} step ${index}: ${id} dims to ${level}, under its readable ${floor}`)
      })
    })
  }
  // every style's slate notes: the floor reaches 3:1 where the lit note has it
  const mix = (a, b, t) => {
    const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
    const [x, y] = [p(a), p(b)]
    return x.map((v, i) => v * t + y[i] * (1 - t))
  }
  for (const id of STYLE_IDS) {
    const style = STYLES[id]
    for (const role of ['root', 'branch', 'leaf']) {
      const look = style.skin(role, 0, style.palette, 'n')
      const o = { text: 'Words', fontColor: look.fontColor, backgroundColor: look.backgroundColor }
      const floor = readableFloor(o, style.bg)
      const level = Math.max(style.dim, floor)
      const fill = !o.backgroundColor || o.backgroundColor === 'transparent' ? style.bg : hex(o.backgroundColor)
      const lit = contrastRatio(hex(o.fontColor), fill)
      const dimmed = contrastRatio(mix(hex(o.fontColor), style.bg, level), mix(fill, style.bg, level))
      assert.ok(dimmed >= Math.min(3, 1 + (lit - 1) * 0.6) - 0.01, `${id} ${role}: dimmed words at ${level} contrast ${dimmed.toFixed(2)}`)
    }
  }
})

test('only the step\'s own slate notes light the labels in their rows; an outlined note is never a label', () => {
  assert.equal(isLabelNote({ backgroundColor: 'transparent', borderWidth: 2.5 }), false)
  assert.equal(isLabelNote({ backgroundColor: 'transparent', borderWidth: 0 }), true)
  const boxes = new Map([
    ['heading', { x: 0, y: 0, width: 100, height: 40 }],
    ['sb-stage-9-heading', { x: 300, y: 0, width: 100, height: 40 }],
    ['cell', { x: 420, y: 0, width: 100, height: 40 }],
  ])
  const lit = litWithGround(['sb-stage-9-heading'], boxes, { labels: new Set(['cell', 'heading']) })
  assert.deepEqual([...lit].sort(), ['sb-stage-9-heading'])
})

test('a trace ribbon runs between notes, never through their words (checkout-postmortem\'s Replay ribbon crossed "The timeline" and the outage\'s label)', () => {
  let ribbons = 0
  for (const deck of decks) {
    for (const node of deck.slate.nodes.filter((n) => n.options.styleRole === 'ribbon')) {
      ribbons += 1
      const m = String(node.options.vectorPath).match(/M(-?[\d.]+),(-?[\d.]+) C(-?[\d.]+),(-?[\d.]+) (-?[\d.]+),(-?[\d.]+) (-?[\d.]+),(-?[\d.]+)/)
      assert.ok(m, `${deck.slug}: ${node.options.id} is a curve`)
      const p = m.slice(1).map(Number)
      for (const other of deck.slate.nodes) {
        const o = other.options
        if (o === node.options || !String(o.text || '').trim()) continue
        // where the words sit: the shape's text box when it has one, else the whole note
        const tb = o.textBox
        const w = tb ? { x: o.xPos + tb.x * o.width, y: o.yPos + tb.y * o.height, width: tb.w * o.width, height: tb.h * o.height } : boxOf(o)
        for (let i = 0; i <= 100; i += 1) {
          const t = i / 100
          const u = 1 - t
          const x = u * u * u * p[0] + 3 * u * u * t * p[2] + 3 * u * t * t * p[4] + t * t * t * p[6]
          const y = u * u * u * p[1] + 3 * u * u * t * p[3] + 3 * u * t * t * p[5] + t * t * t * p[7]
          assert.ok(!(x > w.x && x < w.x + w.width && y > w.y && y < w.y + w.height), `${deck.slug}: ${node.options.id} runs through ${o.id}'s words`)
        }
      }
    }
  }
  assert.ok(ribbons >= 2, 'the trace decks draw their ribbons')
})

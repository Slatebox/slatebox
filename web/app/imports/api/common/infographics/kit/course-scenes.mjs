// Hero scenes drawn for the built-in courses (corpus audit 2026-12-08: the same flask scene was the hero of five
// courses and a cloud of servers stood for a transformer and for personal data). Each is the subject of its course,
// drawn with the kit's own recipe (kit/art.mjs) and tokens, 960 by 480, no text inside, so an era's palette paints it
// whole as it paints the 13 picker scenes (scenes.mjs).
//
// Kept apart from SCENES on purpose: the infographic picker (findScenes) and its 13-scene contract stay as they are;
// a course names one of these by id (kit/index.mjs kitPiece and sceneById find both).
import { circle, contactShadow, fill, glare, group, line, path, rect, stroke, svg, SHADE, deep } from './art.mjs'
import { backdrop } from './scenes.mjs'

const W = 960
const H = 480

const scene = (id, name, tags, build) => {
  const { defs, body } = build()
  return Object.freeze({ id, name, tags: Object.freeze(tags), aspect: W / H, svg: svg(W, H, name, defs, body) })
}

const ACCENTS = ['accent-1', 'accent-2', 'accent-3', 'sun']

// A token chip: a rounded tile with a light top edge, its color one of the accents.
const chip = (x, y, w, h, color, lit = false) => group({}, [
  contactShadow(x + w / 2, y + h + 3, w * 0.45, 4, 0.2),
  rect(x, y, w, h, { rx: Math.min(14, h / 3), ...fill(color, lit ? 1 : 0.92) }),
  rect(x + 6, y + 6, w - 12, 5, { rx: 2.5, fill: '#FFFFFF', 'fill-opacity': 0.4 }),
  ...(lit ? [rect(x - 6, y - 6, w + 12, h + 12, { rx: Math.min(18, h / 3 + 4), ...stroke('paper', 3, { 'stroke-opacity': 0.8 }) })] : []),
])

// ─── Neural network: three layers of glowing nodes, the gradient flowing back ───────────────

const neuralNet = scene('neural-net', 'A neural network learning', ['neural network', 'neural networks', 'backpropagation', 'backprop', 'gradient', 'micrograd', 'deep learning'], () => {
  const b = backdrop({ sun: [0, 0, 0], clouds: [], far: 400, near: 430 })
  const layers = [[230, [130, 230, 330]], [480, [90, 180, 270, 360]], [730, [170, 290]]]
  const edges = []
  layers.slice(0, -1).forEach(([x, ys], li) => {
    const [nx, nys] = layers[li + 1]
    ys.forEach((y, i) => nys.forEach((ny, j) => edges.push(line(x, y, nx, ny, stroke('paper', 1.5 + ((i + j) % 3) * 1.6, { 'stroke-opacity': 0.25 + ((i * 2 + j) % 4) * 0.14 })))))
  })
  const nodes = layers.flatMap(([x, ys], li) => ys.map((y, i) => group({}, [
    circle(x, y, 40, fill(ACCENTS[(li + i) % 3], 0.22)),
    circle(x, y, 26, fill(ACCENTS[(li + i) % 3])),
    circle(x - 8, y - 8, 7, { fill: '#FFFFFF', 'fill-opacity': 0.55 }),
  ])))
  return {
    defs: [...b.defs],
    body: [...b.body,
      circle(480, 230, 200, { ...fill('glow', 0.25), filter: 'url(#glow)' }),
      ...edges, ...nodes,
      // the gradient, flowing back from the output to the input
      path('M760 430C640 470 330 470 200 430', stroke('sun', 6, { 'stroke-dasharray': '2 16' })),
      path('M214 414L196 430L218 444', stroke('sun', 6)),
    ],
  }
})

// ─── Text into tokens: a strip of text cut into colored chips ───────────────────────────────

const tokenTiles = scene('token-tiles', 'Text cut into tokens', ['tokenizer', 'tokenization', 'tokens', 'byte pair', 'bpe', 'vocabulary'], () => {
  const b = backdrop({ sun: [0, 0, 0], far: 360, near: 392, ground: 400 })
  // the line of text: a paper strip with word-shaped dashes
  const words = [[150, 90], [256, 60], [332, 120], [468, 70], [554, 104], [674, 80]]
  const cuts = [[150, 50], [206, 34], [256, 60], [332, 74], [412, 46], [468, 70], [554, 58], [618, 46], [674, 80]]
  return {
    defs: [...b.defs],
    body: [...b.body,
      contactShadow(480, 160, 360, 8, 0.2),
      rect(110, 70, 740, 84, { rx: 16, ...fill('paper') }),
      ...words.map(([x, w]) => rect(x, 104, w, 16, { rx: 8, ...fill('ink', 0.55) })),
      // the cut: scissors-like ticks between pieces
      group(stroke('accent-1', 3, { 'stroke-dasharray': '6 6' }), cuts.slice(1).map(([x]) => line(x - 6, 66, x - 6, 158))),
      // arrows down
      group(stroke('paper', 4, { 'stroke-opacity': 0.7 }), [path('M300 182V226M286 212L300 226L314 212'), path('M660 182V226M646 212L660 226L674 212')]),
      // the chips, each a token
      ...cuts.map(([x, w], i) => chip(x - 30 + i * 6, 250, w + 10, 64, ACCENTS[i % 4], i === 4)),
      // their ids, as small dots under each chip
      ...cuts.map(([x, w], i) => group(fill('paper', 0.8), Array.from({ length: 1 + (i % 3) }, (_, k) => circle(x - 30 + i * 6 + 14 + k * 12, 338, 4)))),
    ],
  }
})

// ─── Attention: one lit token, arcs to the tokens it attends to, thick where it attends most ─

const attentionArcs = scene('attention-arcs', 'One token attending to the others', ['transformer', 'transformers', 'attention', 'self-attention', 'language model'], () => {
  const b = backdrop({ sun: [0, 0, 0], clouds: [[200, 120, 150]], far: 410, near: 440 })
  const xs = [110, 220, 330, 440, 560, 670, 780]
  const at = 5
  const weight = [1.5, 3, 10, 2, 7, 0, 4]
  return {
    defs: [...b.defs],
    body: [...b.body,
      circle(xs[at] + 40, 300, 150, { ...fill('glow', 0.35), filter: 'url(#glow)' }),
      ...xs.map((x, i) => (i === at ? '' : path(`M${xs[at] + 40} 290C${xs[at] + 40} ${300 - 60 - Math.abs(at - i) * 34} ${x + 40} ${300 - 60 - Math.abs(at - i) * 34} ${x + 40} 290`, stroke(weight[i] > 5 ? 'sun' : 'paper', weight[i] + 1, { 'stroke-opacity': 0.35 + weight[i] / 16 })))),
      ...xs.map((x, i) => chip(x, 300, 80, 64, i === at ? 'sun' : ACCENTS[i % 3], i === at)),
      // the weights, as bars under each token
      ...xs.map((x, i) => (i === at ? '' : rect(x + 20, 430 - weight[i] * 4, 40, weight[i] * 4 + 2, { rx: 4, ...fill('paper', 0.75) }))),
    ],
  }
})

// ─── The block tower: the same transformer block stacked high ────────────────────────────────

const blockTower = scene('block-tower', 'The same block, stacked high', ['gpt', 'transformer block', 'layers', 'stack', 'nanogpt'], () => {
  const b = backdrop({ sun: [210, 150, 66], far: 372, near: 404, ground: 412 })
  const floors = Array.from({ length: 6 }, (_, i) => 412 - 20 - (i + 1) * 52)
  return {
    defs: [...b.defs],
    body: [...b.body,
      contactShadow(560, 414, 170, 10, 0.3),
      ...floors.map((y, i) => group({}, [
        deep((a) => rect(420, y, 280, 48, { rx: 10, ...a }), 'metal', 0.18 + i * 0.02),
        rect(436, y + 8, 120, 14, { rx: 7, ...fill('accent-3') }),
        rect(436, y + 28, 200, 12, { rx: 6, ...fill('accent-2') }),
        circle(668, y + 24, 9, fill(i === floors.length - 1 ? 'sun' : 'accent-1')),
        glare(`M428 ${y + 8}V${y + 40}`, 3, 0.35),
      ])),
      // the embedding at the base, the head at the top
      rect(400, 392, 320, 20, { rx: 6, ...fill('ink', 0.75) }),
      path(`M560 ${floors[5] - 16}V${floors[5] - 70}M540 ${floors[5] - 50}L560 ${floors[5] - 70}L580 ${floors[5] - 50}`, stroke('sun', 7)),
      // the residual stream, running up the side
      path(`M730 400V${floors[5] + 4}`, stroke('paper', 5, { 'stroke-opacity': 0.6, 'stroke-dasharray': '10 10' })),
      // the next block, waiting beside the tower to go on top
      contactShadow(830, 414, 70, 6, 0.22),
      deep((a) => rect(760, 364, 140, 48, { rx: 10, ...a }), 'metal', 0.12),
      rect(772, 372, 60, 14, { rx: 7, ...fill('accent-3') }),
      rect(772, 392, 100, 12, { rx: 6, ...fill('accent-2') }),
      path('M830 352C830 300 780 250 712 230', stroke('paper', 4, { 'stroke-dasharray': '3 10', 'stroke-opacity': 0.7 })),
    ],
  }
})

// ─── Bigram counts: a grid of cells, brighter where a pair of letters comes up more ──────────

const bigramGrid = scene('bigram-grid', 'A grid of counts, bright where pairs are common', ['bigram', 'bigrams', 'counts', 'probability', 'makemore', 'character model'], () => {
  const b = backdrop({ sun: [840, 120, 50], far: 380, near: 408, ground: 416 })
  const n = 9
  const cell = 30
  const x0 = 300, y0 = 60
  const heat = (i, j) => ((i * 7 + j * 13 + i * j) % 11) / 10
  const cells = []
  for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) {
    const h = heat(i, j)
    cells.push(rect(x0 + j * (cell + 4), y0 + i * (cell + 4), cell, cell, { rx: 5, ...fill(h > 0.75 ? 'sun' : h > 0.4 ? 'accent-1' : 'accent-3', 0.25 + h * 0.75) }))
  }
  const side = n * (cell + 4) + 20
  return {
    defs: [...b.defs],
    body: [...b.body,
      // the easel
      path(`M${x0 + 40} ${y0 + side}L${x0 - 10} 416M${x0 + side - 60} ${y0 + side}L${x0 + side + 10} 416`, stroke('ink', 10)),
      contactShadow(x0 + side / 2, 418, side * 0.6, 8, 0.25),
      deep((a) => rect(x0 - 14, y0 - 14, side + 8, side + 8, { rx: 14, ...a }), 'paper', 0.06),
      ...cells,
      // the next letter sampled: a die with a lit face
      contactShadow(180, 412, 60, 7, 0.25),
      rect(130, 312, 100, 100, { rx: 18, ...fill('paper') }),
      ...[[158, 340], [202, 340], [180, 362], [158, 384], [202, 384]].map(([x, y]) => circle(x, y, 8, fill('accent-1'))),
      glare('M142 326H200', 4, 0.6),
      // the chain of letters it writes, as chips
      ...[0, 1, 2, 3].map((i) => chip(700 + i * 54, 330, 44, 52, ACCENTS[i], i === 3)),
    ],
  }
})

// ─── Evals: a gauge and a scorecard of passes and fails ─────────────────────────────────────

const evalGauge = scene('eval-gauge', 'A gauge and a scorecard', ['evals', 'evaluation', 'llm judge', 'assertions', 'scorecard', 'pass fail'], () => {
  const b = backdrop({ sun: [0, 0, 0], far: 380, near: 410, ground: 418 })
  const cx = 300, cy = 300, r = 170
  const arc = (a0, a1, color) => {
    const p = (a) => [cx + r * Math.cos(Math.PI * (1 + a)), cy + r * Math.sin(Math.PI * (1 + a))]
    const [x0, y0] = p(a0), [x1, y1] = p(a1)
    return path(`M${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}`, stroke(color, 30, { 'stroke-linecap': 'butt' }))
  }
  const rows = [[true, 0.8], [true, 0.6], [false, 0.7], [true, 0.5], [true, 0.75]]
  return {
    defs: [...b.defs],
    body: [...b.body,
      // the gauge
      arc(0, 0.34, 'accent-1'), arc(0.35, 0.66, 'sun'), arc(0.67, 1, 'accent-2'),
      path(`M${cx} ${cy}L${cx + 120 * Math.cos(Math.PI * 1.82)} ${cy + 120 * Math.sin(Math.PI * 1.82)}`, stroke('paper', 10)),
      circle(cx, cy, 20, fill('paper')), circle(cx, cy, 8, fill('ink')),
      rect(cx - 80, cy + 20, 160, 40, { rx: 12, ...fill('screen', 0.85) }),
      rect(cx - 60, cy + 34, 120, 12, { rx: 6, ...fill('accent-2') }),
      // the clipboard
      contactShadow(700, 420, 130, 9, 0.25),
      deep((a) => rect(580, 90, 240, 320, { rx: 16, ...a }), 'ground', 0.25),
      rect(600, 112, 200, 282, { rx: 8, ...fill('paper') }),
      rect(660, 80, 80, 30, { rx: 10, ...fill('metal') }),
      ...rows.flatMap(([ok, w], i) => {
        const y = 142 + i * 50
        return [
          circle(626, y + 8, 13, fill(ok ? 'accent-2' : 'accent-1')),
          ok ? path(`M619 ${y + 8}L625 ${y + 14}L634 ${y + 2}`, stroke('paper', 4)) : path(`M620 ${y + 2}L632 ${y + 14}M632 ${y + 2}L620 ${y + 14}`, stroke('paper', 4)),
          rect(652, y + 2, 130 * w, 12, { rx: 6, ...fill('ink', 0.4) }),
        ]
      }),
    ],
  }
})

// ─── Personal data: records behind a shield with a lock ─────────────────────────────────────

const shieldRecords = scene('shield-records', 'Personal records kept behind a shield', ['personal data', 'privacy', 'gdpr', 'data protection', 'records', 'consent'], () => {
  const b = backdrop({ sun: [850, 100, 44], far: 368, near: 400, ground: 408 })
  const card = (x, y, color) => group({}, [
    contactShadow(x + 80, y + 112, 74, 6, 0.2),
    rect(x, y, 160, 104, { rx: 12, ...fill('paper') }),
    circle(x + 38, y + 40, 18, fill(color)),
    path(`M${x + 14} ${y + 86}C${x + 18} ${y + 64} ${x + 58} ${y + 64} ${x + 62} ${y + 86}Z`, fill(color)),
    rect(x + 76, y + 28, 66, 10, { rx: 5, ...fill('ink', 0.45) }),
    rect(x + 76, y + 48, 50, 10, { rx: 5, ...fill('ink', 0.3) }),
    rect(x + 76, y + 68, 60, 10, { rx: 5, ...fill('ink', 0.3) }),
  ])
  return {
    defs: [...b.defs],
    body: [...b.body,
      card(110, 250, 'accent-1'), card(200, 188, 'accent-3'), card(140, 120, 'accent-2'),
      // the shield
      circle(560, 230, 150, { ...fill('glow', 0.35), filter: 'url(#glow)' }),
      contactShadow(560, 410, 110, 9, 0.28),
      path('M560 80L680 124V226C680 312 626 370 560 398C494 370 440 312 440 226V124Z', fill('accent-3')),
      path('M560 104L656 140V226C656 298 612 348 560 372Z', { fill: SHADE, 'fill-opacity': 0.16 }),
      glare('M466 140V226C466 280 490 322 524 350', 6, 0.4),
      // the lock
      path('M530 228V206A30 30 0 0 1 590 206V228', stroke('paper', 12)),
      rect(514, 226, 92, 74, { rx: 12, ...fill('paper') }),
      circle(560, 256, 10, fill('ink')), rect(555, 260, 10, 22, { rx: 4, ...fill('ink') }),
      // a request to see your data, answered: an arrow back out to a person
      path('M700 300C760 300 790 330 810 370', stroke('paper', 5, { 'stroke-dasharray': '3 12', 'stroke-opacity': 0.8 })),
      circle(830, 330, 22, fill('sun')),
      path('M796 408C800 370 860 370 864 408Z', fill('sun')),
    ],
  }
})

// ─── Phishing: a hooked envelope on a line, a person deciding not to bite ────────────────────

const phishHook = scene('phish-hook', 'A message on a hook', ['phishing', 'scam', 'social engineering', 'security awareness', 'email scam'], () => {
  const b = backdrop({ sun: [170, 120, 58], far: 372, near: 404, ground: 412 })
  return {
    defs: [...b.defs],
    body: [...b.body,
      // the rod and line, from off the top
      path('M960 20C820 40 700 60 600 70', stroke('ink', 8)),
      path('M600 70V214', stroke('paper', 2.5, { 'stroke-opacity': 0.8 })),
      // the envelope on the hook
      circle(600, 290, 110, { ...fill('accent-1', 0.18), filter: 'url(#glow)' }),
      path('M592 214C592 232 608 232 608 222', stroke('metal', 5)),
      contactShadow(600, 400, 90, 8, 0.22),
      rect(500, 230, 200, 130, { rx: 10, ...fill('paper') }),
      path('M500 238L600 306L700 238', stroke('accent-1', 6)),
      circle(680, 244, 22, fill('accent-1')),
      path('M680 232V248M680 256V258', stroke('paper', 5)),
      // the warning signs, as three small flags floating off it
      ...[[440, 190, 'sun'], [770, 170, 'accent-1'], [790, 290, 'sun']].map(([x, y, c]) => group({}, [line(x, y, x, y + 46, stroke('paper', 3)), path(`M${x} ${y}H${x + 34}L${x + 26} ${y + 11}L${x + 34} ${y + 22}H${x}Z`, fill(c))])),
      // a person, arms crossed: not biting
      contactShadow(250, 414, 70, 7, 0.25),
      circle(250, 250, 34, fill('accent-3')),
      path('M190 412C190 330 214 300 250 300C286 300 310 330 310 412Z', fill('accent-3')),
      path('M212 352H288', stroke('paper', 10, { 'stroke-opacity': 0.5 })),
      // the report button they press instead
      rect(320, 330, 92, 44, { rx: 22, ...fill('accent-2') }),
      path('M346 352L360 364L386 340', stroke('paper', 6)),
    ],
  }
})

// ─── Accessibility: a screen of large, clear controls, a focus ring and a keyboard ───────────

const focusScreen = scene('focus-screen', 'A clear screen, a focus ring and a keyboard', ['accessibility', 'a11y', 'wcag', 'screen reader', 'keyboard', 'inclusive design'], () => {
  const b = backdrop({ sun: [0, 0, 0], far: 380, near: 410, ground: 418 })
  return {
    defs: [...b.defs],
    body: [...b.body,
      // the monitor
      contactShadow(480, 420, 240, 10, 0.28),
      rect(456, 344, 48, 56, fill('metal')), rect(400, 396, 160, 14, { rx: 6, ...fill('metal') }),
      deep((a) => rect(220, 60, 520, 300, { rx: 18, ...a }), 'ink', 0.1),
      rect(240, 80, 480, 260, { rx: 10, ...fill('paper') }),
      // big, high-contrast controls
      rect(272, 108, 260, 26, { rx: 13, ...fill('ink', 0.85) }),
      rect(272, 152, 380, 16, { rx: 8, ...fill('ink', 0.4) }),
      rect(272, 180, 330, 16, { rx: 8, ...fill('ink', 0.4) }),
      rect(272, 230, 170, 64, { rx: 16, ...fill('accent-3') }),
      rect(470, 230, 170, 64, { rx: 16, ...fill('accent-2') }),
      // the focus ring on the first button
      rect(262, 220, 190, 84, { rx: 22, ...stroke('sun', 6) }),
      path('M318 262H396M380 248L396 262L380 276', stroke('paper', 6)),
      // contrast swatch pair
      circle(670, 120, 26, fill('ink')), circle(700, 120, 26, fill('sun')),
      // the keyboard, Tab lit
      contactShadow(480, 446, 220, 6, 0.2),
      rect(270, 420, 420, 44, { rx: 10, ...fill('metal') }),
      ...Array.from({ length: 11 }, (_, i) => rect(284 + i * 36, 430, 28, 24, { rx: 5, ...fill(i === 0 ? 'sun' : 'paper', i === 0 ? 1 : 0.8) })),
    ],
  }
})

// ─── Lateral reading: one page, new tabs fanning out beside it, a magnifier on the source ────

const lateralTabs = scene('lateral-tabs', 'A page with new tabs fanning out beside it', ['lateral reading', 'fact checking', 'media literacy', 'misinformation', 'sources', 'sift'], () => {
  const b = backdrop({ sun: [0, 0, 0], clouds: [[760, 110, 140]], far: 380, near: 410, ground: 418 })
  // a browser window: frame, tab strip and lines of text
  const win = (x, y, w, h, color, lines = 3) => group({}, [
    contactShadow(x + w / 2, y + h + 6, w * 0.42, 6, 0.2),
    rect(x, y, w, h, { rx: 14, ...fill('paper') }),
    rect(x, y, w, 30, { rx: 14, ...fill(color) }),
    rect(x, y + 16, w, 14, fill(color)),
    ...[0, 1, 2].map((i) => circle(x + 18 + i * 16, y + 15, 4.5, { fill: '#FFFFFF', 'fill-opacity': 0.75 })),
    ...Array.from({ length: lines }, (_, i) => rect(x + 18, y + 50 + i * 22, w - 36 - (i % 2) * 40, 10, { rx: 5, ...fill('ink', 0.35) })),
  ])
  return {
    defs: [...b.defs],
    body: [...b.body,
      // the page in hand, dimmed: not read yet
      circle(250, 250, 170, { ...fill('glow', 0.25), filter: 'url(#glow)' }),
      win(110, 120, 280, 230, 'accent-1', 6),
      rect(110, 120, 280, 230, { rx: 14, fill: SHADE, 'fill-opacity': 0.18 }),
      // the tabs opened beside it, fanning out to the right
      path('M396 200C450 170 500 150 540 140', stroke('paper', 4, { 'stroke-dasharray': '3 12', 'stroke-opacity': 0.8 })),
      path('M396 240C460 240 500 240 560 240', stroke('paper', 4, { 'stroke-dasharray': '3 12', 'stroke-opacity': 0.8 })),
      path('M396 280C450 310 500 330 540 340', stroke('paper', 4, { 'stroke-dasharray': '3 12', 'stroke-opacity': 0.8 })),
      win(548, 70, 230, 120, 'accent-2', 2),
      win(578, 200, 230, 120, 'accent-3', 2),
      win(548, 330, 230, 80, 'sun', 1),
      // the magnifier over the first new tab: who is behind this?
      circle(800, 130, 46, stroke('ink', 12)),
      circle(800, 130, 40, { fill: '#FFFFFF', 'fill-opacity': 0.25 }),
      glare('M776 112C782 100 794 94 806 94', 5, 0.6),
      path('M832 164L880 214', stroke('ink', 16)),
      // a check mark where the sources agree
      circle(846, 300, 26, fill('accent-3')),
      path('M834 300L843 310L860 290', stroke('paper', 6)),
    ],
  }
})

// ─── An agent on the team canvas: cards and connectors, a cursor of its own, an approval gate ──

const agentCanvas = scene('agent-canvas', 'An agent working on a team canvas, waiting for approval', ['agent', 'agents', 'mcp', 'model context protocol', 'tools', 'approvals', 'human in the loop'], () => {
  const b = backdrop({ sun: [0, 0, 0], clouds: [], far: 404, near: 432 })
  const card = (x, y, w, h, color) => group({}, [
    contactShadow(x + w / 2, y + h + 4, w * 0.4, 5, 0.2),
    rect(x, y, w, h, { rx: 12, ...fill('paper') }),
    rect(x, y, 10, h, { rx: 5, ...fill(color) }),
    rect(x + 24, y + 18, w - 48, 10, { rx: 5, ...fill('ink', 0.5) }),
    rect(x + 24, y + 38, w - 70, 8, { rx: 4, ...fill('ink', 0.28) }),
  ])
  return {
    defs: [...b.defs],
    body: [...b.body,
      // the canvas: a board with a faint dot grid
      deep((a) => rect(60, 40, 840, 360, { rx: 22, ...a }), 'ink', 0.12),
      rect(76, 56, 808, 328, { rx: 16, ...fill('paper', 0.16) }),
      group(fill('paper', 0.35), Array.from({ length: 13 * 6 }, (_, i) => circle(120 + (i % 13) * 60, 90 + Math.floor(i / 13) * 56, 2))),
      // the team's cards, connected
      card(120, 100, 180, 64, 'accent-1'), card(120, 260, 180, 64, 'accent-2'), card(400, 180, 180, 64, 'accent-3'),
      path('M300 132C350 132 360 212 400 212', stroke('paper', 4, { 'stroke-opacity': 0.8 })),
      path('M300 292C350 292 360 212 400 212', stroke('paper', 4, { 'stroke-opacity': 0.8 })),
      // the agent's draft card: dashed, not placed yet
      rect(660, 110, 180, 64, { rx: 12, ...stroke('sun', 4, { 'stroke-dasharray': '10 8' }) }),
      rect(684, 128, 120, 10, { rx: 5, ...fill('sun', 0.7) }),
      path('M580 212C620 212 630 142 660 142', stroke('sun', 4, { 'stroke-dasharray': '3 10' })),
      // the agent's own cursor, with a small spark
      path('M700 210L700 262L714 250L726 274L736 270L724 246L742 244Z', { ...fill('sun'), stroke: '#FFFFFF', 'stroke-width': 3, 'stroke-linejoin': 'round' }),
      path('M760 206L766 192L772 206L786 212L772 218L766 232L760 218L746 212Z', fill('accent-2')),
      // the approval gate: a person's hand on Approve / Deny
      rect(640, 300, 108, 46, { rx: 23, ...fill('accent-3') }),
      path('M672 323L686 335L712 311', stroke('paper', 6)),
      rect(758, 300, 108, 46, { rx: 23, ...fill('paper', 0.9) }),
      path('M800 312L824 334M824 312L800 334', stroke('accent-1', 6)),
      circle(560, 330, 30, fill('accent-1')),
      path('M520 400C522 364 598 364 600 400Z', fill('accent-1')),
    ],
  }
})

// ─── A first week: a welcome desk with a laptop, a badge, a key and a buddy's wave ─────────────

const welcomeDesk = scene('welcome-desk', 'A welcome desk ready for a new teammate', ['onboarding', 'new hire', 'first week', 'welcome', 'orientation', 'buddy'], () => {
  const b = backdrop({ sun: [820, 110, 50], far: 360, near: 392, ground: 400 })
  return {
    defs: [...b.defs],
    body: [...b.body,
      // the desk
      contactShadow(480, 404, 320, 10, 0.28),
      rect(170, 300, 620, 22, { rx: 8, ...fill('metal') }),
      rect(200, 322, 20, 80, fill('metal')), rect(740, 322, 20, 80, fill('metal')),
      // the laptop, a welcome card on its screen
      deep((a) => rect(300, 170, 230, 130, { rx: 12, ...a }), 'ink', 0.12),
      rect(314, 184, 202, 104, { rx: 6, ...fill('paper') }),
      rect(334, 204, 120, 14, { rx: 7, ...fill('accent-1') }),
      rect(334, 230, 160, 9, { rx: 4.5, ...fill('ink', 0.35) }),
      rect(334, 248, 130, 9, { rx: 4.5, ...fill('ink', 0.35) }),
      path('M470 262L480 272L500 252', stroke('accent-3', 5)),
      rect(280, 296, 270, 10, { rx: 5, ...fill('metal') }),
      // the badge on its lanyard
      path('M600 200C610 250 640 260 650 262', stroke('accent-2', 5)),
      path('M700 200C690 250 660 260 650 262', stroke('accent-2', 5)),
      contactShadow(650, 304, 40, 4, 0.2),
      rect(620, 250, 60, 50, { rx: 8, ...fill('paper') }),
      circle(650, 270, 10, fill('accent-2')),
      rect(634, 286, 32, 6, { rx: 3, ...fill('ink', 0.4) }),
      // the key (accounts and sign-in)
      circle(240, 280, 16, stroke('sun', 7)),
      path('M256 280H292M280 280V290M290 280V288', stroke('sun', 7)),
      // the buddy, waving hello from the right
      contactShadow(860, 404, 54, 6, 0.22),
      circle(860, 250, 30, fill('accent-3')),
      path('M812 400C812 320 832 292 860 292C888 292 908 320 908 400Z', fill('accent-3')),
      path('M900 320C920 300 926 280 922 258', stroke('accent-3', 14)),
      path('M926 236C934 240 938 248 934 256', stroke('paper', 4, { 'stroke-opacity': 0.8 })),
      // a mug of welcome, still warm
      rect(548, 262, 34, 38, { rx: 6, ...fill('accent-1') }),
      path('M582 270C598 270 598 292 582 292', stroke('accent-1', 6)),
      path('M558 250C552 240 564 236 558 226M572 250C566 240 578 236 572 226', stroke('paper', 3, { 'stroke-opacity': 0.7 })),
    ],
  }
})

/** id → KitScene rows for the courses (kit/index.mjs adds their tokens). */
export const COURSE_SCENES = Object.freeze(Object.fromEntries([
  neuralNet, tokenTiles, attentionArcs, blockTower, bigramGrid, evalGauge, shieldRecords, phishHook, focusScreen,
  lateralTabs, agentCanvas, welcomeDesk,
].map((s) => [s.id, s])))

/** Fit a value to the width (used by tests to hold every scene inside its own frame). */
export const COURSE_SCENE_SIZE = Object.freeze({ width: W, height: H })

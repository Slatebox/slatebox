// The kit's hero scenes (owner AppB, A3): 13 wide illustrations, 960 by 480, for the hero panel
// of an infographic. Each is built with the bake-off recipe (kit/art.mjs) and paints its sky,
// light, hills, ground and objects through kit tokens, so a theme recolors it whole.
// No text inside artwork. Render-checked 2026-12-02 in all four themes.
import {
  blur, circle, cloud, contactShadow, ellipse, fill, glare, group, line, linear, path, radial,
  rect, star, stroke, svg, bust, SKIN, HAIR, SHADE, tone, toned, deep,
} from './art.mjs'

const W = 960
const H = 480

// ─── The shared backdrop: sky, light, stars, clouds, two hill layers ─────────

export function backdrop({ sun = [240, 268, 74], stars = true, clouds = [[330, 156, 190], [760, 176, 120]], far = 360, near = 396, ground = null } = {}) {
  const [sx, sy, sr] = sun
  const defs = [
    linear('sky', [[0, 'sky-1'], [0.55, 'sky-2'], [1, 'sky-3']]),
    radial('sun', [[0, '#FFF6DE'], [0.6, 'sun'], [1, 'glow']]),
    tone('far', 'far', [0, 0, 0, 1], 0.7),
    tone('near', 'near', [0, 0, 0, 1], 0.7),
    tone('ground', 'ground', [0, 0, 0, 1], 0.82),
    blur('glow', 22),
    blur('soft', 4),
  ]
  const body = [rect(0, 0, W, H, { fill: 'url(#sky)' })]
  if (sr > 0) {
    body.push(circle(sx, sy, sr * 1.95, { ...fill('glow', 0.55), filter: 'url(#glow)' }))
    body.push(circle(sx, sy, sr, { fill: 'url(#sun)' }))
  }
  if (stars) {
    const dots = [[70, 40, 2], [150, 86, 1.5], [430, 38, 1.8], [560, 78, 1.2], [700, 44, 2], [880, 92, 1.5], [360, 112, 1.2], [620, 132, 1.4], [820, 30, 1.2]]
    body.push(group(fill('paper', 0.75), dots.map(([x, y, r]) => circle(x, y, r))))
  }
  if (clouds.length) body.push(group(fill('paper', 0.2), clouds.map(([x, y, w]) => path(cloud(x, y, w)))))
  body.push(toned((a) => path(`M0 ${far}C120 ${far - 56} 220 ${far - 36} 320 ${far - 18}S540 ${far - 74} 660 ${far - 36}S860 ${far - 48} ${W} ${far - 76}V${H}H0Z`, a), 'far'))
  body.push(toned((a) => path(`M0 ${near}C140 ${near - 40} 260 ${near - 10} 400 ${near - 20}S640 ${near - 50} 780 ${near - 20}S920 ${near - 30} ${W} ${near - 40}V${H}H0Z`, a), 'near'))
  if (ground !== null) {
    body.push(toned((a) => rect(0, ground, W, 36, a), 'ground'))
    body.push(deep((a) => rect(0, ground + 34, W, H - ground - 34, a), 'ground', 0.38))
    body.push(rect(0, ground, W, 3, { fill: '#FFFFFF', 'fill-opacity': 0.22 }))
  }
  return { defs, body }
}

const scene = (id, name, tags, build) => {
  const { defs, body } = build()
  return Object.freeze({ id, name, tags: Object.freeze(tags), aspect: W / H, svg: svg(W, H, name, defs, body) })
}

// A potted plant standing on y (base), centered at x.
function plant(x, y, k = 1) {
  const s = (n) => n * k
  return group({}, [
    toned((a) => path(`M${x - s(12)} ${y - s(90)}C${x - s(52)} ${y - s(130)} ${x - s(62)} ${y - s(170)} ${x - s(42)} ${y - s(210)}C${x - s(12)} ${y - s(170)} ${x + s(3)} ${y - s(130)} ${x - s(4)} ${y - s(90)}Z`, a), 'leaf'),
    toned((a) => path(`M${x + s(4)} ${y - s(90)}C${x + s(28)} ${y - s(150)} ${x + s(68)} ${y - s(170)} ${x + s(98)} ${y - s(170)}C${x + s(88)} ${y - s(130)} ${x + s(48)} ${y - s(100)} ${x + s(10)} ${y - s(86)}Z`, a), 'leaf2'),
    toned((a) => path(`M${x - s(4)} ${y - s(86)}C${x - s(32)} ${y - s(110)} ${x - s(82)} ${y - s(110)} ${x - s(106)} ${y - s(94)}C${x - s(72)} ${y - s(74)} ${x - s(32)} ${y - s(74)} ${x - s(4)} ${y - s(84)}Z`, a), 'leaf2'),
    toned((a) => path(`M${x} ${y - s(90)}C${x - s(6)} ${y - s(150)} ${x + s(8)} ${y - s(210)} ${x + s(38)} ${y - s(240)}C${x + s(48)} ${y - s(190)} ${x + s(34)} ${y - s(130)} ${x + s(6)} ${y - s(88)}Z`, a), 'leaf'),
    contactShadow(x, y + 1, s(46), s(5), 0.22),
    toned((a) => path(`M${x - s(34)} ${y - s(90)}H${x + s(34)}L${x + s(24)} ${y}H${x - s(24)}Z`, a), 'pot'),
    rect(x - s(40), y - s(94), s(80), s(14), { ...fill('paper'), rx: s(5) }),
  ])
}
const plantDefs = () => [
  tone('leaf', 'leaf', [0, 0, 1, 1], 0.55),
  tone('leaf2', 'leaf', [1, 0, 0, 1], 0.55),
  linear('pot', [[0, 'paper', 0.78], [0.5, 'paper'], [1, 'paper', 0.7]], [0, 0, 1, 0]),
]

// A round tree standing on y, centered at x.
const tree = (x, y, r) => group({}, [
  contactShadow(x, y, r * 0.9, r * 0.14, 0.2),
  deep((a) => rect(x - r * 0.08, y - r * 1.2, r * 0.16, r * 1.2, a), 'ground', 0.45),
  toned((a) => circle(x, y - r * 1.55, r, a), 'leaf'),
  circle(x - r * 0.35, y - r * 1.85, r * 0.42, fill('leaf', 0.55)),
  circle(x + r * 0.3, y - r * 1.25, r * 0.5, { fill: SHADE, 'fill-opacity': 0.12 }),
])

// ─── 1. Remote desk (the bake-off hero) ─────────────────────────────

const remoteDesk = scene('remote-desk', 'Remote work desk', ['remote', 'work', 'home', 'office', 'hybrid', 'meeting', 'video call', 'laptop', 'team', 'productivity'], () => {
  const b = backdrop({ sun: [240, 270, 78], far: 352, near: 390, ground: 392 })
  const tiles = [
    [442, 194, 'sky-1', SKIN[0], HAIR[0], 'accent-3', 'short'],
    [582, 194, 'sky-2', SKIN[1], HAIR[2], 'accent-2', 'long'],
    [442, 280, 'near', SKIN[3], HAIR[3], 'accent-1', 'short'],
    [582, 280, 'far', SKIN[2], HAIR[2], 'sun', 'bun'],
  ]
  return {
    defs: [...b.defs, ...plantDefs(),
      tone('laptop', 'metal', [0, 0, 0, 1], 0.78),
      linear('screen', [[0, 'screen'], [1, 'ink']], [0, 0, 1, 1]),
      linear('mug', [[0, 'accent-1'], [0.6, '#FFFFFF', 0.0], [1, 'accent-1']], [0, 0, 1, 0]),
    ],
    body: [...b.body,
      // laptop
      contactShadow(580, 398, 200, 8, 0.2),
      rect(422, 174, 316, 206, { rx: 12, ...fill('ink') }),
      rect(432, 184, 296, 186, { rx: 6, fill: 'url(#screen)' }),
      ...tiles.map(([x, y, bg]) => rect(x, y, 136, 80, { rx: 6, ...fill(bg, 0.85) })),
      ...tiles.map(([x, y, , skin, hair, shirt, hairStyle]) => bust(x + 68, y + 10, 70, { skin, hair, shirt, hairStyle })),
      circle(568, 204, 4, { fill: '#3EE08F' }),
      path('M432 184L580 184L500 370L432 370Z', { fill: '#FFFFFF', 'fill-opacity': 0.06 }),
      toned((a) => path('M392 380L768 380L786 398L374 398Z', a), 'laptop'),
      rect(550, 382, 60, 5, { rx: 2.5, fill: SHADE, 'fill-opacity': 0.25 }),
      // mug and steam
      path('M824 344q8 -12 0 -22', stroke('paper', 3, { 'stroke-opacity': 0.6 })),
      path('M854 344q8 -12 0 -22', stroke('paper', 3, { 'stroke-opacity': 0.45 })),
      contactShadow(844, 396, 44, 5, 0.22),
      path('M870 364a18 16 0 0 1 0 28', stroke('accent-1', 7)),
      rect(806, 352, 66, 44, { rx: 8, ...fill('accent-1') }),
      rect(806, 352, 66, 44, { rx: 8, fill: 'url(#mug)' }),
      ellipse(839, 354, 33, 5, fill('ink', 0.55)),
      glare('M816 366v18', 4, 0.4),
      // plant
      plant(142, 394),
    ],
  }
})

// ─── 2. Civic building ──────────────────────────────────────────────

const civicBuilding = scene('civic-building', 'Civic building', ['government', 'law', 'congress', 'policy', 'civic', 'election', 'vote', 'city hall', 'court', 'public', 'bill', 'senate', 'federal'], () => {
  const b = backdrop({ sun: [480, 170, 96], stars: false, clouds: [[110, 150, 170], [760, 120, 140]], far: 400, near: 432 })
  const cols = (x0, n, gap, y, h, w = 12) => Array.from({ length: n }, (_, i) => rect(x0 + i * gap, y, w, h, { rx: 3, ...fill('paper') })).join('')
  const windows = (x0, y, n) => Array.from({ length: n }, (_, i) => rect(x0 + i * 22, y, 10, 18, { rx: 3, ...fill('accent-3', 0.55) })).join('')
  return {
    defs: [...b.defs, ...plantDefs(),
      tone('wall', 'paper', [0, 0, 0, 1], 0.8),
      radial('dome', [[0, 'paper'], [0.7, 'metal'], [1, 'metal', 0.72]], 0.4, 0.35, 0.7),
    ],
    body: [...b.body,
      contactShadow(480, 430, 330, 10, 0.25),
      // plaza steps
      deep((a) => rect(160, 414, 640, 18, { rx: 4, ...a }), 'metal', 0.3),
      rect(180, 402, 600, 14, { rx: 4, ...fill('metal') }),
      // wings
      toned((a) => rect(196, 300, 568, 104, a), 'wall'),
      rect(186, 290, 588, 14, { rx: 4, ...fill('paper') }),
      windows(214, 318, 6), windows(214, 356, 6),
      windows(624, 318, 6), windows(624, 356, 6),
      // portico
      path('M380 250L480 206L580 250Z', fill('paper')),
      path('M396 246L480 210L564 246Z', { fill: SHADE, 'fill-opacity': 0.14 }),
      rect(372, 250, 216, 12, { rx: 3, ...fill('paper') }),
      cols(386, 8, 26, 262, 138),
      deep((a) => rect(372, 396, 216, 8, a), 'metal', 0.3),
      // drum and dome
      toned((a) => rect(410, 150, 140, 58, a), 'wall'),
      cols(418, 7, 19, 156, 46, 9),
      rect(402, 142, 156, 10, { rx: 3, ...fill('paper') }),
      toned((a) => path('M414 142C414 82 546 82 546 142Z', a), 'dome'),
      path('M480 86V142M446 98C440 116 438 128 438 142M514 98C520 116 522 128 522 142', stroke(SHADE, 2, { 'stroke-opacity': 0.25 })),
      rect(470, 66, 20, 22, { rx: 3, ...fill('paper') }),
      line(480, 66, 480, 30, stroke('ink', 2.5)),
      path('M481 30h26l-6 8 6 8h-26Z', fill('accent-1')),
      glare('M430 128C432 108 444 96 458 90', 4, 0.5),
      // trees
      tree(120, 432, 34), tree(176, 438, 24), tree(838, 432, 34), tree(786, 440, 22),
    ],
  }
})

// ─── 3. City skyline ────────────────────────────────────────────────

const citySkyline = scene('city-skyline', 'City skyline at dusk', ['city', 'urban', 'housing', 'real estate', 'economy', 'business', 'population', 'jobs', 'market'], () => {
  const b = backdrop({ sun: [700, 300, 70], far: 420, near: 450, clouds: [[120, 120, 160]] })
  const back = [[40, 230, 70], [120, 190, 56], [190, 250, 80], [290, 170, 60], [360, 220, 74], [540, 200, 66], [620, 160, 58], [690, 240, 80], [790, 196, 64], [860, 230, 90]]
  const front = [[70, 280, 96, 'accent-3'], [180, 230, 84, 'accent-2'], [280, 300, 110, 'ink'], [400, 250, 90, 'accent-1'], [500, 210, 76, 'accent-3'], [592, 290, 104, 'accent-2'], [720, 260, 92, 'ink'], [826, 300, 110, 'accent-1']]
  const windows = (x, y, w, h) => {
    const out = []
    for (let wy = y + 18; wy < 452 - 16; wy += 22) for (let wx = x + 12; wx < x + w - 14; wx += 18) out.push(rect(wx, wy, 8, 10, { rx: 1.5 }))
    return out.join('')
  }
  return {
    defs: [...b.defs, linear('tower', [[0, '#FFFFFF', 0.16], [1, '#FFFFFF', 0]], [0, 0, 1, 0])],
    body: [...b.body,
      group(fill('far'), back.map(([x, y, w]) => rect(x, y, w, 452 - y, { rx: 3 }))),
      group({ fill: SHADE, 'fill-opacity': 0.3 }, back.map(([x, y, w]) => rect(x, y, w, 452 - y, { rx: 3 }))),
      contactShadow(480, 452, 470, 9, 0.3),
      ...front.map(([x, y, w, c]) => group({}, [
        rect(x, y, w, 452 - y, { rx: 4, ...fill(c, 0.92) }),
        rect(x, y, w * 0.45, 452 - y, { rx: 4, fill: 'url(#tower)' }),
        group(fill('sun', 0.85), windows(x, y, w, 452 - y)),
        rect(x - 4, y - 8, w + 8, 10, { rx: 3, ...fill('ink', 0.5) }),
      ])),
      toned((a) => rect(0, 448, W, 32, a), 'ground'),
      rect(0, 448, W, 3, { fill: '#FFFFFF', 'fill-opacity': 0.2 }),
      // river shimmer
      group(stroke('paper', 2.5, { 'stroke-opacity': 0.35 }), [line(120, 462, 220, 462), line(420, 470, 560, 470), line(700, 460, 820, 460)]),
      line(320, 170, 320, 138, stroke('ink', 2)), circle(320, 136, 3.5, fill('accent-1')),
    ],
  }
})

// ─── 4. Growth summit ───────────────────────────────────────────────

const growthSummit = scene('growth-summit', 'Path to the summit', ['growth', 'goal', 'progress', 'strategy', 'roadmap', 'success', 'target', 'achievement', 'climb', 'milestone'], () => {
  const b = backdrop({ sun: [760, 150, 64], stars: false, clouds: [[90, 110, 150], [520, 90, 130]], far: 440, near: 470 })
  return {
    defs: [...b.defs, ...plantDefs(),
      tone('peak', 'far', [0, 0, 1, 1], 0.7),
      tone('peak2', 'near', [0, 0, 1, 1], 0.7),
      linear('bar1', [[0, 'accent-1'], [1, 'accent-1', 0.7]]),
      linear('bar2', [[0, 'accent-2'], [1, 'accent-2', 0.7]]),
      linear('bar3', [[0, 'accent-3'], [1, 'accent-3', 0.7]]),
    ],
    body: [...b.body,
      toned((a) => path('M280 480L560 130L860 480Z', a), 'peak'),
      path('M560 130L620 210L590 200L568 236L546 196L520 210Z', fill('paper', 0.9)),
      path('M560 130L860 480H700Z', fill('ink', 0.12)),
      toned((a) => path('M440 480L690 250L960 480Z', a), 'peak2'),
      // trail
      path('M300 470C380 440 420 420 460 380S520 330 500 300S540 240 556 210', stroke('paper', 4, { 'stroke-dasharray': '2 12', 'stroke-opacity': 0.9 })),
      line(560, 134, 560, 74, stroke('ink', 3)),
      path('M562 76h44l-10 12 10 12h-44Z', fill('accent-1')),
      glare('M566 82h30', 3, 0.4),
      // rising bars
      contactShadow(150, 466, 120, 7, 0.25),
      rect(56, 380, 44, 86, { rx: 6, fill: 'url(#bar1)' }),
      rect(114, 330, 44, 136, { rx: 6, fill: 'url(#bar2)' }),
      rect(172, 270, 44, 196, { rx: 6, fill: 'url(#bar3)' }),
      ...[[56, 380], [114, 330], [172, 270]].map(([x, y]) => glare(`M${x + 9} ${y + 12}V${y + 40}`, 4, 0.35)),
      path('M60 360L130 300L186 240L236 200', stroke('ink', 4)),
      path('M222 196L240 196L238 214', stroke('ink', 4)),
      tree(900, 476, 22),
    ],
  }
})

// ─── 5. Science lab ─────────────────────────────────────────────────

const scienceLab = scene('science-lab', 'Science lab bench', ['science', 'research', 'study', 'lab', 'experiment', 'chemistry', 'medicine', 'discovery', 'innovation', 'data'], () => {
  const b = backdrop({ sun: [760, 170, 60], far: 350, near: 382, ground: 392 })
  const flask = (x, y, s, liquid) => group({}, [
    contactShadow(x, y + 2, s * 0.62, s * 0.08, 0.25),
    path(`M${x - s * 0.12} ${y - s}V${y - s * 0.62}L${x - s * 0.5} ${y - s * 0.06}Q${x - s * 0.55} ${y} ${x - s * 0.44} ${y}H${x + s * 0.44}Q${x + s * 0.55} ${y} ${x + s * 0.5} ${y - s * 0.06}L${x + s * 0.12} ${y - s * 0.62}V${y - s}Z`, fill('paper', 0.35)),
    path(`M${x - s * 0.33} ${y - s * 0.3}L${x - s * 0.5} ${y - s * 0.06}Q${x - s * 0.55} ${y} ${x - s * 0.44} ${y}H${x + s * 0.44}Q${x + s * 0.55} ${y} ${x + s * 0.5} ${y - s * 0.06}L${x + s * 0.33} ${y - s * 0.3}Z`, fill(liquid, 0.95)),
    ellipse(x, y - s * 0.3, s * 0.33, s * 0.04, fill('paper', 0.5)),
    rect(x - s * 0.16, y - s * 1.04, s * 0.32, s * 0.08, { rx: 3, ...fill('paper', 0.8) }),
    glare(`M${x - s * 0.06} ${y - s * 0.92}V${y - s * 0.66}L${x - s * 0.3} ${y - s * 0.3}`, 3, 0.5),
  ])
  const tube = (x, liquid, level) => group({}, [
    rect(x, 280, 22, 100, { rx: 11, ...fill('paper', 0.35) }),
    path(`M${x} ${380 - level}H${x + 22}V369A11 11 0 0 1 ${x} 369Z`, fill(liquid)),
    glare(`M${x + 6} 292V360`, 3, 0.45),
  ])
  return {
    defs: [...b.defs],
    body: [...b.body,
      // molecule
      group(stroke('paper', 4, { 'stroke-opacity': 0.7 }), [line(150, 120, 210, 80), line(210, 80, 270, 118), line(210, 80, 214, 30), line(270, 118, 320, 92)]),
      circle(150, 120, 16, fill('accent-2')), circle(210, 80, 22, fill('accent-1')), circle(270, 118, 14, fill('accent-3')), circle(214, 30, 10, fill('sun')), circle(320, 92, 10, fill('accent-2')),
      ...[[150, 120, 16], [210, 80, 22], [270, 118, 14]].map(([x, y, r]) => circle(x - r * 0.35, y - r * 0.35, r * 0.3, { fill: '#FFFFFF', 'fill-opacity': 0.5 })),
      // rack of tubes
      contactShadow(140, 396, 100, 7, 0.22),
      deep((a) => rect(50, 340, 180, 14, { rx: 4, ...a }), 'metal', 0.3),
      tube(70, 'accent-1', 60), tube(110, 'accent-2', 44), tube(150, 'accent-3', 70), tube(190, 'sun', 36),
      rect(50, 376, 180, 16, { rx: 4, ...fill('metal') }),
      deep((a) => rect(60, 354, 8, 24, a), 'metal', 0.3), deep((a) => rect(212, 354, 8, 24, a), 'metal', 0.3),
      // flasks
      flask(470, 392, 170, 'accent-2'),
      flask(640, 392, 120, 'accent-1'),
      // bubbles
      group(fill('paper', 0.55), [circle(462, 300, 6), circle(478, 276, 4), circle(470, 250, 3), circle(646, 330, 4), circle(638, 314, 3)]),
      // notebook
      contactShadow(830, 396, 90, 6, 0.2),
      path('M752 392L770 352H910L892 392Z', fill('paper')),
      path('M770 352H910L908 356H772Z', { fill: SHADE, 'fill-opacity': 0.25 }),
      group(stroke('ink', 2, { 'stroke-opacity': 0.25 }), [line(782, 366, 880, 366), line(778, 376, 870, 376)]),
    ],
  }
})

// ─── 6. Health and care ─────────────────────────────────────────────

const healthCare = scene('health-care', 'Health and care', ['health', 'care', 'hospital', 'medicine', 'wellness', 'heart', 'patients', 'doctor', 'public health', 'fitness'], () => {
  const b = backdrop({ sun: [190, 150, 56], stars: false, clouds: [[620, 100, 160], [90, 250, 110]], far: 410, near: 446 })
  const heart = 'M480 400C380 330 300 270 300 190C300 140 340 104 388 104C430 104 462 128 480 160C498 128 530 104 572 104C620 104 660 140 660 190C660 270 580 330 480 400Z'
  const capsule = (x, y, a, c1, c2) => group({ transform: `rotate(${a} ${x} ${y})` }, [
    rect(x - 40, y - 16, 80, 32, { rx: 16, ...fill(c1) }),
    path(`M${x} ${y - 16}H${x + 24}A16 16 0 0 1 ${x + 24} ${y + 16}H${x}Z`, fill(c2)),
    glare(`M${x - 28} ${y - 7}H${x + 18}`, 3, 0.5),
  ])
  return {
    defs: [...b.defs, linear('heart', [[0, 'accent-1'], [1, 'accent-1', 0.78]], [0, 0, 1, 1])],
    body: [...b.body,
      contactShadow(480, 446, 170, 10, 0.25),
      circle(480, 230, 210, { ...fill('glow', 0.35), filter: 'url(#glow)' }),
      path(heart, { fill: 'url(#heart)' }),
      path('M330 230H410L432 180L462 290L492 210L508 240H630', stroke('paper', 9)),
      glare('M340 170C344 140 362 124 386 122', 6, 0.5),
      // cross badge
      contactShadow(800, 420, 60, 6, 0.22),
      rect(740, 290, 120, 120, { rx: 26, ...fill('paper') }),
      path('M786 312H814V336H838V364H814V388H786V364H762V336H786Z', fill('accent-2')),
      glare('M752 306H800', 4, 0.6),
      capsule(160, 400, -22, 'accent-3', 'paper'),
      capsule(250, 424, 14, 'sun', 'paper'),
      group(fill('paper', 0.9), [path(star(670, 110, 12, 5)), path(star(250, 290, 8, 3.4)), path(star(880, 200, 9, 3.8))]),
      // stethoscope
      path('M610 300C610 360 650 380 690 380C730 380 760 350 760 300', stroke('ink', 6)),
      path('M560 230C560 270 610 270 610 300', stroke('ink', 5)), path('M660 230C660 270 610 270 610 300', stroke('ink', 5)),
      circle(560, 226, 7, fill('metal')), circle(660, 226, 7, fill('metal')),
      deep((a) => circle(760, 296, 18, a), 'metal', 0.25), circle(760, 296, 10, fill('accent-3')), circle(755, 291, 3.5, { fill: '#FFFFFF', 'fill-opacity': 0.7 }),
      group(fill('paper', 0.75), [path('M118 150h8v-8h6v8h8v6h-8v8h-6v-8h-8Z'), path('M880 300h6v-6h5v6h6v5h-6v6h-5v-6h-6Z')]),
    ],
  }
})

// ─── 7. Clean energy ────────────────────────────────────────────────

const cleanEnergy = scene('clean-energy', 'Clean energy landscape', ['energy', 'climate', 'environment', 'sustainability', 'renewable', 'wind', 'solar', 'green', 'nature', 'emissions'], () => {
  const b = backdrop({ sun: [170, 140, 62], stars: false, clouds: [[420, 110, 160], [760, 80, 120]], far: 380, near: 420 })
  const turbine = (x, base, h, k) => group({}, [
    path(`M${x - 5} ${base}L${x - 2} ${base - h}H${x + 2}L${x + 5} ${base}Z`, fill('metal')),
    ...[0, 120, 240].map((a) => path(`M${x} ${base - h}C${x - 7} ${base - h - h * 0.22} ${x - 3} ${base - h - h * 0.5} ${x} ${base - h - h * 0.55}C${x + 4} ${base - h - h * 0.4} ${x + 6} ${base - h - h * 0.2} ${x} ${base - h}Z`, { ...fill('metal'), transform: `rotate(${a + k} ${x} ${base - h})` })),
    deep((a) => circle(x, base - h, 5, a), 'metal', 0.35),
  ])
  const panel = (x, y) => group({}, [
    path(`M${x} ${y}L${x + 30} ${y - 60}H${x + 170}L${x + 140} ${y}Z`, fill('screen')),
    group(stroke('metal', 2, { 'stroke-opacity': 0.5 }), [
      line(x + 15, y - 30, x + 155, y - 30), line(x + 47, y, x + 77, y - 60), line(x + 93, y, x + 123, y - 60),
    ]),
    path(`M${x + 34} ${y - 56}L${x + 70} ${y - 56}L${x + 40} ${y - 4}Z`, { fill: '#FFFFFF', 'fill-opacity': 0.12 }),
    deep((a) => rect(x + 66, y, 8, 26, a), 'metal', 0.35),
  ])
  return {
    defs: [...b.defs, ...plantDefs()],
    body: [...b.body.slice(0, -1),
      turbine(560, 372, 170, 10), turbine(680, 352, 130, 70), turbine(800, 362, 150, 35),
      b.body.at(-1),
      toned((a) => rect(0, 440, W, 40, a), 'ground'),
      contactShadow(300, 446, 110, 8, 0.25), panel(220, 414),
      contactShadow(480, 446, 100, 8, 0.25), panel(400, 420),
      tree(80, 450, 30), tree(140, 456, 20), tree(880, 452, 28), tree(930, 458, 18),
      group(stroke('paper', 3, { 'stroke-opacity': 0.5 }), [path('M330 200q30 -14 60 0t60 0'), path('M360 236q24 -12 48 0t48 0')]),
    ],
  }
})

// ─── 8. Money and savings ───────────────────────────────────────────

const moneyGrowth = scene('money-growth', 'Savings that grow', ['money', 'finance', 'savings', 'budget', 'cost', 'revenue', 'investment', 'income', 'prices', 'economy'], () => {
  const b = backdrop({ sun: [780, 140, 60], stars: true, clouds: [[200, 120, 150]], far: 380, near: 414, ground: 416 })
  const stack = (x, n, y = 414) => group({}, [
    contactShadow(x, y + 2, 64, 6, 0.24),
    ...Array.from({ length: n }, (_, i) => group({}, [
      rect(x - 50, y - 18 - i * 16, 100, 18, { rx: 9, fill: 'url(#coinSide)' }),
      ellipse(x, y - 18 - i * 16, 50, 9, fill('sun')),
    ])),
    ellipse(x, y - 18 - (n - 1) * 16, 34, 5, fill('glow', 0.9)),
    glare(`M${x - 40} ${y - 12}V${y - (n - 1) * 16 - 8}`, 3, 0.35),
  ])
  return {
    defs: [...b.defs, ...plantDefs(),
      linear('coinSide', [[0, 'glow'], [0.5, 'sun'], [1, 'glow']], [0, 0, 1, 0]),
      linear('card', [[0, 'accent-3'], [1, 'accent-2']], [0, 0, 1, 1]),
    ],
    body: [...b.body,
      stack(170, 5), stack(300, 8), stack(430, 11),
      // sprout from the tallest stack
      path('M430 238C428 210 432 190 440 170', stroke('leaf', 5)),
      path('M430 238C428 210 432 190 440 170', stroke(SHADE, 5, { 'stroke-opacity': 0.3 })),
      toned((a) => path('M438 186C410 160 380 160 364 176C388 196 414 198 438 188Z', a), 'leaf'),
      toned((a) => path('M440 172C456 140 488 128 512 134C500 162 472 176 440 174Z', a), 'leaf2'),
      // card
      contactShadow(690, 418, 130, 8, 0.25),
      group({ transform: 'rotate(-8 690 330)' }, [
        rect(580, 260, 220, 140, { rx: 16, fill: 'url(#card)' }),
        rect(604, 300, 40, 30, { rx: 6, ...fill('sun') }),
        group(fill('paper', 0.8), [rect(604, 352, 40, 10, { rx: 5 }), rect(654, 352, 40, 10, { rx: 5 }), rect(704, 352, 40, 10, { rx: 5 })]),
        circle(756, 296, 16, fill('paper', 0.5)), circle(774, 296, 16, fill('paper', 0.35)),
        glare('M596 276H700', 4, 0.4),
      ]),
      // arrow up
      path('M540 300L600 220L640 250L720 150', stroke('accent-2', 7)),
      path('M690 146L724 146L722 180', stroke('accent-2', 7)),
    ],
  }
})

// ─── 9. Team meeting ────────────────────────────────────────────────

const teamMeeting = scene('team-meeting', 'Team around a table', ['team', 'meeting', 'workshop', 'collaboration', 'people', 'planning', 'company', 'staff', 'culture', 'brainstorm', 'together', 'whiteboard', 'canvas'], () => {
  const b = backdrop({ sun: [700, 210, 56], stars: true, clouds: [[160, 140, 140]], far: 330, near: 360 })
  const notes = [[330, 92, 'sun'], [392, 92, 'accent-1'], [454, 92, 'accent-2'], [330, 150, 'accent-3'], [392, 150, 'sun'], [454, 150, 'accent-1']]
  return {
    defs: [...b.defs,
      linear('wall', [[0, 'paper'], [1, 'metal']]),
      tone('table', 'ground', [0, 0, 0, 1], 0.8),
    ],
    body: [
      ...b.body,
      // room: wall with a big window onto the backdrop
      path(`M0 0H${W}V${H}H0Z M60 40H900V300H60Z`, { fill: 'url(#wall)', 'fill-rule': 'evenodd' }),
      rect(60, 40, 840, 260, { ...stroke('metal', 10), rx: 6 }),
      rect(60, 40, 840, 260, { ...stroke(SHADE, 10, { 'stroke-opacity': 0.25 }), rx: 6 }),
      line(480, 40, 480, 300, stroke('metal', 8)),
      line(480, 40, 480, 300, stroke(SHADE, 8, { 'stroke-opacity': 0.25 })),
      // board with sticky notes
      contactShadow(450, 238, 170, 6, 0.18),
      rect(300, 70, 320, 160, { rx: 10, ...fill('paper') }),
      ...notes.map(([x, y, c]) => rect(x, y, 50, 44, { rx: 4, ...fill(c, 0.9) })),
      line(526, 96, 526, 204, stroke(SHADE, 2, { 'stroke-opacity': 0.35 })), line(526, 204, 600, 204, stroke(SHADE, 2, { 'stroke-opacity': 0.35 })),
      path('M534 190L556 160L576 172L600 120', stroke('accent-3', 5)),
      circle(600, 120, 6, fill('accent-3')),
      // people
      bust(250, 250, 150, { skin: SKIN[0], hair: HAIR[3], shirt: 'accent-1', hairStyle: 'long' }),
      bust(480, 236, 160, { skin: SKIN[2], hair: HAIR[2], shirt: 'accent-3', hairStyle: 'short' }),
      bust(710, 250, 150, { skin: SKIN[3], hair: HAIR[0], shirt: 'accent-2', hairStyle: 'bun' }),
      // table
      contactShadow(480, 470, 420, 8, 0.25),
      toned((a) => path('M40 380H920L960 440H0Z', a), 'table'),
      deep((a) => rect(0, 440, W, 40, a), 'ground', 0.4),
      rect(40, 380, 880, 3, { fill: '#FFFFFF', 'fill-opacity': 0.25 }),
      // laptops and cups on the table
      deep((a) => path('M190 410L210 380H290L276 410Z', a), 'metal', 0.3),
      deep((a) => path('M600 410L616 384H700L690 410Z', a), 'metal', 0.3),
      rect(430, 396, 30, 26, { rx: 5, ...fill('accent-1') }),
      rect(800, 398, 28, 24, { rx: 5, ...fill('paper') }),
    ],
  }
})

// ─── 10. Learning ───────────────────────────────────────────────────

const learning = scene('learning', 'Books and learning', ['education', 'school', 'learning', 'students', 'university', 'books', 'reading', 'training', 'teachers', 'knowledge'], () => {
  const b = backdrop({ sun: [190, 150, 54], far: 350, near: 384, ground: 392 })
  const book = (x, y, w, h, c) => group({}, [
    rect(x, y, w, h, { rx: 4, ...fill(c) }),
    rect(x + 6, y + h * 0.18, w - 12, h * 0.64, { rx: 2, ...fill('paper', 0.92) }),
    rect(x, y + h - 5, w, 5, fill('ink', 0.18)),
    rect(x + w * 0.08, y + 2, 4, h - 4, { fill: '#FFFFFF', 'fill-opacity': 0.25 }),
  ])
  return {
    defs: [...b.defs,
      tone('lamp', 'metal', [0, 0, 0, 1], 0.75),
      radial('beam', [[0, 'sun', 0.6], [1, 'sun', 0]], 0.5, 0.1, 0.9),
    ],
    body: [...b.body,
      // lamp
      path('M720 140L620 392H880L800 140Z', { fill: 'url(#beam)' }),
      contactShadow(840, 396, 70, 6, 0.22),
      deep((a) => rect(800, 384, 90, 12, { rx: 6, ...a }), 'metal', 0.3),
      path('M846 384L822 220L770 160', stroke('metal', 8)),
      path('M846 384L822 220L770 160', stroke(SHADE, 8, { 'stroke-opacity': 0.25 })),
      toned((a) => path('M716 160C716 120 830 120 830 160Z', { ...a, transform: 'rotate(-14 773 150)' }), 'lamp'),
      circle(774, 160, 12, fill('sun')),
      // stack
      contactShadow(380, 396, 200, 9, 0.25),
      book(220, 350, 320, 42, 'accent-3'),
      book(240, 310, 280, 40, 'accent-1'),
      book(210, 274, 300, 36, 'accent-2'),
      book(250, 236, 250, 38, 'sun'),
      // cap
      path('M290 214L380 178L470 214L380 250Z', fill('ink')),
      path('M330 230V258C350 274 410 274 430 258V230L380 250Z', fill('ink', 0.85)),
      path('M380 214L440 230V262', stroke('sun', 3)),
      circle(440, 266, 6, fill('sun')),
      glare('M312 212L380 186', 3, 0.3),
      // pencil and apple
      group({ transform: 'rotate(-10 640 380)' }, [
        rect(560, 372, 150, 16, { rx: 3, ...fill('sun') }),
        path('M710 372L734 380L710 388Z', fill('paper')), path('M726 377L734 380L726 383Z', fill('ink')),
        rect(546, 372, 16, 16, { rx: 3, ...fill('accent-1') }),
      ]),
      circle(130, 360, 30, fill('accent-1')), circle(150, 360, 26, fill('accent-1')),
      path('M140 332C138 320 142 312 150 306', stroke(SHADE, 4, { 'stroke-opacity': 0.7 })),
      path('M146 318C156 304 172 304 178 310C170 320 156 322 146 318Z', fill('leaf')),
      glare('M118 346C114 354 114 364 118 372', 4, 0.4),
      contactShadow(140, 394, 44, 5, 0.22),
    ],
  }
})

// ─── 11. The road ahead ─────────────────────────────────────────────

const roadAhead = scene('road-ahead', 'The road ahead', ['journey', 'timeline', 'roadmap', 'steps', 'process', 'travel', 'future', 'plan', 'history', 'path'], () => {
  const b = backdrop({ sun: [520, 214, 66], far: 300, near: 340, clouds: [[120, 110, 150], [700, 100, 150]] })
  return {
    defs: [...b.defs, ...plantDefs(),
      linear('road', [[0, 'ink', 0.65], [1, 'ink', 0.95]]),
      tone('field', 'near', [0, 0, 0, 1], 0.7),
    ],
    body: [...b.body,
      toned((a) => rect(0, 330, W, 150, a), 'field'),
      path('M500 300C520 320 470 336 430 352C340 386 300 420 360 480H620C540 430 560 400 640 370C700 348 600 320 520 300Z', { fill: 'url(#road)' }),
      path('M512 304C520 320 480 334 456 346C386 378 360 418 410 476', stroke('paper', 4, { 'stroke-dasharray': '18 16', 'stroke-opacity': 0.85 })),
      // signpost
      contactShadow(220, 446, 50, 5, 0.25),
      deep((a) => rect(214, 300, 12, 146, { rx: 3, ...a }), 'ground', 0.45),
      path('M226 312H312L330 330L312 348H226Z', fill('accent-1')),
      path('M214 358H134L116 376L134 394H214Z', fill('accent-2')),
      glare('M234 320H300', 3, 0.4),
      // flag at the end of the road
      line(560, 300, 560, 250, stroke('ink', 3)),
      path('M562 252h30l-7 8 7 8h-30Z', fill('accent-3')),
      tree(760, 400, 34), tree(840, 418, 26), tree(90, 420, 30), tree(660, 340, 16), tree(380, 336, 14),
      group(fill('paper', 0.8), [circle(300, 452, 3), circle(700, 462, 3), circle(820, 470, 2.5)]),
    ],
  }
})

// ─── 12. Data and cloud ─────────────────────────────────────────────

const dataCloud = scene('data-cloud', 'Data in the cloud', ['technology', 'data', 'cloud', 'software', 'internet', 'security', 'ai', 'servers', 'digital', 'network'], () => {
  const b = backdrop({ sun: [0, 0, 0], stars: true, clouds: [], far: 420, near: 450 })
  const rack = (x, y, h) => group({}, [
    contactShadow(x + 50, y + h + 2, 64, 6, 0.3),
    toned((a) => rect(x, y, 100, h, { rx: 8, ...a }), 'rack'),
    ...Array.from({ length: Math.floor((h - 16) / 34) }, (_, i) => group({}, [
      rect(x + 10, y + 12 + i * 34, 80, 24, { rx: 4, ...fill('screen') }),
      circle(x + 22, y + 24 + i * 34, 3.5, fill(i % 2 ? 'accent-2' : 'leaf')),
      rect(x + 34, y + 21 + i * 34, 44, 5, { rx: 2.5, ...fill('metal', 0.35) }),
    ])),
    glare(`M${x + 6} ${y + 12}V${y + h - 12}`, 3, 0.3),
  ])
  const nodes = [[160, 120, 'accent-1'], [820, 110, 'accent-3'], [110, 250, 'accent-2'], [860, 240, 'sun'], [300, 60, 'sun'], [670, 52, 'accent-2']]
  return {
    defs: [...b.defs,
      linear('cloudBody', [[0, 'paper'], [1, 'metal']]),
      tone('rack', 'metal', [0, 0, 1, 0], 0.75),
    ],
    body: [...b.body,
      circle(480, 170, 170, { ...fill('glow', 0.4), filter: 'url(#glow)' }),
      group(stroke('paper', 2.5, { 'stroke-opacity': 0.55, 'stroke-dasharray': '4 8' }), nodes.map(([x, y]) => line(480, 180, x, y))),
      ...nodes.map(([x, y, c]) => group({}, [circle(x, y, 16, fill(c)), circle(x, y, 26, fill(c, 0.25)), circle(x - 5, y - 5, 4, { fill: '#FFFFFF', 'fill-opacity': 0.6 })])),
      contactShadow(480, 262, 170, 10, 0.25),
      path('M330 250H630A60 60 0 0 0 600 140A90 90 0 0 0 440 110A70 70 0 0 0 360 170A44 44 0 0 0 330 250Z', { fill: 'url(#cloudBody)' }),
      glare('M372 178C380 152 400 136 428 130', 5, 0.7),
      // up and down arrows
      path('M450 210V160M434 176L450 160L466 176', stroke('accent-3', 6)),
      path('M510 160V210M494 194L510 210L526 194', stroke('accent-1', 6)),
      group(stroke('paper', 3, { 'stroke-opacity': 0.5, 'stroke-dasharray': '3 7' }), [line(400, 250, 300, 320), line(480, 250, 480, 312), line(560, 250, 660, 320)]),
      rack(240, 320, 140), rack(430, 310, 150), rack(620, 320, 140),
    ],
  }
})

// ─── 13. Water and weather ──────────────────────────────────────────
// The water cycle as one picture: the sea, water rising off it, a rain cloud over the hills, a river back
// to the sea. (A cloud in the sky is weather, never the data-cloud servers: 2026-12-07 PROD walk.)

const waterWeather = scene('water-weather', 'Water and weather', ['water', 'water cycle', 'rain', 'rainfall', 'weather', 'ocean', 'oceans', 'sea', 'river', 'rivers', 'lake', 'evaporation', 'condensation', 'precipitation', 'clouds', 'storm', 'snow', 'flood', 'drought', 'hydrology', 'groundwater', 'runoff'], () => {
  const b = backdrop({ sun: [150, 120, 58], stars: false, clouds: [], far: 330, near: 372 })
  const rainCloud = (x, y, w) => group({}, [
    path(cloud(x, y, w), fill('paper', 0.92)),
    path(cloud(x + w * 0.18, y + 6, w * 0.7), fill('metal', 0.55)),
    group(stroke('accent-3', 4, { 'stroke-opacity': 0.85 }), Array.from({ length: 6 }, (_, i) => line(x + w * 0.16 + i * w * 0.13, y + 18 + (i % 2) * 10, x + w * 0.1 + i * w * 0.13, y + 52 + (i % 2) * 10))),
  ])
  return {
    defs: [...b.defs, ...plantDefs()],
    body: [...b.body,
      // the sea, from the shore to the right edge, with its swell
      path('M430 404C520 388 640 384 760 392S900 400 960 394V480H430Z', fill('accent-3', 0.9)),
      group(stroke('paper', 3, { 'stroke-opacity': 0.55 }), [path('M500 430q24 -10 48 0t48 0'), path('M640 450q24 -10 48 0t48 0'), path('M800 424q24 -10 48 0t48 0')]),
      glare('M560 412H700', 3, 0.35),
      // water rising off the sea (evaporation) toward the cloud
      group(stroke('paper', 3, { 'stroke-opacity': 0.7, 'stroke-dasharray': '6 8' }), [path('M640 380C628 340 652 300 640 250'), path('M720 376C708 336 732 296 720 236'), path('M800 380C788 340 812 300 800 252')]),
      path('M628 262L640 246L652 262', stroke('paper', 3, { 'stroke-opacity': 0.7 })),
      path('M708 248L720 232L732 248', stroke('paper', 3, { 'stroke-opacity': 0.7 })),
      // the clouds it forms (condensation) and the rain over the hills (precipitation)
      path(cloud(560, 150, 220), fill('paper', 0.85)),
      rainCloud(250, 176, 230),
      // the river back down the hills to the sea (collection)
      path('M180 340C240 356 300 372 340 388S420 404 470 410', stroke('accent-3', 10, { 'stroke-opacity': 0.9 })),
      glare('M200 344C250 358 300 372 330 384', 2, 0.45),
      tree(80, 404, 26), tree(130, 414, 18), tree(380, 420, 16),
      group(fill('paper', 0.8), [circle(560, 420, 2.5), circle(870, 446, 2.5)]),
    ],
  }
})

/** id → KitScene, in the order the picker shows them. */
export const SCENES = Object.freeze(Object.fromEntries([
  remoteDesk, civicBuilding, citySkyline, growthSummit, scienceLab, healthCare,
  cleanEnergy, moneyGrowth, teamMeeting, learning, roadAhead, dataCloud, waterWeather,
].map((s) => [s.id, s])))

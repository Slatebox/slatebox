// A team announcement: no meetings on Fridays. The page is the week itself. Four days are packed with meetings,
// each one a note of its own, and Friday is empty but for a sleeping cat.
import { SHAPES, brushes, describe, drawing, group, oval, page, path, plain, r1, words } from './kit.mjs'

const C = Object.freeze({ paper: '#ece6fb', ink: '#18143d', cobalt: '#3c37f0', lime: '#d9f84f', coral: '#ff6b4a', pink: '#ffaede', violet: '#9d80ff', shade: '#a9c42a', dark: '#2a2458' })
const { fill, line } = brushes(C)
const HEAD = 'Inter'
const TEXT = 'Inter'
const DAY = 'IBM Plex Mono'

/** A cat asleep, `w` wide, lying on y, its middle at x. */
function cat(x, y, w) {
  const s = w / 300
  let m = oval(2, 1, 148, 13, fill('shade'))
  // the back and haunch, one curve
  const back = 'M-86 0C-140 -58 -98 -134 -10 -142C84 -150 146 -92 143 -30C142 -8 126 2 100 2Z'
  m += path(back, fill('ink')) + path('M72 -88C104 -76 118 -50 108 -22', line('dark', 6))
  const stripes = [[-12, 1], [20, 0.9], [50, 0.8]].map(([a, b]) => path(`M${a - 4} -156Q${a + 11} ${r1(-141 + 22 * b)} ${a + 6} ${r1(-141 + 42 * b)}`, line('dark', 9))).join('')
  m += `<clipPath id="back"><path d="${back}"/></clipPath>` + group(stripes, '', ' clip-path="url(#back)"')
  // the head: ears first, then the face
  m += path('M-143 -62C-150 -92 -150 -120 -143 -132C-126 -126 -110 -112 -100 -96Z', fill('ink')) + path('M-72 -98C-60 -114 -42 -128 -26 -132C-20 -116 -20 -88 -28 -62Z', fill('ink'))
  m += path('M-136 -80C-140 -98 -140 -110 -137 -118C-126 -113 -117 -105 -111 -96Z', fill('pink')) + path('M-60 -97C-52 -107 -42 -114 -33 -118C-30 -108 -31 -92 -35 -78Z', fill('pink'))
  m += oval(-86, -54, 67, 53, fill('ink')) + oval(-86, -31, 27, 19, fill('dark'))
  m += path('M-126 -58Q-114 -45 -102 -58M-70 -58Q-58 -45 -46 -58', line('lime', 5.5)) + path('M-93 -42L-79 -42L-86 -34Z', fill('pink')) + path('M-86 -34Q-87 -24 -96 -24M-86 -34Q-85 -24 -76 -24', line('pink', 3.6))
  m += path('M-122 -36L-147 -41M-122 -28L-146 -26M-50 -36L-24 -41M-50 -28L-25 -26', line('violet', 2.8))
  // the tail, from the haunch round the front, thinner all the way to its end under the chin
  m += path('M134 -30C128 8 70 15 4 14C-44 13 -84 14 -112 1C-116 -3 -112 -8 -106 -7C-78 -2 -44 -7 -6 -8C44 -10 96 -8 108 -34Z', fill('ink')) + path('M109 -36C102 -8 48 -10 -6 -8C-44 -7 -78 -2 -106 -7', line('dark', 6))
  return group(m, `translate(${r1(x)} ${r1(y)}) scale(${r1(s * 100) / 100})`)
}

// Each day's meetings, top to bottom: [height, color], or two side by side when somebody booked over somebody.
const PACKED = [
  [[92, 'cobalt'], [150, 'coral'], [[64, 'violet'], [64, 'ink']], [118, 'pink'], [200, 'cobalt'], [84, 'violet'], [130, 'coral'], [96, 'ink']],
  [[148, 'pink'], [[96, 'ink'], [96, 'coral']], [176, 'violet'], [70, 'cobalt'], [112, 'coral'], [150, 'ink'], [90, 'pink'], [140, 'cobalt']],
  [[66, 'violet'], [206, 'cobalt'], [92, 'ink'], [[126, 'coral'], [126, 'pink']], [84, 'violet'], [168, 'cobalt'], [110, 'coral'], [80, 'ink']],
  [[122, 'coral'], [84, 'pink'], [[150, 'cobalt'], [150, 'violet']], [94, 'coral'], [180, 'ink'], [76, 'pink'], [140, 'cobalt'], [120, 'violet']],
]
/** Monday to Thursday between x and x + w, from y and off the page's bottom edge, every day of them: a meeting is one note. */
function week(x, w, y, bottom, gap, tall = 1) {
  const col = (w - gap * 3) / 4
  const notes = []
  PACKED.forEach((day, d) => {
    let at = y
    day.forEach((slot, k) => {
      const side = Array.isArray(slot[0]) ? slot : [slot]
      if (at >= bottom) return
      // a day's last meeting runs off the page, and takes in a next one too short to show
      let h = Math.min(side[0][0] * tall, bottom - at)
      if (bottom - at - h - gap < 40 || k === day.length - 1) h = bottom - at
      const each = (col - gap * 0.6 * (side.length - 1)) / side.length
      side.forEach(([, color], n) => notes.push(plain(`meeting_${d + 1}_${k + 1}${side.length > 1 ? 'ab'[n] : ''}`, { x: x + d * (col + gap) + n * (each + gap * 0.6), y: at, w: each, h, shape: at + h >= bottom ? 'rectangle' : 'roundedrectangle', fill: C[color] })))
      at += h + gap
    })
  })
  return notes
}
const days = (x, w, gap, y, size) => {
  const col = (w - gap * 3) / 4
  return ['M', 'T', 'W', 'T'].map((text, d) => words(`day_${d + 1}`, {
    x: x + d * (col + gap), y, w: col, h: size * 1.3 + 14, text, size, font: DAY, weight: 700, color: C.ink, align: 'middle', valign: 'middle', role: 'label',
  }))
}
/** Friday's own letter, as large as its empty column takes. */
const friday = (at) => words('day_5', { text: 'F', font: DAY, weight: 700, color: C.ink, align: 'middle', role: 'title', ...at })
const quiet = (at) => words('quiet', { text: 'Fridays\nare quiet\nnow.', font: HEAD, weight: 800, color: C.ink, tall: 1, spacing: -0.045, role: 'title', ...at })
const from = (at) => words('from', { text: 'No meetings on Fridays, starting March 5. If it can wait, write it down.', font: TEXT, weight: 500, color: C.ink, tall: 1.28, ...at })
const team = (at) => words('team', { text: 'Fernway operations', font: DAY, weight: 700, color: C.ink, role: 'kicker', ...at })

function post() {
  const { width: W, height: H } = SHAPES.post
  return [
    page(SHAPES.post, C.paper),
    plain('friday', { x: 796, y: 0, w: W - 796, h: H, fill: C.lime }),
    team({ x: 55, y: 58, w: 700, h: 60, size: 34 }),
    quiet({ x: 48, y: 116, w: 736, h: 392, size: 119 }),
    from({ x: 55, y: 526, w: 600, h: 212, size: 42 }),
    ...days(60, 720, 16, 748, 40),
    friday({ x: 846, y: 28, w: 184, h: 330, size: 240 }),
    ...week(60, 720, 822, H, 14, 0.8),
    drawing('cat', { x: 796, y: 1090, w: W - 796, h: H - 1090, marks: cat(938, 1288, 270), palette: C, says: 'A cat asleep' }),
  ]
}

function story() {
  const { width: W, height: H } = SHAPES.story
  return [
    page(SHAPES.story, C.paper),
    plain('friday', { x: 796, y: 0, w: W - 796, h: H, fill: C.lime }),
    team({ x: 55, y: 268, w: 700, h: 60, size: 34 }),
    quiet({ x: 48, y: 328, w: 736, h: 392, size: 119 }),
    from({ x: 55, y: 740, w: 600, h: 212, size: 42 }),
    ...days(60, 720, 16, 986, 40),
    friday({ x: 846, y: 238, w: 184, h: 330, size: 240 }),
    ...week(60, 720, 1062, H, 14, 0.9),
    drawing('cat', { x: 796, y: 1620, w: W - 796, h: H - 1620, marks: cat(938, 1846, 270), palette: C, says: 'A cat asleep' }),
  ]
}

function wide() {
  const { width: W, height: H } = SHAPES.wide
  return [
    page(SHAPES.wide, C.paper),
    plain('friday', { x: 1536, y: 0, w: W - 1536, h: H, fill: C.lime }),
    team({ x: 75, y: 60, w: 790, h: 74, size: 44 }),
    quiet({ x: 66, y: 148, w: 810, h: 506, size: 154 }),
    from({ x: 75, y: 760, w: 700, h: 260, size: 50, valign: 'bottom' }),
    ...days(930, 584, 14, 58, 46),
    friday({ x: 1610, y: 20, w: 236, h: 424, size: 310 }),
    ...week(930, 584, 146, H, 14, 0.92),
    drawing('cat', { x: 1536, y: 800, w: W - 1536, h: H - 800, marks: cat(1730, 1010, 330), palette: C, says: 'A cat asleep' }),
  ]
}

export default Object.freeze({
  slug: 'design-quiet-fridays', title: 'Team announcement',
  summary: 'News for a team as a post, a story and a wide picture: a week packed with meetings, and an empty Friday.',
  description: describe('The words are text notes, every meeting in the week is a colored note you can move, stretch or delete, and the cat is a drawing.'),
  synonyms: ['announcement', 'team news', 'meetings', 'calendar', 'policy', 'work', 'story'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})

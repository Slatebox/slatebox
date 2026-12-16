// Illustrations for the library, in the same order as the labels underneath.
// Geometry stays in SVG. The keys, claims, data and citations remain native notes.
const ink = '#132f3d', paper = '#fff9eb', mint = '#58e1b4', gold = '#ffcc60', coral = '#ff7058', iris = '#a9a1ff', sky = '#75ccff'
const dark = '#151e42'
const seq = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
const rect = (x, y, w, h, f, r = 8, stroke = 'none', sw = 3) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" stroke="${stroke}" stroke-width="${sw}"/>`
const dot = (x, y, r, f, s = 'none', sw = 3) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" stroke="${s}" stroke-width="${sw}"/>`
const path = (d, fill, stroke = 'none', w = 4) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`
const line = (d, stroke, w = 4) => path(d, 'none', stroke, w)
const at = (x, y, body, angle = 0, k = 1) => `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${k})">${body}</g>`
const arrow = (x, y, c, a = 0, k = 1) => at(x, y, path('M0 0L-23 -14L-18 0L-23 14Z', c), a, k)
const check = (x, y, c, k = 1) => at(x, y, line('M-15 0L-4 11L17 -12', c, 7), 0, k)
const cross = (x, y, c) => at(x, y, line('M-10 -10L10 10M-10 10L10 -10', c, 7))
const card = (x, y, w, h, f) => rect(x + 6, y + 7, w, h, ink, 12) + rect(x, y, w, h, f, 12, ink, 4)
const slip = (x, y, c, a = 0) => at(x, y, rect(-47, -15, 94, 30, c, 6, ink) + dot(-32, 0, 5, ink) + line('M-17 0H29', ink, 4), a)
const page = (x, y, c, a = 0, k = 1) => at(x, y,
  path('M-54 -72H19L54 -37V72H-54Z', c, ink, 4) + path('M19 -72V-37H54', gold, ink) +
  line('M-32 -35H-7M-32 -13H33M-32 9H22M-32 31H32M-32 53H6', ink, 6), a, k)
const cube = (x, y, c, k = 1) => at(x, y, path('M0 -36L54 -9V38L0 66L-54 38V-9Z', c, ink) +
  path('M-54 -9L0 19L54 -9L0 -36Z', paper, ink) + path('M0 19V66L54 38V-9Z', '#132f3d38', ink), 0, k)
const gate = (x, y, c, k = 1) => at(x, y, path('M0 -57Q22 -38 50 -38V-6Q50 40 0 63Q-50 40 -50 -6V-38Q-22 -38 0 -57Z', c, ink, 5) + check(0, 0, ink, 1.35), 0, k)
const circuit = (x, y, c) => at(x, y,
  seq(4, i => at(0, 0, line('M-29 -49V-73M0 -49V-73M29 -49V-73', c, 7), i * 90)) +
  rect(-55, -55, 110, 110, c, 16, ink, 5) + rect(-36, -36, 72, 72, dark, 8) +
  path('M0 -29Q3 -4 28 0Q3 4 0 29Q-4 3 -28 0Q-4 -3 0 -29Z', c))
const flow = (x, y, width, c = ink) => line(`M${x} ${y}h${width - 9}`, c, 6) + arrow(x + width, y, c)

function drawing(w, h, body, labels, bg = paper) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`
  return { svg, labels, bg, fg: bg === dark ? paper : ink }
}

// The highlight leaves the document and diverts the signal to the wrong exit.
const injection = drawing(600, 360,
  page(85, 181, paper, -7, 1.25) +
  line('M51 198L157 185C210 178 146 82 246 82H280Q328 82 328 113', coral, 21) +
  line('M25 320H189Q212 320 212 297V224Q212 190 245 190H460', mint, 10) +
  arrow(470, 190, mint) + dot(503, 190, 24, dark, mint, 5) + check(503, 190, mint, 0.75) +
  circuit(328, 190, iris) +
  line('M330 193C455 192 391 306 493 306H534', coral, 16) + arrow(554, 306, coral, 0, 1.4) +
  path('M492 39L543 127H441Z', gold) + line('M492 69V91', ink, 9) + dot(492, 108, 5, ink) +
  seq(3, i => dot(170 + i * 29, 320, 5, gold)),
  ['Hidden text', 'Model', 'Wrong turn'], dark)

// One protocol, three tool endpoints, and the result travelling back.
const protocol = drawing(600, 370,
  rect(18, 99, 145, 167, iris, 20) + rect(34, 116, 113, 105, dark, 13) +
  line('M63 151L82 169L63 187M96 188H120', mint, 9) + dot(89, 243, 9, dark) +
  flow(174, 155, 79, mint) + at(252, 212, flow(0, 0, 80, gold), 180) +
  seq(3, i => line(`M339 182C431 182 368 ${60 + i * 122} 487 ${60 + i * 122}`, [sky, mint, gold][i], 8)) +
  at(294, 182, rect(-49, -88, 98, 176, mint, 18, dark, 5) + seq(3, i => rect(-27, -58 + 43 * i, 54, 28, dark, 6) + dot(-12, -44 + i * 43, 6, paper))) +
  page(520, 64, sky, 7, 0.68) + rect(468, 142, 99, 80, mint, 12) + line('M470 165H565M495 134V148M540 134V148', ink, 8) +
  seq(3, i => rect(486 + i * 22, 182, 12, 15, ink, 2)) + cube(515, 292, gold, 0.85),
  ['Agent', 'MCP', 'Tools'], dark)

const audit = drawing(600, 425,
  seq(3, i => page(85, 77 + 128 * i, [mint, paper, gold][i], i * 8 - 8, 0.78)) +
  seq(3, i => line(`M142 ${77 + 128 * i}C212 ${77 + 128 * i} 185 206 243 206`, ink, 5)) +
  dot(290, 203, 84, iris, ink, 6) + dot(290, 203, 63, paper, ink, 4) +
  line('M345 268L405 345', ink, 26) + check(290, 203, ink, 2.2) +
  flow(383, 202, 55) + page(505, 204, paper, 0, 1.28) +
  path('M506 300L497 374L529 350L553 377L552 289Z', coral, ink) + dot(529, 285, 42, gold, ink, 5) + check(529, 285, ink),
  ['Evidence', 'Audit', 'Report'])

const incident = drawing(960, 220,
  line('M112 85H842', ink, 6) +
  seq(3, i => arrow(280 + i * 240, 85, ink)) +
  rect(33, 58, 167, 87, gold, 18, ink, 5) + line('M83 55V35H152V55M34 88H198', ink, 8) + rect(96, 75, 42, 36, mint, 5, ink) +
  dot(360, 85, 65, ink) + dot(360, 85, 44, 'none', mint, 3) + dot(360, 85, 22, 'none', mint, 3) + path('M360 85V20L405 40Z', mint) + dot(392, 75, 10, coral) +
  gate(600, 82, mint, 1.2) +
  rect(751, 32, 176, 116, iris, 12, ink, 5) + line('M773 63H890M773 90H829M773 117H870', ink, 8) +
  line('M840 148Q840 195 785 195H173Q116 195 116 164', ink, 5) + arrow(116, 150, ink, -90),
  ['Prepare', 'Detect', 'Recover', 'Learn'])

const evaluation = drawing(600, 360,
  seq(5, i => slip(86, 56 + i * 61, [gold, mint, sky, iris, coral][i])) +
  seq(5, i => line(`M136 ${56 + i * 61}C203 ${56 + i * 61} 211 177 259 177`, ink, 4)) +
  circuit(298, 178, iris) +
  seq(5, i => line(`M370 177C431 177 399 ${56 + i * 61} 465 ${56 + i * 61}`, ink, 4) +
    rect(468, 35 + i * 61, 103, 42, i === 2 ? coral : mint, 10, ink) + (i === 2 ? cross(519, 177, ink) : check(519, 56 + i * 61, ink))) +
  dot(517, 178, 40, 'none', ink, 6) + line('M546 204L580 240', ink, 12),
  ['Test set', 'Run', 'Inspect'])

const goals = drawing(600, 340,
  seq(5, i => dot(144, 156, 110 - 22 * i, i % 2 ? paper : coral, ink, 3)) +
  line('M155 147L268 34', ink, 10) + path('M192 88L205 40L253 10L244 54L286 48L250 88Z', mint, ink) + arrow(138, 162, ink, 135, 1.4) +
  line('M303 55V288', '#c1b8aa', 3) + dot(451, 169, 116, ink) + dot(451, 169, 99, paper) +
  seq(13, i => at(451, 169, line('M0 -76V-91', i < 4 ? coral : ink, 7), -120 + i * 20)) +
  path('M440 162L516 115L459 179Z', coral, ink) + dot(451, 169, 16, ink) + rect(416, 223, 70, 16, mint, 5, ink),
  ['A goal to reach', 'A signal to watch'])

// A finite selection enters a time box. The same three colors form the increment.
const sprint = drawing(960, 245,
  seq(7, i => at(151, 24 + i * 33, slip(0, 0, [paper, mint, paper, gold, paper, iris, paper][i]), 0, 1.25)) +
  [mint, gold, iris].map((c, i) => line(`M222 ${57 + 66 * i}C301 ${57 + 66 * i} 321 ${74 + 49 * i} 402 ${74 + 49 * i}`, ink, 9) +
    line(`M222 ${57 + 66 * i}C301 ${57 + 66 * i} 321 ${74 + 49 * i} 402 ${74 + 49 * i}`, c, 5) +
    arrow(411, 74 + i * 49, ink) + slip(481, 74 + i * 49, c)).join('') +
  line('M384 69A110 110 0 0 1 574 65M577 177A110 110 0 0 1 387 180', ink, 8) +
  arrow(582, 82, ink, 68) + arrow(381, 164, ink, 247) + flow(559, 121, 146) +
  cube(795, 148, iris, 1.28) + cube(795, 103, gold, 1.28) + cube(795, 58, mint, 1.28) + check(795, 46, ink),
  ['Backlog', 'Sprint', 'Increment'])

const delivery = drawing(960, 245,
  seq(4, i => at(120 + 240 * i, 123,
    dot(0, 0, 99, [mint, sky, coral, gold][i], ink, 4) + dot(0, 0, 80, paper, ink) + [
      line('M-64 25H-43V-26H-23V25H-3V-26H17V25H37V-26H57V25H68', ink, 7),
      line('M0 -60V0L42 15M-14 -109H14M0 -110V-92', ink, 10) + dot(0, 0, 11, ink),
      seq(9, j => dot((j % 3 - 1) * 39, (Math.floor(j / 3) - 1) * 39, 15, j === 4 ? coral : ink)) + at(0, 0, cross(0, 0, paper), 0, 0.62),
      line('M-59 -20H-27V42H17V-20H60', ink, 7) + line('M-19 14H12', coral, 8) + arrow(62, -20, ink),
    ][i])),
  ['Deploys', 'Lead time', 'Failures', 'Recovery'])

const contrast = drawing(960, 166,
  [0, 1].map(i => at(36 + i * 530, 5,
    rect(0, 0, 358, 155, '#ffffff', 12, '#cbc7bc', 3) +
    at(186, 77, seq(3, j => seq(j + 3, k => {
      const x = (k - (j + 2) / 2) * (93 - j * 15)
      return at(x, (j - 1) * 46, line('M15 -15A21 21 0 1 0 15 15', i ? ink : '#e3e6ea', 11), 90 * ((k + j) % 4), 0.8 - j * 0.14)
    }))))).join('') + flow(423, 81, 111),
  ['Same shapes, low contrast', 'Same shapes, high contrast'])

const training = drawing(600, 390,
  line('M300 28V357', '#bccace', 4) +
  seq(3, i => page(90 + i * 58, 83, [paper, mint, paper][i], (i - 1) * 12, 0.75)) +
  line('M147 133V188', ink, 8) + arrow(147, 196, ink, 90) + circuit(148, 280, mint) +
  seq(4, i => slip(451, 28 + i * 34, [sky, gold, iris, coral][i])) + line('M451 149V188', ink, 8) +
  arrow(451, 197, ink, 90) + circuit(451, 280, iris) +
  seq(4, i => dot(430 + (i % 2) * 42, 259 + Math.floor(i / 2) * 42, 11, [sky, gold, iris, coral][i], ink)),
  ['Retrieve', 'Train'])

const attention = drawing(600, 372,
  seq(6, i => {
    const x = 59 + i * 96
    const c = [sky, gold, sky, mint, iris, sky][i]
    return line(`M${x} 101C${x} 215 ${229 + i * 28} 174 300 285`, c, [4, 20, 7, 3, 11, 4][i]) +
      rect(x - 39, 31, 78, 72, c, 15) + line(`M${x - 22} 58h44M${x - 22} 77h${[14, 30, 20][i % 3]}`, ink, 7)
  }) + rect(241, 264, 118, 85, mint, 19, dark, 7) +
  line('M270 296H329M270 317H310', ink, 9), ['Attention links tokens'], dark)

const phishing = drawing(600, 445,
  at(170, 141, rect(-110, -70, 220, 140, paper, 12, ink, 6) + path('M-108 -66L0 14L108 -66Z', gold, ink, 6) +
    line('M-106 63L-33 -10M106 63L33 -10', ink, 5), -12) +
  line('M273 116C346 41 413 78 431 132', ink, 10) +
  at(457, 198, rect(-45, -79, 90, 158, 'none', 45, ink, 24) + rect(-45, -79, 90, 158, 'none', 45, coral, 11), -25) +
  at(376, 329, rect(-45, -79, 90, 158, 'none', 45, ink, 24) + rect(-45, -79, 90, 158, 'none', 45, mint, 11), 68) +
  line('M405 231L360 182M367 249L308 247M469 319L540 355M483 291L560 288', coral, 11) +
  gate(158, 322, mint, 1.24) + line('M225 327H295', ink, 9),
  ['Bait', 'Break the chain'])

const retro = drawing(600, 370,
  seq(9, i => at(49 + (i % 3) * 57, 98 + Math.floor(i / 3) * 85, rect(-22, -22, 45, 48, [mint, gold, iris, coral][i % 4], 4, ink) + line('M-13 -5H11M-13 6H2', ink, 4), (i % 4) * 7 - 11)) +
  seq(3, i => line(`M190 ${93 + i * 87}Q230 ${93 + i * 87} 264 181`, ink, 5)) +
  at(300, 181, seq(3, i => dot(0, (i - 1) * 93, 41, [mint, gold, iris][i], ink) +
    seq([1, 3, 2][i], j => dot(17 * (j - [0, 1, 0.5][i]), (i - 1) * 93, 7, ink)))) +
  flow(352, 181, 68) + card(434, 101, 132, 157, gold) + line('M455 139H534M455 166H510', ink, 7) +
  dot(500, 223, 26, ink) + check(500, 223, mint),
  ['Collect', 'Vote', 'Act'])

const architecture = drawing(600, 376,
  rect(27, 49, 253, 276, sky, 20, ink, 5) +
  rect(51, 72, 205, 64, paper, 8, ink, 4) + rect(51, 155, 90, 146, paper, 8, ink, 4) +
  rect(161, 155, 95, 146, gold, 8, ink, 4) +
  line('M256 155L375 79M256 301L375 327', ink, 4) +
  card(367, 63, 205, 261, gold) +
  seq(3, i => rect(390, 84 + 74 * i, 158, 60, [paper, mint, paper][i], 6, ink, 4)) +
  line('M426 186H484M426 198H505M427 242H480M427 253H493M427 264H511M426 111H509', ink, 5) +
  at(488, 189, dot(0, 0, 44, ink) + line('M-10 -13L-25 0L-10 13M10 -13L25 0L10 13', paper, 6)),
  ['Containers', 'Components'])

const blooms = drawing(600, 528,
  seq(6, i => at(300, 453 - i * 72,
    path(`M${-272 + i * 42} 30h${544 - i * 84}l-36 -60h${-472 + i * 84}Z`, [iris, sky, mint, gold, coral, paper][i], ink, 5) +
    [
      dot(0, 0, 16, ink),
      dot(-33, 0, 13, ink) + dot(33, 0, 13, ink) + line('M-33 0H33', ink, 6),
      flow(-40, 0, 80),
      seq(3, j => rect(-39 + j * 30, -12, 20, 24, ink, 2)),
      check(0, 0, ink, 1.35),
      path('M0 -25L8 -8L26 0L8 8L0 25L-8 8L-26 0L-8 -8Z', ink),
    ][i])) + line('M254 60L231 35M300 46V15M346 60L369 35', ink, 7),
  ['Recall to creation'])

const workflows = drawing(960, 270,
  seq(4, i => at(119 + i * 240, 130,
    [
      dot(0, 0, 57, mint) + check(0, 0, ink, 1.8),
      line('M-74 0H74', mint, 6) + seq(3, j => rect(-101 + 74 * j, -27, 54, 54, [mint, sky, iris][j], 10, dark)),
      line('M-64 0A64 64 0 1 1 -5 64', gold, 9) + arrow(-29, 58, gold, 201, 1.4) + dot(0, 0, 31, mint),
      seq(5, j => at(0, 0, line('M0 0V-80', iris, 5) + dot(0, -83, 20, j === 0 ? gold : iris), j * 72)) + dot(0, 0, 33, mint),
    ][i])), ['One call', 'Workflow', 'Agent loop', 'Many agents'], dark)

export const EXPLAINERS = Object.freeze({
  'tool-protocol': protocol,
  'audit-evidence': audit,
  'response-cycle': incident,
  'eval-grader': evaluation,
  'goal-signal': goals,
  'sprint-scope': sprint,
  'delivery-signals': delivery,
  'same-shapes': contrast,
  'retrieve-train': training,
  'token-weights': attention,
  'break-chain': phishing,
  'retro-decision': retro,
  'architecture-zoom': architecture,
  'instruction-fork': injection,
  'learning-levels': blooms,
  'agent-topologies': workflows,
})

// Visual sequences for specific processes. Keep the artwork with the step
// when a person moves it. A reordered or edited step falls back to its own icon.
const frame = body => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 84">${rect(1, 1, 142, 82, paper, 12, '#d1cabc', 2)}${body}</svg>`
const doc = page(54, 42, paper, -6, 0.45)
const signal = line('M43 48Q77 48 92 26H119', coral, 9)
const chip = at(72, 42, circuit(0, 0, iris), 0, 0.48)
const monitor = rect(17, 10, 110, 64, ink, 7)
const pulse = line('M27 42H44L56 26L68 56L90 32H116', mint, 6)
const target = seq(3, i => dot(72, 42, 34 - 11 * i, i % 2 ? paper : coral, ink, 2))
const connected = line('M18 42H125', ink, 5)
const cluster = seq(3, i => at(37 + 35 * i, 42, rect(-14, -16, 28, 33, [mint, gold, iris][i], 4, ink), i * 9 - 8))
const ballot = dot(73, 42, 32, gold, ink) + seq(3, i => dot(57 + i * 16, 42, 6, ink))
const result = dot(72, 42, 31, mint, ink) + check(72, 42, ink, 1.2)
const routing = {
  'audit-evidence': { steps: [
    target, cluster, doc + dot(89, 34, 22, 'none', ink, 5) + line('M105 50L127 72', ink, 7),
    doc + line('M72 51L111 10', gold, 12), gate(72, 42, mint, 0.55),
    seq(3, i => page(37 + i * 33, 42, [paper, sky, mint][i], i * 12 - 12, 0.42)),
    doc + check(95, 49, ink), doc + gate(97, 44, mint, 0.5),
  ] },
  'sprint-scope': { events: [cluster, seq(3, i => slip(72, 21 + i * 21, [mint, gold, iris][i])),
    cube(72, 27, mint, 0.74), ballot] },
  'delivery-signals': {
    keys: [monitor + line('M29 54H45V27H59V54H74V27H88V54H113', mint, 6),
      dot(72, 42, 33, sky, ink) + line('M72 16V42L92 54', ink, 6),
      cluster + cross(72, 42, ink), monitor + line('M28 27H52V59H88V27H116', gold, 7)],
    start: [cube(72, 28, mint, 0.73), seq(4, i => dot(22 + 33 * i, 42, 14, [mint, sky, coral, gold][i], ink)),
      target, monitor + pulse],
  },
  'same-shapes': { check: [
    dot(52, 42, 27, '#eeeeee', ink) + dot(93, 42, 27, ink),
    seq(6, i => rect(14 + 19 * i, 20, 19, 44, ['#e5ebf0', '#bdccdc', '#7c8da0', '#647490', '#435573', ink][i], 0)),
    dot(40, 42, 24, 'none', '#bdccdc', 9) + dot(104, 42, 24, 'none', ink, 9),
    result,
  ] },
  'retrieve-train': { choose: [
    monitor + line('M39 27L56 42L39 55M65 55H93', mint, 6),
    doc + flow(89, 42, 43), chip + seq(3, i => dot(57 + i * 15, 42, 6, [mint, coral, gold][i])),
    dot(40, 42, 25, mint, ink) + dot(104, 42, 25, iris, ink) + check(40, 42, ink) + check(104, 42, ink),
  ] },
  'token-weights': { steps: [cluster,
    seq(3, i => seq(3, j => rect(20 + i * 38, 12 + j * 22, 28, 16, [gold, iris, sky, mint][(i + 3 * j) % 4], 3, ink))),
    cluster + line('M20 69H125', ink, 5),
    seq(3, i => line(`M${30 + i * 42} 18L72 70`, ink, [4, 12, 5][i]) + dot(30 + i * 42, 18, 10, [mint, gold, iris][i], ink)),
    chip, cluster + check(107, 42, ink, 0.7),
  ] },
  'break-chain': { chain: [
    doc + dot(92, 29, 20, 'none', ink, 6) + line('M106 45L128 67', ink, 8),
    rect(26, 12, 92, 60, gold, 6, ink) + line('M26 13L72 48L118 13', ink, 5),
    flow(13, 42, 53) + rect(77, 23, 52, 38, gold, 4, ink) + line('M78 24L103 44L129 24', ink, 4),
    monitor + path('M56 19L99 48L82 51L92 70L80 75L70 56L56 68Z', gold, paper, 2),
    dot(42, 43, 23, coral, ink) + dot(42, 43, 9, ink) + line('M67 42H120V53M99 42V53', ink, 8),
    dot(72, 23, 17, coral, ink) + path('M34 73Q72 7 110 73Z', coral, ink),
  ] },
  'learning-levels': { levels: [
    dot(72, 42, 21, iris, ink), connected + dot(35, 42, 19, sky, ink) + dot(107, 42, 19, sky, ink),
    flow(26, 42, 94), cluster, result, path('M72 5L85 30L119 42L84 53L72 79L60 53L25 42L60 31Z', gold, ink),
  ] },

  'instruction-fork': {
    how: [
      doc + signal,
      doc + signal + dot(93, 30, 19, 'none', ink, 6) + line('M108 44L128 66', ink, 8),
      chip + line('M9 19C62 19 36 42 72 42S96 64 132 64', coral, 9),
      line('M14 23H110', mint, 7) + line('M14 23H52C84 23 66 64 99 64H114', coral, 8) + arrow(132, 64, coral) + cross(117, 23, ink),
    ],
    defend: [
      rect(22, 29, 100, 49, gold, 7, ink) + line('M51 29V19Q72 -6 93 19V29', ink, 6) + dot(72, 51, 8, ink),
      dot(49, 26, 17, iris, ink) + path('M17 70Q49 18 81 70Z', iris, ink) + gate(102, 43, mint, 0.47),
      doc + signal + rect(83, 12, 13, 60, ink, 4),
      monitor + line('M32 30H78M32 49H64', paper, 5) + check(98, 45, mint, 0.8),
    ],
  },
  'tool-protocol': {
    flow: [
      connected + rect(21, 21, 42, 42, mint, 6, ink) + rect(83, 21, 42, 42, iris, 6, ink),
      seq(3, i => slip(72, 19 + i * 23, [mint, iris, gold][i])),
      cluster + check(72, 40, ink, 0.6),
      chip + flow(102, 42, 35),
      rect(20, 11, 104, 54, mint, 8, ink) + path('M34 62V77L51 62Z', mint, ink) + check(72, 38, ink),
    ],
  },
  'response-cycle': {
    cycle: [rect(18, 23, 108, 50, gold, 8, ink) + line('M57 22V11H87V22M18 43H126', ink, 6), monitor + pulse,
      gate(72, 40, mint, 0.55), doc + check(104, 40, ink)],
  },
  'eval-grader': {
    loop: [target, cluster, rect(27, 24, 90, 36, gold, 5, ink) + seq(6, i => line(`M${38 + 13 * i} 24v14`, ink)),
      seq(3, i => dot(33 + i * 39, 42, 17, i === 1 ? coral : mint, ink)) + cross(72, 42, ink),
      dot(64, 36, 26, coral, ink, 5) + line('M83 55L109 75', ink, 10) + cross(64, 36, ink)],
  },
  'goal-signal': { together: [monitor + pulse, monitor + line('M28 28H55L84 60H115', coral, 6), target, monitor + line('M28 54H55L84 26H115', mint, 6)] },
  'retro-decision': { stages: [rect(25, 11, 94, 62, paper, 6, ink), cluster, ballot, doc + check(100, 42, ink), result] },
  'architecture-zoom': { zoom: [
    connected + dot(18, 42, 9, iris, ink) + dot(125, 42, 9, mint, ink) + rect(46, 17, 52, 50, sky, 7, ink),
    rect(16, 9, 112, 66, sky, 8, ink) + rect(28, 19, 39, 46, paper, 4, ink) + rect(78, 19, 39, 46, gold, 4, ink),
    rect(20, 7, 104, 70, gold, 7, ink) + seq(3, i => rect(33, 13 + i * 20, 78, 16, i === 1 ? mint : paper, 3, ink)),
    monitor + line('M54 25L35 42L54 59M90 25L109 42L90 59M80 22L65 62', mint, 6),
  ] },
  'agent-topologies': { ladder: [
    result, connected + cluster, dot(72, 42, 30, iris, ink) + line('M49 29A25 25 0 1 1 67 67', paper, 6) + arrow(45, 39, paper, 110, 0.72),
    seq(5, i => at(72, 42, line('M0 0V-29', ink) + dot(0, -28, 8, iris, ink), i * 72)) + dot(72, 42, 12, mint, ink),
  ] },
}
const sequence = {
  'tool-protocol/flow': 'Connect|Discover|Decide|Call|Answer',
  'audit-evidence/steps': 'Scope|Pick criteria|Gap assessment|Write policies|Put controls in place|Collect evidence|Type I report|Type II report',
  'response-cycle/cycle': 'Preparation|Detection and analysis|Contain and recover|Post-incident activity',
  'eval-grader/loop': 'Pick the job|Gather examples|Choose a grader|Run and score|Read the misses',
  'goal-signal/together': 'Watch KPIs|One slips|Set an OKR|Back to a KPI',
  'sprint-scope/events': 'Sprint Planning|Daily Scrum|Sprint Review|Retrospective',
  'delivery-signals/keys': 'Deployment frequency|Change lead time|Change failure rate|Recovery time',
  'delivery-signals/start': 'Pick one service|Measure the four|Find the slowest step|Improve, then remeasure',
  'same-shapes/check': 'Pick the pair|Measure|Compare|Fix',
  'retrieve-train/choose': 'Start with a prompt|Missing facts?|Wrong style or skill?|Measure both',
  'token-weights/steps': 'Split into tokens|Embed|Add position|Attend|Mix and repeat|Predict',
  'break-chain/chain': 'Research|Bait|Delivery|The click|Stolen sign-in|Acting as you',
  'retro-decision/stages': 'Set the stage|Gather data|Generate insights|Decide|Close',
  'architecture-zoom/zoom': 'System context|Containers|Components|Code',
  'instruction-fork/how': 'Plant|Read|Obey|Act',
  'instruction-fork/defend': 'Least privilege|A person approves|Mark untrusted text|Check output',
  'learning-levels/levels': 'Remember|Understand|Apply|Analyze|Evaluate|Create',
  'agent-topologies/ladder': 'One call|Workflow|Agent|Many agents',
}
export function stepDrawings(id, section) {
  const steps = section?.data?.steps || section?.data?.events
  if (!id || !Array.isArray(steps) || steps.map(step => step.label).join('|') !== sequence[id + '/' + section.id]) return null
  const art = Object.hasOwn(routing, id) && routing[id][section.id]
  return Array.isArray(art) && art.length === steps.length ? art.map(frame) : null
}

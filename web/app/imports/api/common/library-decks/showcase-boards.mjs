// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Seven showcase presentations told on a board (told.mjs), where 3D is on. Their slates were cards on a map, shown all at once
// behind each step; here every step has one thing on it and a drawing that counts: a tile for each minute of an outage, a dot
// for each request, a day of the month, a nurse, a camp at its height on the mountain. All of it is flat on purpose: none of these
// drawings says more from the side. The companies, people and numbers are the ones the showcases always had, all made up.
import { SHOWCASE_DESCRIPTIONS } from './listing.mjs'
import { board, retold } from './told.mjs'

const INVENTED = 'An invented example'
/** An outline through points, as a shape with its own place: for b.over. */
const outline = (b, name, points, fill, look = {}) => {
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y), x = Math.min(...xs), y = Math.min(...ys)
  return { ...b.shape({ name, d: `${points.map(([px, py], i) => `${i ? 'L' : 'M'}${Math.round(px - x)} ${Math.round(py - y)}`).join('')}Z`, fillRule: 'nonzero' }, Math.max(...xs) - x, Math.max(...ys) - y, { fill, ...look }), x, y }
}
/** One note of `across` by `down` squares (24 at most). */
const squares = (b, name, across, down, size, step, fill) => b.shape({ name, d: Array.from({ length: across * down }, (_, i) => { const [x, y] = [(i % across) * step, Math.floor(i / across) * step]; return `M${x} ${y}L${x + size} ${y}L${x + size} ${y + size}L${x} ${y + size}Z` }).join(''), fillRule: 'nonzero' }, (across - 1) * step + size, (down - 1) * step + size, { fill })
const inside = (color, face, weight, size) => ({ foregroundColor: color, fontFamily: face, fontWeight: weight, fontSize: size, textXAlign: 'middle', textYAlign: 'middle' })
/** `count` pieces in rows of `across`. */
const grid = (count, across, step, one, look) => { const down = Math.ceil(count / across); return (b) => b.over(Array.from({ length: count }, (_, i) => ({ ...one(i), x: (i % across) * step, y: Math.floor(i / across) * step })), { w: across * step - 20, h: down * step - 20, ...look }) }

// ---------- launch day: the countdown, the signals, the owners, the risks ----------
function launch() {
  const paper = '#0b0a1f', ink = '#f4f2ff', muted = '#a9a4d6', pink = '#ff4fa3', cyan = '#35e6ff', lime = '#b8ff4a', b = board({ paper, ink, muted, display: 'Space Grotesk', displayWeight: 700, body: 'Space Grotesk' })
  // a clock with its hands at the hour of the step
  const clock = (hour, minute, color) => {
    const hand = (turn, long, thick) => { const a = (turn - 90) * Math.PI / 180, [c, s] = [Math.cos(a), Math.sin(a)]; return outline(b, 'clock hand', [[-20, -thick], [long, -thick], [long, thick], [-20, thick]].map(([x, y]) => [450 + x * c - y * s, 450 + x * s + y * c]), color) }
    const mark = (n) => { const a = n * Math.PI / 6; return { ...b.shape('ellipse', 44, 44, { fill: color }), x: 428 + 380 * Math.cos(a), y: 428 + 380 * Math.sin(a) } }
    return b.over([b.shape('ellipse', 900, 900, { fill: '#1b1942' }), ...Array.from({ length: 12 }, (_, n) => mark(n)), hand((hour + minute / 60) * 30, 210, 17), hand(minute * 6, 320, 11), { ...b.shape('ellipse', 60, 60, { fill: ink }), x: 420, y: 420 }], { w: 900, h: 900 })
  }
  b.place('cover', { l: [b.small('Launch day', { color: cyan }), b.t('Version 2 goes live', 230)], r: [b.t('09:00', 400, { color: pink, w: 1150 })], gap: 150, steps: [{ id: 'cover', move: 'zoom', reason: 'context', kicker: 'Launch day', say: 'Version 2 goes live today.' }] })
  const hour = (id, time, says, h, m, color, side, move) => b.place(id, { side, l: [b.t(time, 330, { color, gap: 20 }), b.t(says, 120)], r: [clock(h, m, color)], steps: [{ id, move, reason: 'follow', kicker: time, say: says }] })
  hour('golive', '09:00', 'Go live', 9, 0, pink, 'r', 'pan'); hour('announce', '09:15', 'Post the announcement', 9, 15, cyan, 'r', 'pan'); hour('firstcall', '10:00', 'First customer call', 10, 0, lime, 'r', 'pull')
  b.place('signups', { l: [b.t('4,812', 400, { color: lime, w: 1150, gap: 10 }), b.t('sign-ups in 24 hours', 130)], r: [b.over([24, 40, 62, 96, 150, 232, 350, 520, 700].map((high, i) => ({ ...b.shape('rectangle', 90, high, { fill: i === 8 ? lime : '#3b5a2a' }), x: i * 112, y: 700 - high })), { w: 986, h: 700 })], steps: [{ id: 'signups', move: 'push', reason: 'detail', kicker: 'The signals', say: '4,812 sign-ups in 24 hours.' }] })
  // one request in 250 is 0.4%
  const columns = Array.from({ length: 25 }, (_, i) => ({ ...squares(b, 'ten requests', 1, 10, 26, 40, '#4a45a0'), x: i * 40 }))
  b.place('errors', { side: 'r', l: [b.t('0.4%', 380, { color: pink, gap: 10 }), b.t('of requests fail: 1 in 250', 120)], r: [b.over([...columns, { ...b.shape('rectangle', 46, 46, { fill: pink }), x: 12 * 40 - 10, y: 5 * 40 - 10 }], { w: 986, h: 386 })], steps: [{ id: 'errors', move: 'zoom', reason: 'detail', roll: 2, kicker: 'The signals', say: 'The error rate is 0.4%: one request in 250.' }] })
  const person = (name, does, fill, beat) => ({ ...b.row([b.shape('ellipse', 230, 230, { fill, words: name[0], style: inside(paper, 'Space Grotesk', 700, 130) }), b.t(`${name}\n${does}`, 100, { w: 720, face: 'Space Grotesk', weight: 700 })], { gap: 60, after: 56 }), beat })
  b.place('owners', { l: [b.t('Who owns what', 210)], r: [person('Mara', 'the release', pink, 1), person('Dev', 'on call', cyan, 2), person('Ines', 'support', lime, 3)], steps: [{ id: 'mara', move: 'pan', reason: 'follow', kicker: 'Who owns what', say: 'Mara has the release.' }, { id: 'dev', move: 'hold', reason: 'follow', kicker: 'Who owns what', say: 'Dev is on call.' }, { id: 'ines', move: 'hold', reason: 'follow', kicker: 'Who owns what', say: 'Ines has support, with replies in under two hours.' }] })
  const risk = (words, fill) => b.card([b.t(words, 120, { w: 870, face: 'Space Grotesk', weight: 700, color: paper, on: fill, gap: 0 })], { fill })
  b.place('risks', { side: 'r', l: [b.t('What could break', 210)], r: [risk('Checkout under load', pink), risk('Large file imports', cyan)], steps: [{ id: 'risks', move: 'pull', reason: 'compare', kicker: 'What could break', say: 'Checkout under load, and large file imports.' }] })
  b.place('ready', { l: [b.t('Go at nine?', 330, { w: 1050, color: lime }), b.t(INVENTED, 66, { color: muted })], steps: [{ id: 'ready', move: 'zoom', reason: 'arrive', fill: 0.7, kicker: 'The question', say: 'Everyone says yes, or it waits.' }] })
  return [b, ['cover', 'golive', 'announce', 'firstcall', 'signups', 'errors', 'mara', 'dev', 'ines', 'risks', 'ready']]
}

// ---------- the outage: a tile for each of its 41 minutes ----------
function outage() {
  const paper = '#0e3a8a', ink = '#ffffff', muted = '#b9cdf6', red = '#ff8a7a', amber = '#ffd257', green = '#8df0b8', line = '#5f85d6', b = board({ paper, ink, muted, display: 'IBM Plex Mono', displayWeight: 700, body: 'Inter' })
  const KIND = (minute) => (minute < 7 ? '#dbe6ff' : minute < 29 ? red : amber)
  const minutes = (until) => grid(41, 7, 148, (i) => b.shape('rectangle', 128, 128, { fill: i < until ? KIND(i) : '#1b4aa3' }))(b)
  const at = (id, time, says, until, color, move, tale) => b.place(id, { side: 'r', l: [b.t(time, 300, { color, gap: 20 }), b.t(says, 120, { face: 'Inter', weight: 700 })], r: [minutes(until)], steps: [{ id, move, reason: 'follow', kicker: time, say: tale }] })
  b.place('cover', { l: [b.small('Checkout outage, March 14'), b.t('41 minutes', 300, { w: 1100 })], r: [minutes(41), b.small('A tile for each minute')], gap: 140, steps: [{ id: 'cover', move: 'zoom', reason: 'context', kicker: 'Checkout outage', say: 'March 14. Checkout was down for 41 minutes.' }] })
  at('deploy', '14:02', 'Deploy 418 goes out', 1, '#dbe6ff', 'pan', 'Deploy 418 goes out. Nothing looks wrong.')
  at('spike', '14:09', 'Payment errors spike', 8, red, 'push', 'Seven minutes later payment errors spike.')
  at('rollback', '14:31', 'The rollback starts', 30, amber, 'pull', 'The rollback starts, after 22 minutes of errors.')
  at('recovered', '14:43', 'Checkout recovers', 41, green, 'zoom', 'Checkout recovers.')
  const load = (times, fill) => b.row(Array.from({ length: times }, () => b.shape('rectangle', 430, 220, { fill })), { gap: 40 })
  b.place('retry', { l: [b.t('A retry loop doubled the load', 150)], r: [b.small('Normal'), load(1, '#dbe6ff'), b.small('With the loop'), load(2, red)], steps: [{ id: 'retry', move: 'pan', reason: 'detail', kicker: 'Why it broke', say: 'A retry loop doubled the load.' }] })
  b.place('noalert', { side: 'r', l: [b.t('And no alert went off', 170)], r: [b.over([b.shape('ellipse', 700, 700, { fill: '#1b4aa3' }), { ...b.icon('siren', 460, line), x: 143, y: 100 }, outline(b, 'struck out', [[190, 170], [235, 135], [520, 500], [475, 535]], red)], { w: 700, h: 700 })], steps: [{ id: 'noalert', move: 'push', reason: 'detail', roll: -3, kicker: 'Why it broke', say: 'Nothing watched payment errors.' }] })
  const held = (big, words) => b.row([b.shape('ellipse', 250, 250, { fill: green, words: big, style: inside(paper, 'IBM Plex Mono', 700, 110) }), b.t(words, 100, { w: 690, face: 'Inter', weight: 700 })], { gap: 60, after: 70 })
  b.place('held', { l: [b.t('What held', 230)], r: [held('all', 'Every cart was saved'), held('6', 'minutes to a status update')], steps: [{ id: 'held', move: 'pan', reason: 'compare', kicker: 'What held', say: 'Every cart was saved, and the status page was updated in six minutes.' }] })
  const change = (words, fill) => b.card([b.t(words, 104, { w: 870, face: 'Inter', weight: 700, color: paper, on: fill, gap: 0 })], { fill })
  b.place('changes', { side: 'r', l: [b.t('Two changes', 230)], r: [change('An alert on payment errors', amber), change('A canary for every deploy', green)], steps: [{ id: 'changes', move: 'pull', reason: 'connect', kicker: 'What changes', say: 'An alert on payment errors, and a canary for every deploy.' }] })
  b.place('end', { l: [b.t('41 minutes, never again', 230, { w: 1600 }), b.t(INVENTED, 66, { color: muted })], steps: [{ id: 'end', move: 'zoom', reason: 'arrive', fill: 0.7, kicker: 'The goal', say: 'Never again.' }] })
  return [b, ['cover', 'deploy', 'spike', 'rollback', 'recovered', 'retry', 'noalert', 'held', 'changes', 'end']]
}

// ---------- the quarter: the runway is the headline ----------
function quarter() {
  const paper = '#f6f0e4', ink = '#1d1a16', muted = '#6b6255', red = '#c2321f', sand = '#ddcfb4', b = board({ paper, ink, muted, display: 'Abril Fatface', displayWeight: 400, body: 'PT Sans' })
  b.place('cover', { l: [b.small('Investor update', { color: red }), b.t('Our third quarter', 230)], r: [b.t('Q3', 500, { color: red, gap: 0 })], gap: 160, steps: [{ id: 'cover', move: 'zoom', reason: 'context', kicker: 'Investor update', say: 'The third quarter at a glance.' }] })
  const column = (thousand, fill, words, color) => b.over([{ ...b.shape('rectangle', 430, thousand * 9, { fill, words, style: inside(color, 'Abril Fatface', 400, 120) }), y: 756 - thousand * 9 }], { w: 430, h: 756 })
  b.place('revenue', { side: 'r', l: [b.t('$84k', 380, { gap: 10 }), b.t('a month, up 18%', 120, { color: red })], r: [b.row([column(71.2, sand, 'Q2', ink), column(84, red, 'Q3', paper)], { gap: 90 })], steps: [{ id: 'revenue', move: 'pan', reason: 'compare', kicker: 'Growth', say: 'Revenue is $84k a month, up 18%.' }] })
  b.place('teams', { l: [b.t('312', 480, { color: red, gap: 0 }), b.t('teams that pay', 130)], r: [b.over(Array.from({ length: 13 }, (_, i) => ({ ...squares(b, '24 teams', 2, 12, 26, 38, ink), x: i * 76 })), { w: 976, h: 444 })], steps: [{ id: 'teams', move: 'pull', reason: 'detail', kicker: 'Growth', say: '312 teams pay us.' }] })
  // nineteen months, one after another: the picture people take home
  const months = grid(19, 5, 200, (i) => b.shape('rectangle', 170, 170, { fill: red, words: String(i + 1), style: inside(paper, 'Abril Fatface', 400, 74) }))(b)
  b.place('runway', { side: 'r', l: [b.t('19 months of runway', 230)], r: [months], steps: [{ id: 'runway', move: 'push', reason: 'arrive', roll: -2, kicker: 'Runway', say: 'We have 19 months of runway.' }] })
  b.place('burn', { l: [b.t('$96k', 380, { gap: 10 }), b.t('spent a month', 130, { color: red })], steps: [{ id: 'burn', move: 'zoom', reason: 'detail', fill: 0.62, kicker: 'Runway', say: 'We burn $96k a month.' }] })
  const joins = (n, words, fill, color) => b.row([b.shape('ellipse', 260, 260, { fill, words: n, style: inside(color, 'Abril Fatface', 400, 130) }), b.t(words, 100, { w: 680 })], { gap: 60, after: 70 })
  b.place('people', { side: 'r', l: [b.t('Who joined', 230)], r: [joins('2', 'Two engineers', ink, paper), joins('+1', 'A head of support, from October', red, paper)], steps: [{ id: 'people', move: 'pan', reason: 'follow', kicker: 'Team', say: 'Two engineers are in, and a head of support starts in October.' }] })
  b.place('quote', { l: [b.t('“Three docs retired in a week.”', 230, { w: 1300 }), b.t('A pilot team', 80, { color: red })], steps: [{ id: 'quote', move: 'zoom', reason: 'context', fill: 0.76, kicker: 'From a pilot team', say: 'Three docs retired in a week.' }] })
  const ask = (words, fill, color) => b.card([b.t(words, 110, { w: 870, color, on: fill, gap: 0 })], { fill, shape: 'rectangle' })
  b.place('ask', { side: 'r', l: [b.t('Two asks', 260)], r: [ask('Intros to two design partners', red, paper), ask('A finance lead, one day a month', ink, paper)], steps: [{ id: 'ask', move: 'pull', reason: 'connect', kicker: 'Our ask', say: 'Intros to two design partners, and a finance lead one day a month.' }] })
  b.place('end', { l: [b.t('Who do you know?', 280, { w: 1350 }), b.t(INVENTED, 66, { color: muted })], steps: [{ id: 'end', move: 'zoom', reason: 'arrive', fill: 0.7, kicker: 'Our ask', say: 'Who do you know?' }] })
  return [b, ['cover', 'revenue', 'teams', 'runway', 'burn', 'people', 'quote', 'ask', 'end']]
}

// ---------- the roadmap: three bets on one year ----------
function bets() {
  const paper = '#07404a', ink = '#fff6e6', muted = '#9fd0cf', sun = '#ffb03b', coral = '#ff7a59', mint = '#7fe6c3', b = board({ paper, ink, muted, display: 'Manrope', displayWeight: 800, body: 'Inter' })
  // the year as four quarters; what ships stands in its quarter
  const Q = 240, year = (rows) => b.over([
    ...[0, 1, 2, 3].map((q) => ({ ...b.shape('rectangle', Q - 16, rows.length * 190 + 110, { fill: '#0c5560' }), x: q * Q })),
    ...[0, 1, 2, 3].map((q) => ({ ...b.t(`Q${q + 1}`, 72, { w: Q - 30, face: 'Manrope', weight: 800, color: muted, ax: 'middle' }), x: q * Q - 5, y: 14 })),
    ...rows.map(([from, color], i) => ({ ...b.shape('roundedrectangle', Q * 2 - 60, 140, { fill: color }), x: from * Q + 22, y: 120 + i * 190 })),
  ], { w: Q * 4 - 16, h: rows.length * 190 + 110 })
  const ships = (when, words, fill, beat) => ({ ...b.card([b.t(when, 100, { w: 870, face: 'Manrope', weight: 800, color: paper, on: fill, gap: 4 }), b.t(words, 80, { w: 870, color: paper, on: fill, gap: 0 })], { fill, pad: 60 }), beat })
  const bet = (id, n, name, color, side, [q1, one], [q2, two], move) => b.place(id, { side, l: [b.small(`Bet ${n}`, { color }), b.t(name, 240)], r: [ships(q1, one, color, 1), ships(q2, two, color, 2)], steps: [{ id, move, reason: 'detail', kicker: `Bet ${n}`, say: `${name}. ${q1}: ${one}.` }, { id: `${id}-2`, move: 'hold', reason: 'follow', kicker: `Bet ${n}`, say: `${q2}: ${two}.` }] })
  b.place('cover', { l: [b.small('A travel app’s year', { color: sun }), b.t('2027: three bets', 250)], r: [b.over([[sun, 0], [coral, 260], [mint, 520]].map(([fill, x], i) => ({ ...b.shape('ellipse', 460, 460, { fill, words: String(i + 1), style: inside(paper, 'Manrope', 800, 210) }), x, y: [180, 0, 240][i] })), { w: 980, h: 700 })], gap: 140, steps: [{ id: 'cover', move: 'zoom', reason: 'context', kicker: 'The 2027 roadmap', say: 'A travel app’s year, told as three bets.' }] })
  bet('offline', 1, 'Offline maps', sun, 'l', ['Q1', 'Maps that work on a plane'], ['Q2', 'Routes saved for 30 days'], 'pan')
  bet('groups', 2, 'Group trips', coral, 'r', ['Q2', 'One plan for the whole group'], ['Q3', 'Split the costs in the app'], 'pull')
  bet('carbon', 3, 'Carbon receipts', mint, 'l', ['Q3', 'The footprint of every booking'], ['Q4', 'The greener route by default'], 'pan')
  b.place('year', { side: 'r', l: [b.t('One bet hands over to the next', 170)], r: [year([[0, sun], [1, coral], [2, mint]])], steps: [{ id: 'year', move: 'zoom', reason: 'connect', kicker: 'The year', say: 'One bet hands over to the next, quarter by quarter.' }] })
  const struck = (words) => b.over([b.t(words, 130, { w: 1000, face: 'Manrope', weight: 800, color: muted }), { ...b.shape('rectangle', 960, 16, { fill: coral }), y: 82 }], { w: 1000, h: 190 })
  b.place('not', { l: [b.t('Not this year', 230)], r: [struck('Hotel bookings'), struck('A desktop app')], steps: [{ id: 'not', move: 'pan', reason: 'compare', roll: 2, kicker: 'Not this year', say: 'No hotel bookings, and no desktop app.' }] })
  b.place('end', { l: [b.t('Which bet would you drop?', 260, { w: 1150 }), b.t(INVENTED, 66, { color: muted })], steps: [{ id: 'end', move: 'zoom', reason: 'arrive', fill: 0.7, kicker: 'The question', say: 'Which bet would you drop?' }] })
  return [b, ['cover', 'offline', 'offline-2', 'groups', 'groups-2', 'carbon', 'carbon-2', 'year', 'not', 'end']]
}

// ---------- the first month: thirty days, and the week you are in ----------
function month() {
  const paper = '#fff4df', ink = '#3a2418', muted = '#7a5f4d', on = ['#e4572e', '#2f7f79', '#7a4fb5', '#c77700'], b = board({ paper, ink, muted, display: 'Fraunces', displayWeight: 700, body: 'Inter' })
  const days = (week) => grid(30, 7, 146, (i) => { const w = Math.floor(i / 7), now = w === week || (week === 3 && w === 4), past = week === null || w < week; return b.shape('ellipse', 126, 126, { fill: now ? on[week] : past ? '#e9cfa6' : '#f6e4c4', ...(i % 7 === 0 && { words: String(i + 1) }), style: inside(now ? '#ffffff' : ink, 'Fraunces', 700, 60) }) })(b)
  b.place('cover', { l: [b.small('Welcome aboard', { color: on[0] }), b.t('Your first 30 days', 240)], r: [days(null)], gap: 140, steps: [{ id: 'cover', move: 'zoom', reason: 'context', kicker: 'Welcome aboard', say: 'Your first 30 days, week by week.' }] })
  const WEEKS = [['Meet the team', 'Lunch with your buddy', 'A tour of the product'], ['Ship something small', 'Your first fix, reviewed by Dev', 'Show it at Friday demo'], ['Sit with customers', 'Join three customer calls', 'Share what you heard'], ['Own a project', 'Write your first plan', 'Then a check-in with Mara']]
  const order = ['cover']
  WEEKS.forEach(([name, one, two], w) => {
    const id = `week-${w + 1}`, todo = (words, beat) => ({ ...b.row([b.shape('ellipse', 70, 70, { fill: on[w] }), b.t(words, 84, { w: 860, face: 'Inter', weight: 700 })], { gap: 50, after: 40 }), beat })
    b.place(id, { side: w % 2 ? 'l' : 'r', l: [b.small(`Week ${w + 1}`, { color: on[w] }), b.t(name, 190, { gap: 60 }), todo(one, 1), todo(two, 2)], r: [days(w)], steps: [{ id, move: ['pan', 'pull', 'pan', 'push'][w], reason: 'follow', kicker: `Week ${w + 1}`, say: `${name}. ${one}.` }, { id: `${id}-2`, move: 'hold', reason: 'follow', kicker: `Week ${w + 1}`, say: `${two}.` }] })
    order.push(id, `${id}-2`)
  })
  b.place('end', { l: [b.t('Day 30: what would you change?', 240, { w: 1300 }), b.t(INVENTED, 66, { color: muted })], steps: [{ id: 'end', move: 'zoom', reason: 'arrive', fill: 0.7, kicker: 'Day 30', say: 'Tell Mara what you would change.' }] })
  return [b, [...order, 'end']]
}

// ---------- the trail crew: four camps, each higher than the last ----------
function trail() {
  const paper = '#f3e7c9', ink = '#17352c', muted = '#4f6a58', rust = '#c4491d', b = board({ paper, ink, muted, display: 'Anton', displayWeight: 400, body: 'PT Sans' })
  const W = 1150, H = 820, WAY = [[40, 690], [130, 650], [230, 610], [340, 560], [430, 500], [520, 470], [620, 400], [700, 360], [780, 270], [850, 190], [900, 130]], CAMPS = [2, 4, 6, 9]
  // the trail as footsteps, the ones already walked larger and red
  const steps = WAY.slice(1).flatMap(([x, y], i) => { const [x0, y0] = WAY[i], n = Math.max(1, Math.round(Math.hypot(x - x0, y - y0) / 42)); return Array.from({ length: n }, (_, k) => [Math.round(x0 + (x - x0) * k / n), Math.round(y0 + (y - y0) * k / n)]) })
  const mountain = (camp) => b.over([
    outline(b, 'far mountains', [[0, 820], [0, 470], [170, 290], [300, 400], [470, 200], [640, 330], [760, 180], [860, 240], [1060, 50], [1150, 190], [1150, 820]], '#dcc99a'),
    outline(b, 'the mountain', [[0, 820], [0, 730], ...WAY.map(([x, y]) => [x, y + 22]), [930, 92], [1000, 190], [1070, 330], [1150, 430], [1150, 820]], '#4d7a5e'),
    outline(b, 'the forest', [[0, 820], [0, 770], ...Array.from({ length: 23 }, (_, i) => [25 + i * 50, i % 2 ? 772 : 706]), [1150, 760], [1150, 820]], '#2c5442'),
    ...steps.filter(([x, y]) => CAMPS.every((k, i) => Math.hypot(x - WAY[k][0], y - WAY[k][1]) > (i === camp ? 74 : 54))).map(([x, y]) => { const size = x <= (camp < 0 ? 0 : WAY[CAMPS[camp] ?? WAY.length - 1][0]) ? 26 : 20; return { ...b.shape('ellipse', size, size, { fill: size > 20 ? rust : '#f3e7c9' }), x: x - size / 2, y: y - size / 2 } }),
    ...CAMPS.map((k, i) => { const [x, y] = WAY[k], now = i === camp, size = now ? 120 : 84; return { ...b.shape('ellipse', size, size, { fill: now ? rust : i < camp ? ink : '#ffffff', words: String(i + 1), style: inside(now || i < camp ? '#ffffff' : ink, 'Anton', 400, now ? 66 : 50) }), x: x - size / 2, y: y - size / 2 } }),
  ], { w: W, h: H })
  b.place('cover', { l: [b.small('Trail crew', { color: rust }), b.t('Six weeks, four camps', 260)], r: [mountain(-1)], steps: [{ id: 'cover', move: 'zoom', reason: 'context', kicker: 'Trail crew', say: 'Six weeks, four camps, one trail.' }] })
  const PLACES = [['Ridge Creek', 'Learn the tools', 'Clear 3 miles of deadfall'], ['Switchback Hill', 'Rebuild 40 stone steps', 'Drain the wet meadow'], ['Lake Basin', 'Bridge the outlet stream', 'Leave-no-trace check'], ['Summit Hut', 'Restock the hut', 'Last-night campfire']]
  PLACES.forEach(([name, one, two], i) => {
    const job = (words) => b.row([b.shape('triangle', 80, 80, { fill: rust }), b.t(words, 92, { w: 850, face: 'PT Sans', weight: 700 })], { gap: 44, after: 30 })
    b.place(`camp-${i + 1}`, { side: i % 2 ? 'l' : 'r', l: [b.small(`Camp ${i + 1}`, { color: rust }), b.t(name, 220, { gap: 50 }), job(one), job(two)], r: [mountain(i)], steps: [{ id: `camp-${i + 1}`, move: ['pan', 'pull', 'push', 'zoom'][i], reason: 'follow', roll: i === 2 ? -2 : 0, kicker: `Camp ${i + 1}`, say: `${name}. ${one}. ${two}.` }] })
  })
  b.place('end', { l: [b.t('One trail, open again', 260), b.t(INVENTED, 66, { color: muted })], r: [mountain(4)], steps: [{ id: 'end', move: 'zoom', reason: 'arrive', kicker: 'The season', say: 'One trail, open again.' }] })
  return [b, ['cover', 'camp-1', 'camp-2', 'camp-3', 'camp-4', 'end']]
}

// ---------- the night shift: forty nurses, a dot for each ----------
function night() {
  const paper = '#1d2147', ink = '#fdf3dc', muted = '#aab0da', lamp = '#ffc857', rose = '#ff9d8a', mint = '#8fe0cf', dark = '#343a72', b = board({ paper, ink, muted, display: 'Lora', displayWeight: 700, body: 'Inter' })
  const nurses = (lit, fill) => grid(40, 8, 126, (i) => b.shape('ellipse', 106, 106, { fill: i < lit ? fill : dark }))(b)
  const moon = b.over([b.shape('ellipse', 760, 760, { fill: lamp }), { ...b.shape('ellipse', 640, 640, { fill: paper }), x: 250, y: 10 }], { w: 900, h: 760 })
  b.place('cover', { l: [b.small('Night-shift handover', { color: lamp }), b.t('What 40 nurses told us', 220)], r: [moon], steps: [{ id: 'cover', move: 'zoom', reason: 'context', kicker: 'Night-shift handover', say: 'Forty interviews with night nurses.' }] })
  const found = (id, count, says, words, fill, side, move) => {
    b.place(id, { side, l: [b.t(`${count} of 40`, 260, { color: fill, w: 1050, gap: 30 }), b.t(says, 130)], r: [nurses(count, fill), b.small('A dot for each nurse')], steps: [{ id, move, reason: 'detail', kicker: says, say: `${count} of 40 said so.` }] })
    b.place(`${id}-said`, { l: [b.t(`“${words}”`, 200, { w: 1300, color: fill })], steps: [{ id: `${id}-said`, move: 'push', reason: 'context', fill: 0.74, kicker: says, say: words.replaceAll('\n', ' ') }] })
  }
  found('paper', 27, 'Notes live on paper', 'I chart\nat 3 a.m.,\none-handed.', lamp, 'r', 'pan')
  found('alarms', 31, 'Alarms drown the signal', 'Half the beeps mean nothing.', rose, 'l', 'pull')
  // a tile for each minute of the handover, and the day shift waiting under it
  b.place('long', { side: 'r', l: [b.t('22 minutes', 200, { color: mint, w: 1200, gap: 30 }), b.t('A handover runs long', 130)], r: [grid(22, 6, 166, () => b.shape('roundedrectangle', 146, 146, { fill: mint }))(b), b.small('On average')], steps: [{ id: 'long', move: 'pan', reason: 'detail', kicker: 'Handover runs long', say: '22 minutes on average, while the day shift waits.' }] })
  const pilot = (words, fill) => b.card([b.t(words, 110, { w: 870, face: 'Lora', weight: 700, color: paper, on: fill, gap: 0 })], { fill })
  b.place('pilot', { l: [b.t('Two things to try', 230)], r: [pilot('Voice notes at the bedside', lamp), pilot('Quiet hours for low alarms', rose)], steps: [{ id: 'pilot', move: 'pull', reason: 'connect', kicker: 'What we pilot', say: 'Voice notes at the bedside, and quiet hours for low alarms.' }] })
  b.place('end', { l: [b.t('Which one first?', 280, { w: 1250 }), b.t(INVENTED, 66, { color: muted })], steps: [{ id: 'end', move: 'zoom', reason: 'arrive', fill: 0.7, kicker: 'The question', say: 'Which one would you try first?' }] })
  return [b, ['cover', 'paper', 'paper-said', 'alarms', 'alarms-said', 'long', 'pilot', 'end']]
}

// `description` is what the listing says of it: the site's words, without the look the telling does not have
const entry = (slug, title, summary, color, telling) => { const one = { slug, title, summary, description: SHOWCASE_DESCRIPTIONS[slug].replace(/, in the \w+ style/, '').replace('drawn as a route, week by week', 'counted out, week by week'), background: { color }, ops: () => [] }; return Object.freeze({ ...one, build: retold(one, telling) }) }
export const SHOWCASE_BOARDS = Object.freeze([
  entry('launch-war-room', 'Launch day war room', 'A launch, live: the countdown, the signals, the owners and the risks. An example built by Slatebox.', '#0b0a1f', launch),
  entry('checkout-postmortem', 'The 41-minute checkout outage', 'An incident review that replays the timeline minute by minute. An example built by Slatebox.', '#0e3a8a', outage),
  entry('investor-update', 'Q3 investor update', 'A quarterly update with the runway as the headline. An example built by Slatebox.', '#f6f0e4', quarter),
  entry('roadmap-bets', '2027: three bets', 'A travel app’s roadmap told as three bets. An example built by Slatebox.', '#07404a', bets),
  entry('first-month', 'Your first month', 'A new teammate’s first 30 days, week by week. An example built by Slatebox.', '#fff4df', month),
  entry('trail-crew', 'Trail crew season', 'A volunteer trail crew’s season: six weeks, four camps, one trail. An example built by Slatebox.', '#f3e7c9', trail),
  entry('night-shift', 'What night nurses told us', 'Forty interviews with night nurses, and the pilots they led to. An example built by Slatebox.', '#1d2147', night),
])

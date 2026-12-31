// A stand-in for the model behind the design steps (web/app/server/design): it answers every request the steps send, in
// the ways a real model does and in the ways one shouldn't. Used by design-steps.test.mjs and design-steps.spec.mjs.
// Its designs were written for these tests; none is an example of what the model bound in AI control makes.

import { pixelsOf } from '../web/app/server/design/picture.mjs'

export const REQUESTS = Object.freeze({
  bakery: "Make an Instagram post for our bakery grand opening, Saturday May 3 at 9am, 12 Oak Street. Free croissants for the first 50 people! Rosie's Bakery",
  swap: 'A flyer for the record swap: Sunday March 14, 11am to 4pm, Union Hall, 40 Mill Lane. Bring your old vinyl. Free entry',
  talk: 'Make a poster for our talk "Boring is fast" by Dana Reyes, June 12, 6 pm, room 204. Navy background please, 16:9',
  pumpkin: 'A square post that says "Pumpkins are here" and nothing else on it. Orange',
  wedding: 'Wedding invitation, no pictures. Elena Ruiz and Marcus Webb, September 20 at 4 pm, Hillcrest Farm. Reply by August 1',
})

const place = (n, left, top, width, height, align = 'left', on = 'page') => ({ n, left, top, width, height, align, on })
const word = (n, text, level, by = 'them') => ({ n, text, by, level })
const idea = (move, more) => ({ move, idea: 'One sentence.', picture: '', touch: '', empty: 'the middle', type: 'block', art: { left: 0, top: 0, width: 100, height: 100, off: [] }, ...more })

const WORDS = {
  bakery: [word(1, 'Free croissants', 'headline'), word(2, "Rosie's Bakery grand opening", 'second'), word(3, 'Saturday, May 3 at 9 am', 'second'), word(4, '12 Oak Street', 'small'), word(5, 'For the first 50 people', 'small')],
  swap: [word(1, 'Record swap', 'headline'), word(2, 'Bring your old vinyl', 'second'), word(3, 'Sunday, March 14', 'second'), word(4, '11 am to 4 pm', 'small'), word(5, 'Union Hall, 40 Mill Lane', 'small'), word(6, 'Free entry', 'small')],
  talk: [word(1, 'Boring is fast', 'headline'), word(2, 'Dana Reyes', 'second'), word(3, 'June 12, 6 pm', 'small'), word(4, 'Room 204', 'small')],
  pumpkin: [word(1, 'Pumpkins are here', 'headline')],
  wedding: [word(1, 'Elena Ruiz and Marcus Webb', 'headline'), word(2, 'September 20 at 4 pm', 'second'), word(3, 'Hillcrest Farm', 'second'), word(4, 'Reply by August 1', 'small')],
}

const IDEAS = {
  bakery: [
    idea('type', { type: 'fat-serif', colors: { page: '#c8372d', words: '#fff4df', main: '#eda31d', second: '#7d1f1a', loud: '#ffd34d' }, places: [place(1, 6, 6, 88, 50), place(2, 6, 72, 60, 8), place(3, 6, 80, 60, 6), place(4, 6, 88, 40, 4), place(5, 6, 92, 50, 4)] }),
    idea('swap', { idea: 'The croissant is the moon over the street before opening.', picture: 'a huge croissant as a crescent moon, seen flat, over a row of dark roofs', touch: 'the headline sits in the hollow of the crescent', type: 'soft-serif', colors: { page: '#14264a', words: '#f7efdc', main: '#eda31d', second: '#0b1730', loud: '#ff6b4a' }, art: { left: 35, top: 10, width: 80, height: 62, off: ['right'] }, places: [place(1, 6, 6, 62, 28), place(2, 6, 70, 50, 6), place(3, 6, 78, 60, 6), place(4, 6, 87, 40, 4), place(5, 6, 91, 50, 4)] }),
    idea('split', { idea: 'The oven door divides the page and bread light spills across it.', picture: 'an oven window, very large, with three loaves glowing inside', touch: 'the facts stand on the dark half', type: 'exact', colors: { page: '#f0b429', words: '#2c1508', main: '#7a3b12', second: '#4b2410', loud: '#c8372d' }, art: { left: -5, top: 38, width: 110, height: 36, off: ['left', 'right'] }, places: [place(1, 6, 6, 80, 28), place(2, 6, 78, 60, 6), place(3, 6, 84, 60, 6), place(4, 6, 90, 40, 4), place(5, 50, 90, 44, 4, 'left')] }),
  ],
  swap: [
    idea('type', { type: 'poster', colors: { page: '#f5cf2f', words: '#141414', main: '#c8372d', second: '#141414', loud: '#c8372d' }, places: [place(1, 7, 6, 86, 50), place(2, 7, 62, 60, 8), place(3, 7, 74, 60, 6), place(4, 7, 82, 40, 4), place(5, 7, 87, 60, 4), place(6, 7, 92, 40, 4)] }),
    idea('close', { idea: 'One record so large that it runs off three sides, and the date is its label.', picture: 'a vinyl record from above, very large, grooves and a label', touch: 'the facts stand on the flat page beside it', type: 'poster', colors: { page: '#ec7a1c', words: '#1b0f08', main: '#1b1512', second: '#f7efdc', loud: '#c8372d' }, art: { left: 20, top: 30, width: 110, height: 60, off: ['right'] }, places: [place(1, 7, 6, 86, 24), place(2, 7, 31, 40, 5), place(3, 7, 74, 40, 6), place(4, 7, 82, 40, 4), place(5, 7, 87, 50, 4), place(6, 7, 92, 40, 4)] }),
    idea('many', { idea: 'Nine records in rows and one of them is missing its label.', picture: 'nine records in three rows, seen from above, one of them red', touch: 'the headline is above the first row', type: 'exact', colors: { page: '#157a7c', words: '#f7efdc', main: '#0c2f30', second: '#eda31d', loud: '#ff6b4a' }, art: { left: 5, top: 30, width: 90, height: 45, off: [] }, places: [place(1, 7, 6, 86, 20), place(2, 7, 25, 60, 4), place(3, 7, 80, 60, 5), place(4, 7, 86, 40, 4), place(5, 7, 90, 60, 4), place(6, 60, 86, 33, 4)] }),
  ],
  talk: [
    idea('type', { type: 'exact', colors: { page: '#0f2340', words: '#ffffff', main: '#2bb3a8', second: '#2bb3a8', loud: '#ffd34d' }, places: [place(1, 5, 8, 90, 55), place(2, 5, 74, 40, 8), place(3, 5, 84, 40, 6), place(4, 5, 90, 40, 5)] }),
    idea('path', { idea: 'One straight line runs through a tangle and gets there first.', picture: 'a straight bright bar across the page through a pale tangle of loops', touch: 'the bar underlines the headline', type: 'block', colors: { page: '#1b3a68', words: '#ffffff', main: '#2bb3a8', second: '#2b4d80', loud: '#ffd34d' }, art: { left: -5, top: 45, width: 110, height: 20, off: ['left', 'right'] }, places: [place(1, 5, 8, 80, 32), place(2, 5, 74, 40, 8), place(3, 5, 84, 40, 6), place(4, 5, 90, 40, 5)] }),
  ],
}
IDEAS.pumpkin = [
  idea('type', { type: 'poster', colors: { page: '#ec7a1c', words: '#2a1206', main: '#7a2f0a', second: '#ffd9b0', loud: '#fff4df' }, places: [place(1, 6, 6, 88, 88)] }),
  idea('close', { idea: 'The pumpkin is the page.', picture: 'the top of a pumpkin from the front, filling the lower half, with its stalk', touch: 'the words stand over the stalk', type: 'fat-serif', colors: { page: '#2a1206', words: '#ffd9b0', main: '#ec7a1c', second: '#4f7a3a', loud: '#ffd34d' }, art: { left: -10, top: 48, width: 120, height: 65, off: ['left', 'right', 'bottom'] }, places: [place(1, 6, 6, 88, 36)] }),
]
IDEAS.wedding = [
  idea('type', { type: 'quiet-serif', colors: { page: '#23492f', words: '#f7efdc', main: '#c39a3a', second: '#c39a3a', loud: '#e8c874' }, places: [place(1, 10, 10, 80, 45, 'center'), place(2, 10, 66, 80, 6, 'center'), place(3, 10, 74, 80, 6, 'center'), place(4, 10, 88, 80, 4, 'center')] }),
  idea('type', { type: 'book', colors: { page: '#f7efdc', words: '#3a2618', main: '#c4643f', second: '#c4643f', loud: '#a8442a' }, places: [place(1, 8, 12, 84, 40), place(2, 8, 66, 80, 6), place(3, 8, 74, 80, 6), place(4, 8, 88, 80, 4)] }),
  idea('type', { type: 'typed', colors: { page: '#6b2f5b', words: '#fbe9f2', main: '#e8c874', second: '#e8c874', loud: '#e8c874' }, places: [] }),
]

// Drawings in the page's coordinates, with the marks for repeats and the colors by name.
const DRAWINGS = {
  swap: (w, h, fine) => `<svg viewBox="0 0 ${w} ${h}"><title>A crescent croissant over dark roofs</title><g id="back"><rect x="0" y="${h - 90}" width="${w}" height="90" fill="second"/><g repeat="7" step="170 0"><path d="M10 ${h - 80} L10 ${h - 140} L80 ${h - 200} L150 ${h - 140} L150 ${h - 80}Z" fill="second"/></g></g>
<g id="main"><path d="M640 560 C980 470 1210 720 1090 1010 C1030 1130 900 1180 800 1130 C900 1080 960 990 940 890 C915 760 800 660 640 560Z" fill="main"/>${fine ? `<path d="M690 580 C930 560 1110 740 1050 980 C1040 790 900 640 690 580Z" fill="main-light"/><path d="M800 1130 C900 1180 1030 1130 1090 1010 C1000 1090 900 1130 800 1130Z" fill="main-dark"/><g repeat="6" turn="13" about="700 1000"><path d="M800 575 Q850 630 850 700 L835 700 Q825 640 785 580Z" fill="main-dark"/></g>` : ''}</g></svg>`,
  split: (w, h) => `<svg viewBox="0 0 ${w} ${h}"><title>Three loaves behind an oven window</title><g id="main"><rect x="-40" y="480" width="${w + 80}" height="500" fill="main"/><rect x="40" y="530" width="${w - 80}" height="400" rx="40" fill="second"/><g repeat="3" step="320 0"><path d="M90 860 C90 700 160 660 220 660 C290 660 350 700 350 860Z" fill="page"/><path d="M130 760 L190 700 L205 712 L145 775Z" fill="page-dark"/><path d="M200 760 L260 700 L275 712 L215 775Z" fill="page-dark"/></g></g></svg>`,
  close: (w, h, fine) => `<svg viewBox="0 0 ${w} ${h}"><title>A record, very large</title><g id="main"><circle cx="${w * 0.78}" cy="${h * 0.6}" r="${w * 0.52}" fill="main"/>${fine ? `<g repeat="14" grow="0.93" about="${Math.round(w * 0.78)} ${Math.round(h * 0.6)}"><circle cx="${Math.round(w * 0.78)}" cy="${Math.round(h * 0.6)}" r="${Math.round(w * 0.5)}" fill="none" stroke="main-light" stroke-width="3"/></g>` : ''}<circle cx="${w * 0.78}" cy="${h * 0.6}" r="${w * 0.17}" fill="second"/><circle cx="${w * 0.78}" cy="${h * 0.6}" r="${w * 0.02}" fill="page"/></g></svg>`,
  many: (w, h) => `<svg viewBox="0 0 ${w} ${h}"><title>Nine records</title><g id="main"><g repeat="3 3" step="${Math.round(w * 0.3)} ${Math.round(h * 0.155)}"><circle cx="${w * 0.2}" cy="${h * 0.4}" r="${w * 0.092}" fill="main"/><circle cx="${w * 0.2}" cy="${h * 0.4}" r="${w * 0.03}" fill="second"/></g></g><g id="small"><circle cx="${w * 0.8}" cy="${h * 0.71}" r="${w * 0.03}" fill="loud"/></g></svg>`,
  path: (w, h, fine) => `<svg viewBox="0 0 ${w} ${h}"><title>A straight line through a tangle</title><g id="back"><g repeat="9" step="210 0"><circle cx="110" cy="${h * 0.56}" r="105" fill="none" stroke="second" stroke-width="${fine ? 18 : 26}"/></g></g><g id="main"><rect x="-20" y="${h * 0.53}" width="${w + 40}" height="60" fill="main"/></g></svg>`,
  pumpkin: (w, h, fine) => `<svg viewBox="0 0 ${w} ${h}"><title>The top of a pumpkin</title><g id="main"><ellipse cx="${w / 2}" cy="${h * 0.98}" rx="${w * 0.62}" ry="${h * 0.42}" fill="main"/>${fine ? `<ellipse cx="${w * 0.2}" cy="${h}" rx="${w * 0.16}" ry="${h * 0.38}" fill="main-dark"/><ellipse cx="${w * 0.8}" cy="${h}" rx="${w * 0.16}" ry="${h * 0.38}" fill="main-dark"/><ellipse cx="${w * 0.5}" cy="${h}" rx="${w * 0.15}" ry="${h * 0.4}" fill="main-light"/>` : ''}<path d="M${w * 0.47} ${h * 0.6} L${w * 0.45} ${h * 0.48} L${w * 0.54} ${h * 0.46} L${w * 0.54} ${h * 0.6}Z" fill="second"/></g></svg>`,
}
const drawingFor = (which, move, w, h, fine) => (which === 'pumpkin' ? DRAWINGS.pumpkin : DRAWINGS[move])(w, h, fine)

export const answers = { WORDS, IDEAS, DRAWINGS }
const usage = (inputTokens, outputTokens) => ({ inputTokens, outputTokens, totalTokens: inputTokens + outputTokens })
const call = (name, args, tokens = 200) => ({ toolCall: { name, arguments: args }, message: { content: '' }, usage: usage(3000, tokens) })
const words = (text, tokens = 1500) => ({ message: { content: text }, usage: usage(3500, tokens) })

// Of two pictures, the one with more on it: a drawing before type alone (it has more colors), then the larger file. The same choice whichever comes first.
async function fuller(request) {
  const [a, b] = await Promise.all(request.prompts.flatMap((p) => p.content).filter((p) => p.type === 'image').map(async ({ source }) => {
    const { data } = await pixelsOf(Buffer.from(source.data, 'base64')), many = new Map()
    for (let i = 0; i < data.length; i += 3) { const key = (data[i] >> 4) * 256 + (data[i + 1] >> 4) * 16 + (data[i + 2] >> 4); many.set(key, (many.get(key) ?? 0) + 1) }
    const colors = [...many.values()].filter((n) => n > data.length / 600).length
    return (colors > 3 ? 1e8 : 0) + source.data.length
  }))
  return b > a ? 'B' : 'A'
}
/** What a request asks, as the steps built it. */
export function readRequest(request) {
  const tool = request.function_call?.name ?? null
  const text = request.prompts.flatMap((p) => p.content).filter((p) => p.type === 'text').map((p) => p.text).join('\n')
  const known = /```json\n([\s\S]*?)\n```/.exec(text)?.[1]
  return { tool, text, known: known ? JSON.parse(known) : null, images: request.prompts.flatMap((p) => p.content).filter((p) => p.type === 'image').length, task: /is a rough, to choose/.test(request.system) ? 'rough' : /Draw only the groups back/.test(request.system) ? 'rest' : 'main' }
}

/**
 * The stand-in. `which`: a request of REQUESTS. overrides: { idea, seen, judge, pick, repairs, draw } — each (info, n) → an
 * answer, or undefined for the good one. sent: every request, in order.
 */
export function standIn(which, overrides = {}) {
  const sent = []
  const count = {}
  const ask = async (step, request, options = {}) => {
    const info = { step, options, ...readRequest(request) }
    const kind = { design_ideas: 'idea', design_seen: 'seen', design_pick: 'pick', design_repairs: 'repairs', design_same: 'same', design_judge: 'judge' }[info.tool] ?? 'draw'
    count[kind] = (count[kind] ?? 0) + 1
    sent.push({ kind, step, request, options, info })
    const own = await overrides[kind]?.(info, count[kind], request, options)
    if (own !== undefined) return own
    if (kind === 'idea') return call('design_ideas', { question: '', words: WORDS[which], ideas: IDEAS[which] }, 2600)
    if (kind === 'seen') return call('design_seen', { first: WORDS[which][0].text, next: WORDS[which][1]?.text ?? '', drawn: 'a clear thing', known: 'anyone', wrong: '', purpose: 'an event', hard: '', broken: '' }, 90)
    if (kind === 'judge') return call('design_judge', { what: 'a clear thing', fits: 'yes', cut: '', crossed: '', unreadable: '', readBack: '', hang: 'yes', why: 'it is plain and right' }, 90)
    if (kind === 'same') return call('design_same', { same: 'yes' }, 20)
    if (kind === 'pick') return call('design_pick', { a_notice: 'x', a_weakest: 'the small words', b_notice: 'y', b_weakest: 'the gap', stops: 'B', made: 'B', better: await fuller(request), ready: false }, 120)
    if (kind === 'repairs') return call('design_repairs', { seen: 'The drawing could be larger.', repairs: [{ part: 'main', do: 'larger', how: 'a fifth larger', why: 'it is timid' }] }, 150)
    const [, , w, h] = info.known.viewBox.split(' ').map(Number)
    const move = IDEAS[which].find((each) => each.picture && each.picture === info.known.picture)?.move ?? 'swap'
    return words(`Here it is.\n\`\`\`svg\n${drawingFor(which, move, w, h, info.task !== 'rough')}\n\`\`\``, info.task === 'rough' ? 900 : 4000)
  }
  return { ask, sent, count, call, words }
}

/**
 * Whether one note is drawn in the same place in two pictures of a page: { like: 1 when the same, near 0 when it is
 * missing from one; dx, dy: how far it sits from its place }. a, b: { data (one byte a pixel), width, height } at `scale`
 * of the page. How heavy a painter draws its letters does not count, only where they are.
 */
export function lineUp(a, b, box, scale, reach = 6) {
  const [x1, y1, x2, y2] = [Math.max(reach, Math.floor(box.x * scale)), Math.max(reach, Math.floor(box.y * scale)), Math.min(a.width - reach, Math.ceil((box.x + box.width) * scale)), Math.min(a.height - reach, Math.ceil((box.y + box.height) * scale))]
  let best = { like: -1, dx: 0, dy: 0 }
  for (let dy = -reach; dy <= reach; dy += 1) for (let dx = -reach; dx <= reach; dx += 1) {
    let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0
    for (let y = y1; y < y2; y += 1) for (let x = x1; x < x2; x += 1) {
      const p = a.data[(y + dy) * a.width + x + dx], q = b.data[y * b.width + x]
      n += 1; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q
    }
    const spread = Math.sqrt((n * aa - sa * sa) * (n * bb - sb * sb))
    const like = spread ? (n * ab - sa * sb) / spread : 0
    if (like > best.like) best = { like, dx: dx / scale, dy: dy / scale }
  }
  return best
}

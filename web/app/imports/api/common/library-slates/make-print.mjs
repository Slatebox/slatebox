// Library slates for "Make & print": pages laid out to print. Each is one Letter page at true size
// (96 canvas units to the inch, inside the half-inch margin Export › PDF keeps: 720 × 960), so
// Export › PDF prints it on one Letter sheet at full size (Pages: Tiled, true size), and on A4 with
// Pages: One page.
// Everything sits on the page: nothing to cut off. The page and its color bands are locked, so the
// words on top are what a click picks; unlock the page to move it.
//
// Icons are Living architecture's pinned public-domain Noun Project outlines (role-icons.mjs), each
// grouped with the card it marks, so the two move together. The sign-up code is a drawn stand-in
// (three corner squares and a few dots), not a working code: the poster says to put the real one there.
import { ROLE_ICONS } from '../architecture/role-icons.mjs'

export const PAGE = Object.freeze({ width: 720, height: 960 })
const OPS = 50

// ─── Building blocks: each returns one add_nodes operation ─────────────────────────────────────

const box = (x, y, width, height) => ({ x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) })

/** A note: shape, place and look. */
function note(id, { x, y, w, h, text = '', shape = 'rectangle', style = {} }) {
  return { kind: 'add_nodes', count: 1, ids: [id], shape, text, ...box(x, y, w, h), style }
}

/** Words with no box around them. */
function words(id, { x, y, w, h, text, size = 16, font = 'Manrope', color = '#1a202c', align = 'left', valign = 'top', style = {} }) {
  return note(id, {
    x, y, w, h, text,
    style: { backgroundColor: 'transparent', borderWidth: 0, foregroundColor: color, fontFamily: font, fontSize: size, textXAlign: align, textYAlign: valign, ...style },
  })
}

/** An icon (a pinned outline) whose longer side is `size`, centered on (cx, cy), grouped with `groupId`. */
function icon(id, key, { cx, cy, size = 36, color, groupId }) {
  const outline = ROLE_ICONS[key]
  if (!outline) throw new Error(`make-print: no icon ${key}`)
  const width = outline.aspect >= 1 ? size : size * outline.aspect
  const height = outline.aspect >= 1 ? size / outline.aspect : size
  return {
    kind: 'add_nodes', count: 1, ids: [id], text: '',
    shape: { name: outline.name, d: outline.d, fillRule: outline.fillRule === 'evenodd' ? 'evenodd' : 'nonzero' },
    ...box(cx - width / 2, cy - height / 2, Math.max(20, width), Math.max(20, height)),
    style: { backgroundColor: color, borderColor: color, borderWidth: 0, ...(groupId && { groupId }) },
  }
}

/** The sheet itself: white, a thin edge, locked so a click picks what is on it. */
const page = (id, { fill = '#ffffff', edge = '#cbd5e0' } = {}) =>
  note(id, { x: 0, y: 0, w: PAGE.width, h: PAGE.height, style: { backgroundColor: fill, borderColor: edge, borderWidth: 1, locked: true } })

/** Operations as plans of at most 50 (the applier's limit per plan). */
function plansOf(message, operations) {
  const plans = []
  for (let k = 0; k < operations.length; k += OPS) plans.push({ message, operations: operations.slice(k, k + OPS) })
  return plans
}

/**
 * A stand-in for a sign-up code: the three corner squares a scanner looks for and a scatter of dots,
 * in one outline of at most 24 parts (the engine's limit), drawn in a 100 box. Not scannable.
 */
export function codeStandIn() {
  const sq = (x, y, s) => `M${x} ${y}H${x + s}V${y + s}H${x}Z`
  const finder = (x, y) => `${sq(x, y, 28)}${sq(x + 5, y + 5, 18)}${sq(x + 9, y + 9, 10)}`
  const dots = [[38, 4], [50, 12], [38, 24], [62, 30], [4, 38], [20, 46], [42, 42], [56, 50], [80, 40], [90, 56], [44, 62], [66, 66], [84, 78], [40, 84], [60, 90]]
  return { name: 'sign-up code stand-in', d: finder(0, 0) + finder(72, 0) + finder(0, 72) + dots.map(([x, y]) => sq(x, y, 8)).join(''), fillRule: 'evenodd' }
}

// ─── One-page event poster ─────────────────────────────────────────────────────────────────────

const POSTER = Object.freeze({ cream: '#fff8ec', coral: '#f2542d', sun: '#ffc93c', ink: '#14213d', teal: '#0e9594', white: '#ffffff' })

export function eventPosterPlans() {
  const c = POSTER
  const ops = [
    page('ep_page', { fill: c.cream, edge: '#e2d6c2' }),
    // The headline band, with a sun burst that says it is free.
    note('ep_band', { x: 0, y: 0, w: 720, h: 330, style: { backgroundColor: c.coral, borderWidth: 0, locked: true } }),
    words('ep_kicker', { x: 40, y: 36, w: 440, h: 34, text: 'the neighborhood makers club presents', size: 18, color: c.cream, font: 'Space Grotesk' }),
    words('ep_title', { x: 36, y: 74, w: 470, h: 180, text: 'Community\nbuild night', size: 66, font: 'Abril Fatface', color: c.white }),
    words('ep_sub', { x: 40, y: 262, w: 640, h: 48, text: 'bring a project, or start one here.\ntools, snacks and friendly help are on us.', size: 18, color: c.cream }),
    note('ep_burst', {
      x: 516, y: 40, w: 172, h: 172, shape: 'star', text: 'free',
      style: { backgroundColor: c.sun, borderColor: c.ink, borderWidth: 3, foregroundColor: c.ink, fontFamily: 'Abril Fatface', fontSize: 30, textXAlign: 'middle', textYAlign: 'middle', rotationAngle: 12 },
    }),
  ]
  // When, where, who: three cards, each with its icon and its words inside the edge.
  const facts = [
    ['when', 'clock', 'thursday, march 12\n6 to 9 pm'],
    ['where', 'globe', 'community hall, room b\n12 example street'],
    ['who', 'users', 'everyone 12 and up\nno experience needed'],
  ]
  facts.forEach(([label, iconKey, detail], k) => {
    const x = 40 + k * 220
    const id = `ep_${label}`
    ops.push(note(id, { x, y: 364, w: 200, h: 156, shape: 'roundedrectangle', style: { backgroundColor: c.white, borderColor: c.ink, borderWidth: 3, groupId: id } }))
    ops.push(icon(`${id}_icon`, iconKey, { cx: x + 100, cy: 400, size: 40, color: c.coral, groupId: id }))
    ops.push(words(`${id}_label`, { x: x + 12, y: 428, w: 176, h: 26, text: label, size: 20, font: 'Abril Fatface', color: c.ink, align: 'middle', style: { groupId: id } }))
    ops.push(words(`${id}_text`, { x: x + 12, y: 458, w: 176, h: 48, text: detail, size: 14, color: c.ink, align: 'middle', style: { groupId: id } }))
  })
  // What's on: four time slots, read left to right.
  ops.push(words('ep_whatson', { x: 40, y: 546, w: 400, h: 40, text: 'what’s on', size: 28, font: 'Abril Fatface', color: c.ink }))
  const slots = [
    ['6:00', 'doors open,\ngrab a table', c.teal, c.white],
    ['6:30', 'five-minute\nshow and tell', c.sun, c.ink],
    ['7:00', 'build tables\nand help desk', c.coral, c.white],
    ['8:30', 'share plans\nfor next time', c.ink, c.white],
  ]
  slots.forEach(([time, what, fill, text], k) => {
    const x = 40 + k * 164
    const id = `ep_slot${k + 1}`
    ops.push(note(id, { x, y: 596, w: 148, h: 104, shape: 'roundedrectangle', style: { backgroundColor: fill, borderWidth: 0, groupId: id } }))
    ops.push(words(`${id}_time`, { x: x + 10, y: 606, w: 128, h: 34, text: time, size: 26, font: 'Abril Fatface', color: text, align: 'middle', style: { groupId: id } }))
    ops.push(words(`${id}_what`, { x: x + 10, y: 644, w: 128, h: 46, text: what, size: 14, color: text, align: 'middle', style: { groupId: id } }))
  })
  // The ask: save a seat, with the code to scan.
  ops.push(note('ep_cta', { x: 40, y: 728, w: 448, h: 192, shape: 'roundedrectangle', style: { backgroundColor: c.ink, borderWidth: 0, groupId: 'ep_cta' } }))
  ops.push(words('ep_cta_title', { x: 68, y: 752, w: 392, h: 52, text: 'save your seat', size: 38, font: 'Abril Fatface', color: c.sun, style: { groupId: 'ep_cta' } }))
  ops.push(words('ep_cta_text', { x: 68, y: 814, w: 392, h: 84, text: 'spots are limited to 40 makers.\nscan the code, or sign up at the\nfront desk. bring a friend.', size: 17, color: c.cream, style: { groupId: 'ep_cta' } }))
  ops.push(note('ep_codecard', { x: 508, y: 728, w: 172, h: 192, shape: 'roundedrectangle', style: { backgroundColor: c.white, borderColor: c.ink, borderWidth: 3, borderStyle: 'dashed', groupId: 'ep_codecard' } }))
  ops.push({ kind: 'add_nodes', count: 1, ids: ['ep_code'], text: '', shape: codeStandIn(), ...box(542, 746, 104, 104), style: { backgroundColor: c.ink, borderWidth: 0, groupId: 'ep_codecard' } })
  ops.push(words('ep_code_text', { x: 518, y: 864, w: 152, h: 40, text: 'put your\nsign-up code here', size: 12, color: c.ink, align: 'middle', style: { groupId: 'ep_codecard' } }))
  return plansOf('Made a one-page event poster', ops)
}

// ─── Printable workshop handout ────────────────────────────────────────────────────────────────

const HANDOUT = Object.freeze({ deep: '#1f4e5f', mint: '#d8f3ec', teal: '#2a9d8f', sun: '#fff1a8', ink: '#1a202c', soft: '#64748b', line: '#94a3b8', white: '#ffffff' })

export function workshopHandoutPlans() {
  const c = HANDOUT
  // A section heading: its icon and its words, one group (no note holds them both).
  const heading = (id, iconKey, x, y, text) => [
    words(id, { x: x + 40, y, w: 260, h: 34, text, size: 20, font: 'Fraunces', color: c.deep, valign: 'middle', style: { groupId: `${id}_group` } }),
    icon(`${id}_icon`, iconKey, { cx: x + 16, cy: y + 17, size: 28, color: c.teal, groupId: `${id}_group` }),
  ]
  const ops = [
    page('wh_page'),
    note('wh_band', { x: 0, y: 0, w: 720, h: 160, style: { backgroundColor: c.deep, borderWidth: 0, locked: true } }),
    words('wh_kicker', { x: 40, y: 28, w: 400, h: 28, text: 'participant handout', size: 15, color: c.mint, font: 'Inter' }),
    words('wh_title', { x: 40, y: 56, w: 420, h: 84, text: 'Idea workshop:\nthe first week', size: 32, font: 'Fraunces', color: c.white }),
    note('wh_facts', { x: 480, y: 28, w: 200, h: 104, shape: 'roundedrectangle', style: { backgroundColor: c.teal, borderWidth: 0, groupId: 'wh_facts' } }),
    words('wh_facts_text', { x: 496, y: 38, w: 172, h: 84, text: 'tuesday, april 7\n9:00 to 12:00\nstudio 2, second floor\nfacilitator: your name', size: 13, font: 'Inter', color: c.white, valign: 'middle', style: { groupId: 'wh_facts' } }),
  ]
  // Left: today's plan, a time line of pills joined top to bottom.
  ops.push(...heading('wh_plan', 'clock', 40, 192, 'today’s plan'))
  const agenda = [
    ['9:00', 'welcome and goals'],
    ['9:20', 'map the problem together'],
    ['10:00', 'crazy eights (below)'],
    ['10:30', 'share ideas and dot vote'],
    ['11:00', 'build a rough prototype'],
    ['11:45', 'next steps and owners'],
  ]
  agenda.forEach(([time, what], k) => {
    const y = 240 + k * 60
    ops.push(note(`wh_t${k + 1}`, {
      x: 40, y, w: 76, h: 38, shape: 'roundedrectangle', text: time,
      style: { backgroundColor: k === 2 ? c.teal : c.mint, borderWidth: 0, foregroundColor: k === 2 ? c.white : c.deep, fontFamily: 'Inter', fontSize: 15, textXAlign: 'middle', textYAlign: 'middle' },
    }))
    ops.push(words(`wh_a${k + 1}`, { x: 128, y, w: 212, h: 38, text: what, size: 15, font: 'Inter', color: c.ink, valign: 'middle' }))
  })
  // Right: the question, your own words, the ground rules.
  ops.push(...heading('wh_question', 'search', 380, 192, 'the question'))
  ops.push(note('wh_hmw', { x: 380, y: 236, w: 300, h: 118, shape: 'stickynote', style: { backgroundColor: c.sun, borderWidth: 0, groupId: 'wh_hmw' } }))
  ops.push(words('wh_hmw_text', { x: 396, y: 248, w: 268, h: 94, text: 'how might we help new team\nmembers feel at home in\ntheir first week?', size: 18, font: 'Fraunces', color: c.ink, valign: 'middle', style: { groupId: 'wh_hmw' } }))
  ops.push(note('wh_mine', { x: 380, y: 368, w: 300, h: 100, style: { backgroundColor: c.white, borderColor: c.line, borderWidth: 2, borderStyle: 'dashed', groupId: 'wh_mine' } }))
  ops.push(words('wh_mine_text', { x: 392, y: 376, w: 200, h: 24, text: 'say it your way:', size: 13, font: 'Inter', color: c.soft, style: { groupId: 'wh_mine' } }))
  ops.push(note('wh_rules', { x: 380, y: 484, w: 300, h: 106, shape: 'roundedrectangle', style: { backgroundColor: c.mint, borderWidth: 0, groupId: 'wh_rules' } }))
  ops.push(icon('wh_rules_icon', 'users', { cx: 652, cy: 506, size: 30, color: c.teal, groupId: 'wh_rules' }))
  ops.push(words('wh_rules_title', { x: 396, y: 494, w: 220, h: 24, text: 'ground rules', size: 15, font: 'Fraunces', color: c.deep, style: { groupId: 'wh_rules' } }))
  ops.push(words('wh_rules_text', { x: 396, y: 520, w: 268, h: 62, text: 'one conversation at a time\nideas first, critique later\nbuild on each other · phones down', size: 13, font: 'Inter', color: c.deep, style: { groupId: 'wh_rules' } }))
  // Bottom: the crazy eights sheet, eight panels to sketch in.
  ops.push(...heading('wh_eights', 'brush', 40, 614, 'exercise: crazy eights'))
  ops.push(words('wh_eights_how', { x: 40, y: 654, w: 640, h: 40, text: 'one idea per panel, one minute each, eight minutes in all.\nquick sketches beat neat ones: no erasing.', size: 13, font: 'Inter', color: c.soft }))
  for (let k = 0; k < 8; k += 1) {
    const col = k % 4
    const row = Math.floor(k / 4)
    ops.push(note(`wh_p${k + 1}`, {
      x: 40 + col * 164, y: 702 + row * 110, w: 148, h: 98, text: ` ${k + 1}`,
      style: { backgroundColor: c.white, borderColor: c.line, borderWidth: 2, borderStyle: 'dashed', foregroundColor: c.line, fontFamily: 'Inter', fontSize: 14, textXAlign: 'left', textYAlign: 'top' },
    }))
  }
  // The time line's joins, drawn after every note.
  const joins = agenda.slice(1).map((_, k) => ({
    kind: 'connect_nodes', from: { ids: [`wh_t${k + 1}`] }, to: { ids: [`wh_t${k + 2}`] },
    style: { lineColor: c.teal, lineWidth: 3, lineType: 'straight', showChildArrow: false, showParentArrow: false },
  }))
  return plansOf('Made a printable workshop handout', [...ops, ...joins])
}

export const MAKE_PRINT_SLATES = Object.freeze([
  {
    slug: 'event-poster-one-page',
    title: 'Event poster: one page',
    summary: 'A bold one-page poster for a meetup, open day or class: when, where, who, what’s on and a spot for your sign-up code.',
    description: 'A printable poster laid out on one Letter page at full size. Change the words on each card, swap the colors, and put your own sign-up code in the dashed box (the one there is a stand-in). Export › PDF with Pages: One page prints it on one sheet, Letter or A4. Ask the agent to "make this poster about our spring open day" and it rewrites the words in place.',
    category: 'make',
    synonyms: ['poster', 'flyer', 'event', 'meetup', 'open day', 'print', 'one page', 'notice', 'announcement', 'invite', 'club', 'community'],
    plans: eventPosterPlans,
  },
  {
    slug: 'workshop-handout-printable',
    title: 'Workshop handout',
    summary: 'A printable handout for a half-day workshop: the plan, the question, ground rules and a crazy eights sheet to sketch on.',
    description: 'One Letter page to hand out at the door. The left column is the day’s plan as a time line; the right holds the question you are working on, room to say it your own way, and the ground rules. The bottom is a crazy eights sheet: eight dashed panels to sketch in by hand. Change the times and the question, then Export › PDF (Pages: One page) and print one per person. Ask the agent to "fit this to a two-hour retro" to rewrite the plan.',
    category: 'make',
    synonyms: ['handout', 'worksheet', 'workshop', 'agenda', 'crazy eights', 'sketch', 'print', 'facilitator', 'design sprint', 'class', 'training', 'one page'],
    plans: workshopHandoutPlans,
  },
])

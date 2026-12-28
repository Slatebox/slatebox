// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. This file's code is MIT License (LICENSE at the
// repository root). The deck it draws (its words and its slate) is Adapted Material of the OWASP® Top 10 for LLM
// Applications 2025 and is licensed CC BY-SA 4.0 (see P9_ATTRIBUTION): a copy, a fork and every adaptation of it stay
// CC BY-SA 4.0.
//
// P9. Top 10 risks for LLM apps (2025), at a glance (catalog wave 3, 2026-12-06). A hazard shelf: ten warning labels on
// a charcoal wall, each with a black-and-yellow band. The camera opens on the wall, pans to an anatomy of an LLM app
// (person, app, model, tools, downstream systems, the data behind it) where each label's code lands on the part it
// hits, then reads the ten labels one at a time (what goes wrong comes in once the camera lands), pulls back to regroup
// them into what goes in, what the model knows and what comes out (our grouping), and ends on the CC BY-SA notice.
//
// Source: OWASP Top 10 for LLM Applications 2025, https://genai.owasp.org/llm-top-10/ (read 2026-12-06). The site
// footer: "Unless otherwise specified, all content on the site is Creative Commons Attribution-ShareAlike v4.0". We use
// the ten names as published and our own condensed words for what goes wrong and what to do first; the only quotes are
// the three root causes of LLM06, as the page names them. Trademark: the word mark only as an adjective with ®, never in
// the title, never a logo, never "official". No figure from the source: the labels, icons, anatomy and grouping are ours.
import { icon, line, note } from './kit.mjs'
import { board, told } from './told.mjs'

const WALL = '#17181c'
const SHELF = '#22242a'
const LABEL = '#f6f1e3'
const INK = '#141414'
const MUTED = '#5b574d'
const HAZARD = '#ffd21f'
const SOFT = '#b8b4a8'
const RED = '#e0523a'
const DISPLAY = 'Anton'
const BODY = 'Inter'
const MONO = 'IBM Plex Mono'

/** Our grouping (not part of the list): where each risk mostly enters. */
export const ZONES = Object.freeze({
  in: { name: 'What goes in', color: '#e0523a' },
  knows: { name: 'What the model knows', color: '#7c6cf2' },
  out: { name: 'What comes out', color: '#1fa38a' },
})

export const P9_LICENSE = 'CC-BY-SA-4.0'
export const P9_LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/'

export const P9_SOURCES = Object.freeze([
  { title: 'OWASP® Top 10 for LLM Applications 2025', author: 'OWASP GenAI Security Project; © The OWASP® Foundation, Inc.', date: '2024-11', url: 'https://genai.owasp.org/llm-top-10/', license: 'CC BY-SA 4.0 (the site footer: “all content on the site is Creative Commons Attribution-ShareAlike v4.0”)', licenseUrl: P9_LICENSE_URL },
])

export const P9_ATTRIBUTION = 'Adapted from the OWASP® Top 10 for LLM Applications 2025 by the OWASP GenAI Security Project, © The OWASP® Foundation, Inc. (https://genai.owasp.org/llm-top-10/), licensed CC BY-SA 4.0. Changes: condensed, reorganized and re-illustrated by Slatebox. This adaptation is licensed CC BY-SA 4.0. The OWASP® Word Mark is a registered service mark of OWASP Foundation, Inc.; this presentation is not affiliated with or endorsed by OWASP.'

/** The ten, in the 2025 order, as published; what / fix are our words; hits: the anatomy part it lands on. */
export const LLM_RISKS = Object.freeze([
  { code: 'LLM01', name: 'Prompt Injection', zone: 'in', icon: 'pointer', hits: 'app',
    what: 'Text the model reads (a message, a web page, a file) changes what it does: it drops its instructions or leaks data.',
    fix: 'Treat all outside text as untrusted. Limit what the model can reach. Ask a person before risky actions.' },
  { code: 'LLM02', name: 'Sensitive Information Disclosure', zone: 'out', icon: 'padlock', hits: 'model',
    what: 'Answers reveal private data, secrets or confidential details the person should never see.',
    fix: 'Keep secrets out of prompts and training data. Filter outputs. Show the model only what the user may see.' },
  { code: 'LLM03', name: 'Supply Chain', zone: 'knows', icon: 'package', hits: 'train',
    what: 'A model, dataset, adapter or library you pulled in is tampered with, outdated or not what it claims to be.',
    fix: 'Pull from trusted sources, check integrity, and keep an inventory of every model and component.' },
  { code: 'LLM04', name: 'Data and Model Poisoning', zone: 'knows', icon: 'bucket', hits: 'train',
    what: 'Training, fine-tuning or embedding data is manipulated to plant bias, backdoors or wrong answers.',
    fix: 'Track where data comes from, check it before use, and test the model for odd behavior before shipping.' },
  { code: 'LLM05', name: 'Improper Output Handling', zone: 'out', icon: 'code', hits: 'down',
    what: 'Model output goes to a browser, database or shell without checks, so it can run as code.',
    fix: 'Treat output like user input: validate, encode and parameterize it before it goes anywhere.' },
  { code: 'LLM06', name: 'Excessive Agency', zone: 'out', icon: 'bolt', hits: 'tools',
    what: 'An agent can do more than its job needs, so a bad prompt or a wrong guess does real damage.',
    fix: 'Give the fewest tools and permissions. Act as the user. Ask for approval before high-impact actions.',
    fact: 'Root causes: “excessive functionality”, “excessive permissions”, “excessive autonomy”.' },
  { code: 'LLM07', name: 'System Prompt Leakage', zone: 'in', icon: 'search', hits: 'app',
    what: 'The hidden instructions are coaxed out, exposing rules, secrets or how to get around them.',
    fix: 'Never put secrets or access rules in a prompt. Enforce every control outside the model.' },
  { code: 'LLM08', name: 'Vector and Embedding Weaknesses', zone: 'knows', icon: 'database', hits: 'rag',
    what: 'The retrieval store behind the app leaks across users, or is fed content that steers the answers.',
    fix: 'Permission-aware retrieval, separate tenants, and checks on what goes into the store.' },
  { code: 'LLM09', name: 'Misinformation', zone: 'out', icon: 'broadcast', hits: 'person',
    what: 'The model states false things with confidence, and people or systems act on them.',
    fix: 'Ground answers in sources, show citations, and keep a person reviewing what matters.' },
  { code: 'LLM10', name: 'Unbounded Consumption', zone: 'in', icon: 'speed', hits: 'model',
    what: 'Uncontrolled requests run up cost, slow the service for everyone, or let someone copy the model.',
    fix: 'Rate limits, quotas, input size caps and alerts on spend.' },
])

const label = (id, text, box, style = {}) => note(id, text, box, { backgroundColor: WALL, opacity: 0, foregroundColor: LABEL, fontFamily: BODY, fontSize: 44, textXAlign: 'left', textYAlign: 'top', ...style })
const onLabel = (id, text, box, style = {}) => label(id, text, box, { backgroundColor: LABEL, foregroundColor: INK, ...style })
const onShelf = (id, text, box, style = {}) => label(id, text, box, { backgroundColor: SHELF, ...style })
const kicker = (id, text, box, fill = WALL) => label(id, text, box, { backgroundColor: fill, fontFamily: MONO, fontSize: 42, foregroundColor: HAZARD, textTransform: 'uppercase', letterSpacing: 0.14 })

const CARD = { width: 960, height: 1340 }
const GRID = { x: 0, y: 0, gapX: 100, gapY: 120 }
const cardAt = (k) => ({ x: GRID.x + (k % 5) * (CARD.width + GRID.gapX), y: GRID.y + Math.floor(k / 5) * (CARD.height + GRID.gapY) })
const low = (code) => code.toLowerCase()
export const cardIds = (r) => ['', '-band', '-code', '-icon', '-name', '-what-k', '-what', '-fix-k', '-fix', ...(r.fact ? ['-fact'] : []), '-cite', '-zone'].map((s) => `${low(r.code)}${s}`)
const faceIds = (r) => cardIds(r).filter((id) => /-(what-k|what|fix-k|fix|fact)$/.test(id))

function riskCard(r, k) {
  const { x, y } = cardAt(k)
  const id = low(r.code)
  const zone = ZONES[r.zone]
  return [
    note(id, '', { x, y, ...CARD }, { backgroundColor: LABEL, borderColor: INK, borderWidth: 8, elevation: 'e3' }, 'roundedrectangle'),
    note(`${id}-band`, '', { x: x + 8, y: y + 8, width: CARD.width - 16, height: 210 }, { backgroundColor: HAZARD }, 'rectangle'),
    label(`${id}-code`, r.code, { x: x + 50, y: y + 30, width: 600, height: 170 }, { backgroundColor: HAZARD, foregroundColor: INK, fontFamily: DISPLAY, fontSize: 150, letterSpacing: 0.02 }),
    icon(`${id}-icon`, r.icon, { x: x + 760, y: y + 50 }, { size: 130, color: INK }),
    onLabel(`${id}-name`, r.name, { x: x + 50, y: y + 232, width: 860, height: 168 }, { fontFamily: DISPLAY, fontSize: 58, textTransform: 'uppercase', letterSpacing: 0.01 }),
    onLabel(`${id}-what-k`, 'What goes wrong', { x: x + 50, y: y + 410, width: 600, height: 44 }, { fontFamily: MONO, fontSize: 36, foregroundColor: MUTED, textTransform: 'uppercase', letterSpacing: 0.1 }),
    onLabel(`${id}-what`, r.what, { x: x + 50, y: y + 460, width: 860, height: 260 }, { fontSize: 42 }),
    onLabel(`${id}-fix-k`, 'Do this first', { x: x + 50, y: y + 740, width: 600, height: 44 }, { fontFamily: MONO, fontSize: 36, foregroundColor: MUTED, textTransform: 'uppercase', letterSpacing: 0.1 }),
    onLabel(`${id}-fix`, r.fix, { x: x + 50, y: y + 790, width: 860, height: 260 }, { fontSize: 42, fontWeight: 700 }),
    ...(r.fact ? [onLabel(`${id}-fact`, r.fact, { x: x + 50, y: y + 1060, width: 860, height: 140 }, { fontSize: 38, fontStyle: 'italic', foregroundColor: MUTED })] : []),
    onLabel(`${id}-cite`, `Top 10 for LLM Applications 2025, ${r.code}`, { x: x + 50, y: y + 1206, width: 860, height: 48 }, { fontFamily: MONO, fontSize: 32, foregroundColor: MUTED }),
    onLabel(`${id}-zone`, zone.name, { x: x + 50, y: y + 1264, width: 860, height: 48 }, { fontFamily: MONO, fontSize: 32, foregroundColor: zone.color === ZONES.knows.color ? '#5a4bd0' : zone.color === ZONES.out.color ? '#127a66' : '#b8361f', textXAlign: 'right' }),
  ]
}

// The anatomy of an LLM app, to the left of the wall.
const AN = { x: -5200, y: 0 }
const PARTS = Object.freeze([
  { key: 'person', name: 'Person', icon: 'users', x: 0, y: 300 },
  { key: 'app', name: 'App and its prompt', icon: 'browser', x: 1000, y: 300 },
  { key: 'model', name: 'Model', icon: 'hierarchy', x: 2000, y: 300 },
  { key: 'tools', name: 'Tools and agents', icon: 'gear', x: 3000, y: 300 },
  { key: 'down', name: 'Downstream systems', icon: 'server', x: 3000, y: 1200 },
  { key: 'rag', name: 'Retrieval store', icon: 'database', x: 1000, y: 1200 },
  { key: 'train', name: 'Training data and models', icon: 'package', x: 2000, y: 1200 },
])
const PART = { width: 880, height: 640 }
const partIds = (p) => [`an-${p.key}`, `an-${p.key}-icon`, `an-${p.key}-name`, `an-${p.key}-chips`]

function ops() {
  const out = []
  out.push(
    kicker('t-kicker', 'The OWASP® Top 10 for LLM Applications 2025, at a glance', { x: 0, y: -900, width: 4400, height: 60 }),
    label('t-title', 'Ten hazards. Read the labels.', { x: 0, y: -840, width: 5000, height: 290 }, { fontFamily: DISPLAY, fontSize: 230, letterSpacing: 0.01, textTransform: 'uppercase' }),
    label('t-sub', 'The 2025 list of the biggest security risks in apps built on large language models, one warning label at a time.', { x: 0, y: -520, width: 5000, height: 140 }, { fontSize: 56, foregroundColor: SOFT }),
  )
  LLM_RISKS.forEach((r, k) => out.push(...riskCard(r, k)))
  // The anatomy.
  out.push(
    kicker('an-kicker', 'Where each one hits', { x: AN.x, y: AN.y + 60, width: 2400, height: 60 }),
    label('an-head', 'Anatomy of an LLM app', { x: AN.x, y: AN.y + 130, width: 3900, height: 140 }, { fontFamily: DISPLAY, fontSize: 120, textTransform: 'uppercase' }),
  )
  for (const p of PARTS) {
    const x = AN.x + p.x
    const y = AN.y + p.y
    const codes = LLM_RISKS.filter((r) => r.hits === p.key).map((r) => r.code).join('  ')
    out.push(
      note(`an-${p.key}`, '', { x, y, ...PART }, { backgroundColor: SHELF, borderColor: SOFT, borderWidth: 4 }, 'roundedrectangle'),
      icon(`an-${p.key}-icon`, p.icon, { x: x + 50, y: y + 50 }, { size: 120, color: LABEL }),
      onShelf(`an-${p.key}-name`, p.name, { x: x + 50, y: y + 200, width: 780, height: 150 }, { fontFamily: BODY, fontWeight: 800, fontSize: 56 }),
      note(`an-${p.key}-chip`, '', { x: x + 50, y: y + 420, width: 780, height: 150 }, { backgroundColor: codes ? HAZARD : SHELF, borderWidth: 0 }, 'roundedrectangle'),
      label(`an-${p.key}-chips`, codes || 'no label lands here', { x: x + 80, y: y + 440, width: 720, height: 110 }, { backgroundColor: codes ? HAZARD : SHELF, foregroundColor: codes ? INK : SOFT, fontFamily: MONO, fontWeight: 700, fontSize: 48, textYAlign: 'middle' }),
    )
  }
  out.push(label('an-says', 'Our map, not part of the list: most risks touch more than one part. The yellow chip names the labels that land there.', { x: AN.x, y: AN.y + 1940, width: 3900, height: 150 }, { fontSize: 46, foregroundColor: SOFT }))
  // The regroup (our grouping), below the wall.
  const RG = { x: 0, y: 3100 }
  out.push(
    kicker('rg-kicker', 'Pull back: in, known, out', { x: RG.x, y: RG.y - 100, width: 3400, height: 60 }),
    label('rg-head', 'Guard the input. Know your data. Check the output.', { x: RG.x, y: RG.y, width: 3800, height: 130 }, { fontFamily: DISPLAY, fontSize: 96, textTransform: 'uppercase' }),
  )
  Object.entries(ZONES).forEach(([key, zone], col) => {
    const x = RG.x + col * 1300
    const list = LLM_RISKS.filter((r) => r.zone === key)
    out.push(
      note(`rg-${key}`, '', { x, y: RG.y + 240, width: 1220, height: 140 }, { backgroundColor: zone.color }, 'roundedrectangle'),
      label(`rg-${key}-name`, zone.name, { x: x + 50, y: RG.y + 260, width: 1120, height: 100 }, { fontFamily: DISPLAY, fontSize: 64, foregroundColor: '#ffffff', backgroundColor: zone.color, textYAlign: 'middle', textTransform: 'uppercase' }),
    )
    list.forEach((r, k) => {
      const y = RG.y + 420 + k * 200
      out.push(
        note(`rg-${key}-${low(r.code)}`, '', { x, y, width: 1220, height: 170 }, { backgroundColor: LABEL, borderColor: zone.color, borderWidth: 8 }, 'roundedrectangle'),
        onLabel(`rg-${key}-${low(r.code)}-text`, `${r.code}  ${r.name}`, { x: x + 36, y: y + 30, width: 1150, height: 110 }, { fontWeight: 700, fontSize: 44, textYAlign: 'middle' }),
      )
    })
  })
  out.push(label('rg-says', 'Our grouping, not part of the list. Use it to decide who owns the first defense.', { x: RG.x, y: RG.y + 1260, width: 3800, height: 130 }, { fontSize: 50, foregroundColor: SOFT }))
  // The CC BY-SA notice.
  const CITE = { x: 5700, y: 0, width: 1400, height: 1500 }
  out.push(
    note('cite-card', '', CITE, { backgroundColor: LABEL, borderColor: HAZARD, borderWidth: 12 }, 'roundedrectangle'),
    onLabel('cite-kicker', 'Source and license', { x: CITE.x + 60, y: CITE.y + 50, width: 1200, height: 50 }, { fontFamily: MONO, fontSize: 38, foregroundColor: '#7a5d00', textTransform: 'uppercase', letterSpacing: 0.12 }),
    onLabel('cite-text', P9_ATTRIBUTION, { x: CITE.x + 60, y: CITE.y + 120, width: 1280, height: 640 }, { fontSize: 40 }),
    onLabel('cite-license', `CC BY-SA 4.0: ${P9_LICENSE_URL.replace('https://', '')}. Copy, share and adapt this slate; adaptations stay CC BY-SA 4.0.`, { x: CITE.x + 60, y: CITE.y + 780, width: 1280, height: 150 }, { fontSize: 40, fontWeight: 700 }),
    onLabel('cite-standard', 'Not affiliated with or endorsed by the OWASP Foundation. Labels, icons, the anatomy and the in, known, out grouping are drawn by Slatebox; no logo or figure from the source is used. Some icons from Noun Project (public domain), credited as each step shows them.', { x: CITE.x + 60, y: CITE.y + 950, width: 1280, height: 400 }, { fontSize: 38, foregroundColor: MUTED }),
  )
  // The anatomy's flow.
  out.push(
    line('an-person', 'an-app', { lineColor: SOFT, lineWidth: 6 }), line('an-app', 'an-model', { lineColor: SOFT, lineWidth: 6 }), line('an-model', 'an-tools', { lineColor: SOFT, lineWidth: 6 }),
    line('an-tools', 'an-down', { lineColor: SOFT, lineWidth: 6 }), line('an-rag', 'an-app', { lineColor: SOFT, lineWidth: 6 }), line('an-train', 'an-model', { lineColor: SOFT, lineWidth: 6 }),
  )
  return out
}

const deal = (r, { move = 'pan', reason = 'follow', roll = 0, deep = false } = {}) => ({
  id: `label-${low(r.code)}`, move, reason, focus: [low(r.code)], lit: cardIds(r), own: faceIds(r), roll, ...(deep && { deep: true }), fill: 0.9,
  kicker: `${r.code} · ${r.name}`, narrative: `${r.code}, ${r.name}. ${r.what}`, phoneFocus: [low(r.code)],
})
const ANATOMY = ['an-kicker', 'an-head', 'an-says', ...PARTS.flatMap((p) => [...partIds(p), `an-${p.key}-chip`])]
const REGROUP = ['rg-kicker', 'rg-head', 'rg-says', ...Object.keys(ZONES).flatMap((key) => [`rg-${key}`, `rg-${key}-name`, ...LLM_RISKS.filter((r) => r.zone === key).flatMap((r) => [`rg-${key}-${low(r.code)}`, `rg-${key}-${low(r.code)}-text`])])]

// As a presentation (told.mjs): the app is one pipe with three rooms: what goes in, what the model knows, what comes out. The camera walks
// the pipe room by room, so the ten come in the order they are met, each as a warning sign with its number.
const DO = {
  LLM01: 'Treat outside text as untrusted.', LLM02: 'Keep secrets out of prompts and training.', LLM03: 'Check what you pull in.', LLM04: 'Know where your data comes from.', LLM05: 'Treat output like user input.',
  LLM06: 'Fewest tools. Ask before big actions.', LLM07: 'Never put secrets in a prompt.', LLM08: 'Search only what this person may see.', LLM09: 'Show sources. Keep a person reviewing.', LLM10: 'Set limits, quotas and spend alerts.',
}
function telling() {
  const b = board({ paper: WALL, ink: LABEL, muted: SOFT, display: DISPLAY, displayWeight: 400, body: BODY, mono: MONO }).at(0, 7600), rooms = Object.keys(ZONES), bright = { in: '#ff7a63', knows: '#a99cff', out: '#3fcfb2' }
  const pipe = (at, size = 1) => b.over(rooms.flatMap((key, i) => [{ ...b.shape('rectangle', 320 * size, 230 * size, { fill: key === at || !at ? ZONES[key].color : SHELF, style: { borderColor: ZONES[key].color, borderWidth: 6 } }), x: i * 340 * size }]), { w: 1000 * size, h: 230 * size })
  const stripes = (w) => b.over([b.shape('rectangle', w, 70, { fill: HAZARD }), ...Array.from({ length: Math.floor(w / 110) }, (_, i) => ({ ...b.shape({ name: 'stripe', d: 'M40 0L90 0L50 70L0 70Z' }, 90, 70, { fill: INK }), x: 10 + i * 110 }))], { w, h: 70 })
  b.place('cover', { l: [stripes(1000), b.t('Ten hazards in every AI app', 200), stripes(1000)], r: [b.t('10', 480, { w: 640, color: HAZARD, gap: 0 }), b.small('OWASP® LLM list, 2025', { w: 640 })], gap: 160, steps: [{ id: 'wall', move: 'zoom', reason: 'context', kicker: 'The wall', say: 'Ten hazards for apps built on large language models: the 2025 list, as warning labels.' }] })
  b.place('rooms', { l: rooms.map((key) => b.row([b.shape('rectangle', 180, 180, { fill: ZONES[key].color }), b.t(ZONES[key].name, 110, { w: 780 })], { gap: 60, after: 60 })), r: [b.t('Three places to stand guard', 160), b.small('Our grouping')], side: 'r', steps: [{ id: 'anatomy', move: 'pull', reason: 'context', kicker: 'In, known, out', say: 'Guard what goes in, know what the model learned from, and check everything that comes out.' }] })
  const order = []
  rooms.forEach((key, i) => {
    const held = LLM_RISKS.filter((r) => r.zone === key)
    b.place(`room-${key}`, { l: [pipe(key), b.t(ZONES[key].name, 230, { color: bright[key] })], r: [b.t(String(held.length), 480, { w: 420, gap: 0 }), b.t('hazards', 80, { w: 420 })], gap: 160, steps: [{ id: `room-${key}`, move: 'pull', reason: 'connect', kicker: ZONES[key].name, say: held.map((r) => r.name).join(', ') + '.' }] })
    order.push(`room-${key}`)
    held.forEach((r, k) => {
      const plate = b.over([b.shape('rectangle', 1000, 760, { fill: HAZARD }), { ...b.t(r.code, 120, { w: 600, color: INK, on: HAZARD }), x: 60, y: 50 }, { ...b.icon(r.icon, 170, INK), x: 770, y: 60 }, { ...b.t(r.name, r.name.split(' ').length > 2 ? 116 : 150, { w: 880, color: INK, on: HAZARD }), x: 60, y: 300 }], { w: 1000, h: 760 })
      b.place(`sign-${r.code}`, { side: (i + k) % 2 ? 'r' : 'l', l: [plate], r: [b.t(DO[r.code], 116, { face: BODY, weight: 700, gap: 90 }), pipe(key, 0.6)], steps: [{ id: low(r.code), move: k % 2 ? 'pan' : 'push', reason: 'detail', roll: k === 1 ? -3 : 0, kicker: r.name, say: r.what }] })
      order.push(low(r.code))
    })
  })
  b.close('license', 'What may your model do without asking?', 'From the OWASP® Top 10 for LLMs 2025. CC BY-SA 4.0, like this presentation. Not endorsed by OWASP.', { id: 'citation', move: 'pan', face: BODY, weight: 700 })
  return [b, ['wall', 'anatomy', ...order, 'citation']]
}

export const P9_LLM_TOP10 = Object.freeze({
  build: told(() => P9_LLM_TOP10, telling),
  slug: 'llm-app-security-risks-2025',
  title: 'Top 10 security risks for LLM apps (2025), at a glance',
  license: P9_LICENSE,
  summary: 'The OWASP® Top 10 for LLM Applications 2025 as ten warning labels, mapped onto an LLM app, each with a first defense. CC BY-SA 4.0.',
  description: 'A 10-minute hazard wall for teams building on large language models: where each risk lands in an LLM app, then LLM01 to LLM10 one warning label at a time, each with what goes wrong and the first thing to do. Adapted from the OWASP® Top 10 for LLM Applications 2025 (OWASP GenAI Security Project); not affiliated with or endorsed by OWASP. This presentation is licensed CC BY-SA 4.0: copy and adapt it, and your adaptation stays CC BY-SA 4.0.',
  topic: 'security',
  tags: Object.freeze(['security', 'llm', 'agents', 'prompt injection', 'application security']),
  minutes: 10,
  background: { color: WALL, glows: [{ x: 2600, y: 1300, radius: 2600, color: HAZARD, opacity: 0.07 }, { x: -3200, y: 1100, radius: 2200, color: '#3a3f4a', opacity: 0.5 }, { x: 6400, y: 700, radius: 1200, color: HAZARD, opacity: 0.05 }, { x: 2600, y: 3800, radius: 2200, color: RED, opacity: 0.06 }], grain: { opacity: 0.08 } },
  motionStyle: 'editorial',
  ops,
  steps: Object.freeze([
    { id: 'wall', move: 'overview', reason: 'context', focus: ['t-kicker', 't-title', 't-sub', ...LLM_RISKS.map((r) => low(r.code))], lit: 'all', fill: 0.92, kicker: 'The wall', narrative: 'Ten hazards for apps built on large language models: the 2025 list, as warning labels.', phoneFocus: ['t-title', 't-sub'] },
    { id: 'anatomy', move: 'pan', reason: 'context', roll: -2, focus: ['an-head', ...PARTS.map((p) => `an-${p.key}`), 'an-says'], lit: ANATOMY, own: PARTS.flatMap((p) => [`an-${p.key}-chip`, `an-${p.key}-chips`]), fill: 0.9, kicker: 'Where each one hits', narrative: 'An LLM app has more parts than the model: the app and its prompt, tools, the data behind it, and whatever acts on the output.', phoneFocus: ['an-app', 'an-model'] },
    deal(LLM_RISKS[0], { move: 'push', reason: 'detail', deep: true }),
    deal(LLM_RISKS[1]),
    deal(LLM_RISKS[2], { move: 'zoom', reason: 'connect', roll: 2 }),
    deal(LLM_RISKS[3]),
    deal(LLM_RISKS[4], { roll: -2 }),
    deal(LLM_RISKS[5], { move: 'push', reason: 'detail' }),
    deal(LLM_RISKS[6]),
    deal(LLM_RISKS[7], { move: 'zoom', reason: 'compare' }),
    deal(LLM_RISKS[8], { roll: 2 }),
    deal(LLM_RISKS[9]),
    { id: 'regroup', move: 'pull', reason: 'connect', focus: ['rg-head', 'rg-in', 'rg-out', ...LLM_RISKS.filter((r) => r.zone === 'out').map((r) => `rg-out-${low(r.code)}`), 'rg-says'], lit: REGROUP, fill: 0.92, kicker: 'In, known, out', narrative: 'Pull back: guard what goes in, know what the model learned from, and check everything that comes out. Our grouping, not part of the list.', phoneFocus: ['rg-in', 'rg-in-llm01', 'rg-in-llm07'] },
    { id: 'citation', move: 'pan', reason: 'arrive', focus: ['cite-card'], lit: ['cite-card', 'cite-kicker', 'cite-text', 'cite-license', 'cite-standard'], fill: 0.9, kicker: 'CC BY-SA 4.0', narrative: 'Adapted from the OWASP® Top 10 for LLM Applications 2025, licensed CC BY-SA 4.0; this presentation is too. Not affiliated with or endorsed by OWASP.', phoneFocus: ['cite-text'] },
  ]),
  attribution: Object.freeze({
    text: P9_ATTRIBUTION,
    license: 'CC BY-SA 4.0',
    licenseUrl: P9_LICENSE_URL,
    sources: P9_SOURCES,
    licenseRead: '2026-12-06',
    readBy: 'Slatebox (catalog wave 3 build: the 2025 list page, the LLM06 page and the site footer, read 2026-12-06)',
    mismatches: Object.freeze([]),
    excluded: Object.freeze(['the OWASP logo and any figure or chart from the project (the labels, icons, anatomy and grouping are ours)', 'the OWASP name in the title', 'the per-risk attack scenarios and reference links', 'the project’s own diagrams']),
  }),
})

// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// P11. Zero trust, explained (catalog wave 3, 2026-12-06). Night architecture in deep green and mint: the old castle
// and moat (inside the wall means trusted), a checkpoint where every request meets a guard (the policy engine,
// administrator and enforcement point of NIST SP 800-207), the seven tenets as a wall of gates, CISA's maturity model
// drawn as a temple (five pillars standing on three cross-cutting beams) and its four stages as a staircase. The
// camera starts on the castle, crosses the moat into the checkpoint, reads the tenets, climbs the temple and the stairs
// and ends on a first step to take and the citation.
//
// Sources (read 2026-12-06): NIST SP 800-207, Zero Trust Architecture (August 2020),
// https://csrc.nist.gov/pubs/sp/800/207/final (a NIST publication, not subject to copyright in the US), and CISA's Zero
// Trust Maturity Model, Version 2.0 (April 2023), https://www.cisa.gov/zero-trust-maturity-model (a US Government work,
// public domain). The tenets, components, pillars and stages are condensed in our words; one short quote from the
// SP 800-207 abstract. No CISA or NIST figure, seal or logo: the castle, checkpoint, temple and stairs are ours.
import { icon, line, note } from './kit.mjs'
import { town } from './p11-scene.mjs'
import { inDepth } from './scene.mjs'
import { board } from './told.mjs'

const NIGHT = '#0d1f1a'
const PANEL = '#14302a'
const MINT = '#5be3b0'
const BONE = '#f1efe6'
const MUTED = '#a8bdb4'
const RED = '#ff6b5b'
const STONE = '#c9c3b2'
const DISPLAY = 'Manrope'
const BODY = 'Inter'
const MONO = 'IBM Plex Mono'
const NIST_URL = 'https://csrc.nist.gov/pubs/sp/800/207/final'
const CISA_URL = 'https://www.cisa.gov/zero-trust-maturity-model'

export const P11_SOURCES = Object.freeze([
  { title: 'NIST SP 800-207: Zero Trust Architecture', author: 'Scott Rose, Oliver Borchert, Stu Mitchell, Sean Connelly (NIST)', date: '2020-08', url: NIST_URL, license: 'NIST publication, not subject to copyright in the US (public domain)', licenseUrl: 'https://www.nist.gov/oism/copyrights' },
  { title: 'Zero Trust Maturity Model, Version 2.0', author: 'Cybersecurity and Infrastructure Security Agency (CISA)', date: '2023-04', url: CISA_URL, license: 'US Government work, public domain in the US', licenseUrl: 'https://www.usa.gov/government-copyright' },
])

export const P11_ATTRIBUTION = 'Adapted from NIST SP 800-207, Zero Trust Architecture (NIST, 2020); NIST content is not subject to copyright in the US. Adapted from CISA Zero Trust Maturity Model, Version 2.0 (CISA, 2023), a US Government work in the public domain. Not endorsed by NIST or CISA.'

/** The seven tenets of SP 800-207 section 2.1, condensed in our words. */
export const TENETS = Object.freeze([
  { short: 'Everything is a resource', says: 'Every data source and computing service counts, from servers to the cloud apps and devices people bring.' },
  { short: 'Secure every connection', says: 'Being on the office network earns nothing. Every connection is protected, wherever it comes from.' },
  { short: 'Access per session', says: 'Trust is granted for one resource, one session, with the least access the task needs.' },
  { short: 'Dynamic policy decides', says: 'Who is asking, from which device, for what, and how they usually behave: all weigh in.' },
  { short: 'Watch every asset', says: 'The organization keeps checking the health and security of every device it owns or lets in.' },
  { short: 'Check before every access', says: 'Sign-in and permission checks are strict, continuous and happen before access, every time.' },
  { short: 'Learn from the signals', says: 'Collect what you can about assets, network and traffic, and use it to improve the policy.' },
])

/** CISA ZTMM v2.0: five pillars, three cross-cutting capabilities, four stages (names as published). */
export const PILLARS = Object.freeze(['Identity', 'Devices', 'Networks', 'Applications and Workloads', 'Data'])
export const CROSS_CUTTING = Object.freeze(['Visibility and Analytics', 'Automation and Orchestration', 'Governance'])
export const STAGES = Object.freeze([
  { name: 'Traditional', says: 'Manual setup, static rules, a perimeter.' },
  { name: 'Initial', says: 'First automation, some shared signals.' },
  { name: 'Advanced', says: 'Pillars coordinated, policy mostly automated.' },
  { name: 'Optimal', says: 'Fully automated, just-in-time, always learning.' },
])

const label = (id, text, box, style = {}) => note(id, text, box, { backgroundColor: NIGHT, opacity: 0, foregroundColor: BONE, fontFamily: BODY, fontSize: 44, textXAlign: 'left', textYAlign: 'top', ...style })
const onPanel = (id, text, box, style = {}) => label(id, text, box, { backgroundColor: PANEL, ...style })
const kicker = (id, text, box, fill = NIGHT) => label(id, text, box, { backgroundColor: fill, fontFamily: MONO, fontSize: 40, foregroundColor: MINT, textTransform: 'uppercase', letterSpacing: 0.14 })
const panel = (id, box, style = {}) => note(id, '', box, { backgroundColor: PANEL, borderColor: MINT, borderWidth: 4, ...style }, 'roundedrectangle')

const CASTLE = { x: 0, y: -600 }
const QUOTE = { x: 3500, y: -600 }
const CHECK = { x: 0, y: 1900 }
const TEN = { x: 0, y: 4300 }
const TEMPLE = { x: 5200, y: 1900 }
const STAIRS = { x: 5200, y: 4300 }
const CITE = { x: 9600, y: 1900, width: 1300 }

export const tenetIds = (k) => [`ten-${k + 1}`, `ten-${k + 1}-n`, `ten-${k + 1}-short`, `ten-${k + 1}-says`]

function ops() {
  const out = []
  out.push(
    kicker('t-kicker', 'Zero trust, explained', { x: 0, y: -1500, width: 3000, height: 56 }),
    label('t-title', 'Never trust the network. Check every request.', { x: 0, y: -1420, width: 5000, height: 420 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 170, letterSpacing: -0.02 }),
    label('t-sub', 'What zero trust means, how it works, and how teams grow into it.', { x: 0, y: -960, width: 5000, height: 90 }, { fontSize: 60, foregroundColor: MUTED }),
  )
  // The castle and moat: the old model.
  out.push(
    note('moat', '', { x: CASTLE.x, y: CASTLE.y, width: 3000, height: 2000 }, { backgroundColor: NIGHT, borderColor: '#2f6f8f', borderWidth: 70 }, 'ellipse'),
    note('wall', '', { x: CASTLE.x + 600, y: CASTLE.y + 450, width: 1800, height: 1100 }, { backgroundColor: '#1d3a33', borderColor: STONE, borderWidth: 40 }, 'roundedrectangle'),
    label('wall-k', 'Inside the wall', { x: CASTLE.x + 700, y: CASTLE.y + 520, width: 1600, height: 60 }, { backgroundColor: '#1d3a33', fontFamily: MONO, fontSize: 44, foregroundColor: STONE, textTransform: 'uppercase', letterSpacing: 0.1 }),
    icon('wall-s1', 'server', { x: CASTLE.x + 760, y: CASTLE.y + 680 }, { size: 180, color: BONE }),
    icon('wall-s2', 'database', { x: CASTLE.x + 1110, y: CASTLE.y + 680 }, { size: 180, color: BONE }),
    icon('wall-s3', 'folder', { x: CASTLE.x + 1460, y: CASTLE.y + 680 }, { size: 180, color: BONE }),
    label('wall-trusted', 'Trusted', { x: CASTLE.x + 700, y: CASTLE.y + 1000, width: 1600, height: 200 }, { backgroundColor: '#1d3a33', fontFamily: DISPLAY, fontWeight: 800, fontSize: 170, foregroundColor: BONE }),
    icon('wall-cross', 'cross', { x: CASTLE.x + 1950, y: CASTLE.y + 980 }, { size: 260, color: RED }),
    label('castle-says', 'The old model: once someone is past the wall (a VPN, the office network), they are trusted and can reach almost anything.', { x: CASTLE.x, y: CASTLE.y + 2080, width: 3000, height: 230 }, { fontSize: 56, foregroundColor: MUTED }),
  )
  // The quote.
  out.push(
    panel('q', { x: QUOTE.x, y: QUOTE.y, width: 1500, height: 1700 }, { borderColor: MINT, borderWidth: 8 }),
    label('q-text', '“Zero trust assumes there is no implicit trust granted to assets or user accounts”', { x: QUOTE.x + 80, y: QUOTE.y + 100, width: 1340, height: 1100 }, { backgroundColor: PANEL, fontFamily: DISPLAY, fontWeight: 800, fontStyle: 'italic', fontSize: 96, foregroundColor: MINT }),
    label('q-cite', 'NIST SP 800-207 (2020), abstract', { x: QUOTE.x + 80, y: QUOTE.y + 1260, width: 1340, height: 60 }, { backgroundColor: PANEL, fontFamily: MONO, fontSize: 44, foregroundColor: MUTED }),
    label('q-says', 'Not where you sit, but who you are, what you use and what you ask for.', { x: QUOTE.x + 80, y: QUOTE.y + 1360, width: 1340, height: 260 }, { backgroundColor: PANEL, fontSize: 52 }),
  )
  // The checkpoint.
  out.push(
    label('ck-kicker', 'How it works: a guard at every door', { x: CHECK.x, y: CHECK.y - 110, width: 4400, height: 64 }, { fontFamily: MONO, fontSize: 48, foregroundColor: MINT, textTransform: 'uppercase', letterSpacing: 0.12 }),
    panel('ck-control', { x: CHECK.x + 1200, y: CHECK.y, width: 2600, height: 760 }, { borderColor: MINT }),
    onPanel('ck-control-k', 'Control plane', { x: CHECK.x + 1260, y: CHECK.y + 24, width: 2400, height: 64 }, { fontFamily: MONO, fontSize: 48, foregroundColor: MINT, textTransform: 'uppercase', letterSpacing: 0.1 }),
    note('ck-pe', '', { x: CHECK.x + 1260, y: CHECK.y + 120, width: 1200, height: 580 }, { backgroundColor: NIGHT, borderColor: BONE, borderWidth: 3 }, 'roundedrectangle'),
    label('ck-pe-name', 'Policy engine', { x: CHECK.x + 1310, y: CHECK.y + 160, width: 1100, height: 80 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 64 }),
    label('ck-pe-says', 'Decides: grant, deny or revoke, from policy and live signals.', { x: CHECK.x + 1310, y: CHECK.y + 270, width: 1100, height: 380 }, { fontSize: 50, foregroundColor: MUTED }),
    note('ck-pa', '', { x: CHECK.x + 2540, y: CHECK.y + 120, width: 1200, height: 580 }, { backgroundColor: NIGHT, borderColor: BONE, borderWidth: 3 }, 'roundedrectangle'),
    label('ck-pa-name', 'Policy administrator', { x: CHECK.x + 2590, y: CHECK.y + 160, width: 1100, height: 80 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 64 }),
    label('ck-pa-says', 'Carries the decision out: opens or shuts the path for this session.', { x: CHECK.x + 2590, y: CHECK.y + 270, width: 1100, height: 380 }, { fontSize: 50, foregroundColor: MUTED }),
    panel('ck-subject', { x: CHECK.x, y: CHECK.y + 1000, width: 1000, height: 760 }, { borderColor: BONE }),
    icon('ck-subject-icon', 'users', { x: CHECK.x + 60, y: CHECK.y + 1060 }, { size: 160, color: BONE }),
    onPanel('ck-subject-name', 'A person and a device', { x: CHECK.x + 60, y: CHECK.y + 1260, width: 880, height: 180 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 64 }),
    onPanel('ck-subject-says', 'asks for one resource', { x: CHECK.x + 60, y: CHECK.y + 1460, width: 880, height: 200 }, { fontSize: 52, foregroundColor: MUTED }),
    panel('ck-pep', { x: CHECK.x + 1600, y: CHECK.y + 1000, width: 1400, height: 760 }, { borderColor: MINT, borderWidth: 10 }),
    icon('ck-pep-icon', 'padlock', { x: CHECK.x + 1660, y: CHECK.y + 1060 }, { size: 160, color: MINT }),
    onPanel('ck-pep-name', 'Policy enforcement point', { x: CHECK.x + 1660, y: CHECK.y + 1260, width: 1280, height: 180 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 64 }),
    onPanel('ck-pep-says', 'The gate: lets this request through, or not.', { x: CHECK.x + 1660, y: CHECK.y + 1460, width: 1280, height: 200 }, { fontSize: 52, foregroundColor: MUTED }),
    panel('ck-resource', { x: CHECK.x + 3600, y: CHECK.y + 1000, width: 1000, height: 760 }, { borderColor: BONE }),
    icon('ck-resource-icon', 'database', { x: CHECK.x + 3660, y: CHECK.y + 1060 }, { size: 160, color: BONE }),
    onPanel('ck-resource-name', 'The resource', { x: CHECK.x + 3660, y: CHECK.y + 1260, width: 880, height: 180 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 64 }),
    onPanel('ck-resource-says', 'an app, a file, a service', { x: CHECK.x + 3660, y: CHECK.y + 1460, width: 880, height: 200 }, { fontSize: 52, foregroundColor: MUTED }),
  )
  // The seven tenets.
  out.push(
    kicker('ten-kicker', 'The seven tenets of NIST SP 800-207, in our words', { x: TEN.x, y: TEN.y - 100, width: 4600, height: 56 }),
  )
  TENETS.forEach((t, k) => {
    const x = TEN.x + (k % 4) * 1150
    const y = TEN.y + Math.floor(k / 4) * 1100
    out.push(
      panel(`ten-${k + 1}`, { x, y, width: 1080, height: 1000 }, { borderColor: k === 2 ? MINT : '#2b5a4e', borderWidth: k === 2 ? 10 : 4 }),
      onPanel(`ten-${k + 1}-n`, String(k + 1), { x: x + 60, y: y + 30, width: 300, height: 220 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 190, foregroundColor: MINT }),
      onPanel(`ten-${k + 1}-short`, t.short, { x: x + 60, y: y + 270, width: 960, height: 180 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 68 }),
      onPanel(`ten-${k + 1}-says`, t.says, { x: x + 60, y: y + 480, width: 960, height: 460 }, { fontSize: 52, foregroundColor: MUTED }),
    )
  })
  // The temple: five pillars on three cross-cutting beams.
  out.push(
    kicker('tm-kicker', 'CISA’s Zero Trust Maturity Model, drawn as a building', { x: TEMPLE.x, y: TEMPLE.y - 100, width: 3800, height: 56 }),
    note('tm-roof', '', { x: TEMPLE.x, y: TEMPLE.y, width: 3700, height: 300 }, { backgroundColor: STONE, borderWidth: 0 }, 'triangle'),
    label('tm-roof-text', 'Five pillars', { x: TEMPLE.x + 1050, y: TEMPLE.y + 170, width: 1600, height: 110 }, { backgroundColor: STONE, foregroundColor: NIGHT, fontFamily: DISPLAY, fontWeight: 800, fontSize: 76, textXAlign: 'middle' }),
  )
  PILLARS.forEach((p, k) => {
    const x = TEMPLE.x + 60 + k * 730
    out.push(
      note(`tm-p${k + 1}`, '', { x, y: TEMPLE.y + 340, width: 640, height: 1100 }, { backgroundColor: BONE, borderWidth: 0 }, 'rectangle'),
      label(`tm-p${k + 1}-text`, p, { x: x + 30, y: TEMPLE.y + 400, width: 580, height: 980 }, { backgroundColor: BONE, foregroundColor: NIGHT, fontFamily: DISPLAY, fontWeight: 800, fontSize: 60, textXAlign: 'middle', textYAlign: 'middle' }),
    )
  })
  CROSS_CUTTING.forEach((c, k) => {
    const y = TEMPLE.y + 1480 + k * 190
    out.push(
      note(`tm-c${k + 1}`, '', { x: TEMPLE.x, y, width: 3700, height: 170 }, { backgroundColor: k === 2 ? MINT : '#2b5a4e', borderWidth: 0 }, 'rectangle'),
      label(`tm-c${k + 1}-text`, c, { x: TEMPLE.x + 60, y: y + 30, width: 3580, height: 110 }, { backgroundColor: k === 2 ? MINT : '#2b5a4e', foregroundColor: k === 2 ? NIGHT : BONE, fontFamily: DISPLAY, fontWeight: 800, fontSize: 60, textXAlign: 'middle', textYAlign: 'middle' }),
    )
  })
  out.push(label('tm-says', 'The three beams run under every pillar: you cannot do one pillar well without them.', { x: TEMPLE.x, y: TEMPLE.y + 2080, width: 3700, height: 150 }, { fontSize: 52, foregroundColor: MUTED }))
  // The staircase: four stages.
  out.push(kicker('st-kicker', 'Four stages: how teams grow into it', { x: STAIRS.x, y: STAIRS.y - 100, width: 3800, height: 56 }))
  STAGES.forEach((s, k) => {
    const x = STAIRS.x + k * 930
    const y = STAIRS.y + (3 - k) * 280
    out.push(
      note(`st-${k + 1}`, '', { x, y, width: 900, height: 2000 - (3 - k) * 280 }, { backgroundColor: k === 3 ? MINT : PANEL, borderColor: MINT, borderWidth: 4 }, 'rectangle'),
      label(`st-${k + 1}-name`, s.name, { x: x + 40, y: y + 40, width: 820, height: 90 }, { backgroundColor: k === 3 ? MINT : PANEL, foregroundColor: k === 3 ? NIGHT : BONE, fontFamily: DISPLAY, fontWeight: 800, fontSize: 70 }),
      label(`st-${k + 1}-says`, s.says, { x: x + 40, y: y + 160, width: 820, height: 330 }, { backgroundColor: k === 3 ? MINT : PANEL, foregroundColor: k === 3 ? NIGHT : MUTED, fontSize: 52 }),
    )
  })
  // A first step, and the citation.
  out.push(
    panel('tip', { x: CITE.x, y: CITE.y + 1700, width: 1300, height: 1100 }, { borderColor: MINT, borderWidth: 8 }),
    kicker('tip-kicker', 'A first step (ours)', { x: CITE.x + 70, y: CITE.y + 1760, width: 1100, height: 56 }, PANEL),
    onPanel('tip-text', 'Pick one important app. Put it behind a check of who is asking and from which device, on every request, and log every decision. Then the next app.', { x: CITE.x + 70, y: CITE.y + 1850, width: 1160, height: 880 }, { fontSize: 58 }),
    note('cite-card', '', { x: CITE.x, y: CITE.y, width: CITE.width, height: 1500 }, { backgroundColor: BONE, borderWidth: 0 }, 'roundedrectangle'),
    label('cite-kicker', 'Sources', { x: CITE.x + 60, y: CITE.y + 50, width: 1100, height: 50 }, { backgroundColor: BONE, foregroundColor: '#1d6b52', fontFamily: MONO, fontSize: 38, textTransform: 'uppercase', letterSpacing: 0.12 }),
    label('cite-text', P11_ATTRIBUTION, { x: CITE.x + 60, y: CITE.y + 130, width: 1180, height: 560 }, { backgroundColor: BONE, foregroundColor: NIGHT, fontSize: 46 }),
    label('cite-standard', 'Not affiliated with or endorsed by NIST or CISA. No seal, logo or figure from either: the castle, checkpoint, building and stairs are drawn by Slatebox. Some icons from Noun Project (public domain), credited as each step shows them.', { x: CITE.x + 60, y: CITE.y + 720, width: 1180, height: 480 }, { backgroundColor: BONE, foregroundColor: '#3d4a45', fontSize: 42 }),
    label('cite-url', 'csrc.nist.gov/pubs/sp/800/207/final · cisa.gov/zero-trust-maturity-model', { x: CITE.x + 60, y: CITE.y + 1240, width: 1180, height: 200 }, { backgroundColor: BONE, foregroundColor: '#1d6b52', fontFamily: MONO, fontSize: 40 }),
  )
  out.push(
    line('ck-subject', 'ck-pep', { lineColor: BONE, lineWidth: 8 }),
    line('ck-pep', 'ck-resource', { lineColor: MINT, lineWidth: 8 }),
    line('ck-pep', 'ck-pe', { lineColor: MUTED, lineWidth: 5, lineDash: 'dashed' }),
    line('ck-pa', 'ck-pep', { lineColor: MINT, lineWidth: 5 }),
  )
  return out
}

const CASTLE_IDS = ['moat', 'wall', 'wall-k', 'wall-s1', 'wall-s2', 'wall-s3', 'wall-trusted', 'wall-cross', 'castle-says']
const CHECK_IDS = ['ck-kicker', 'ck-control', 'ck-control-k', 'ck-pe', 'ck-pe-name', 'ck-pe-says', 'ck-pa', 'ck-pa-name', 'ck-pa-says', ...['subject', 'pep', 'resource'].flatMap((k) => [`ck-${k}`, `ck-${k}-icon`, `ck-${k}-name`, `ck-${k}-says`])]
const TEMPLE_IDS = ['tm-kicker', 'tm-roof', 'tm-roof-text', ...PILLARS.flatMap((_, k) => [`tm-p${k + 1}`, `tm-p${k + 1}-text`]), ...CROSS_CUTTING.flatMap((_, k) => [`tm-c${k + 1}`, `tm-c${k + 1}-text`]), 'tm-says']
const STAIR_IDS = ['st-kicker', ...STAGES.flatMap((_, k) => [`st-${k + 1}`, `st-${k + 1}-name`, `st-${k + 1}-says`])]


/** What is told between the town and the stairs, and after them (told.mjs). */
function telling() {
  const b = board({ paper: NIGHT, ink: BONE, muted: MUTED, display: DISPLAY, body: BODY, mono: MONO }).at(0, 7600)
  b.place('two', { l: [b.icon('hierarchy', 330, MINT), b.t('One decides', 170), b.t('from policy and live signals', 70, { color: MUTED })], r: [b.icon('padlock', 330, STONE), b.t('One opens the door', 170), b.t('for this session only', 70, { color: MUTED })], steps: [{ id: 'checkpoint', move: 'pan', reason: 'compare', kicker: 'A guard at every door', say: 'An engine decides from policy and live signals; an enforcement point opens or shuts the path for this session.' }] })
  b.place('one-app', { side: 'r', l: [b.t('Start with one app', 230)], r: ['Check who', 'Check which device', 'Log every decision'].map((words, k) => b.row([b.shape('ellipse', 150, 150, { fill: MINT, words: String(k + 1), style: { foregroundColor: NIGHT, fontFamily: DISPLAY, fontWeight: 800, fontSize: 80, textXAlign: 'middle', textYAlign: 'middle' } }), b.t(words, 92, { w: 800 })], { gap: 50, after: 60 })), steps: [{ id: 'first-step', move: 'zoom', reason: 'connect', kicker: 'A first step', say: 'Start with one important app: check who and which device on every request, and log every decision.' }] })
  b.close('from', 'Being inside proves nothing. Check every time.', 'Sources: NIST SP 800-207 and CISA’s Zero Trust Maturity Model 2.0. Not endorsed by NIST or CISA.', { id: 'citation', move: 'pull' })
  return b
}
/** Where 3D is on: the castle, the building and the stairs stand up (p11-scene.mjs), the rest of the deck between them. */
const RISEN = {
  draw: () => town({ pillars: PILLARS, beams: CROSS_CUTTING, stages: STAGES.map(({ name }, k) => ({ name, says: ['Set by hand', 'Some automation', 'Mostly automatic', 'Always checking'][k] })) }),
  at: { scale: 2, x: -3400, y: -560 },
  drop: ['t-kicker', 't-title', 't-sub', ...CASTLE_IDS, ...TEMPLE_IDS, ...STAIR_IDS],
  shift: [[['q', 'q-text', 'q-cite', 'q-says'], -2200, 0]],
  telling,
  steps: [
    { scene: 'wall', move: 'overview', reason: 'context' },
    { scene: 'rise', move: 'hold', reason: 'context' },
    { scene: 'inside', move: 'push', reason: 'follow' },
    { scene: 'doors', move: 'pull', reason: 'compare' },
    { scene: 'asking', move: 'push', reason: 'detail' },
    { scene: 'verdict', move: 'pull', reason: 'arrive' },
    { told: 'checkpoint' },
    { scene: 'temple', move: 'pull', reason: 'connect' },
    { scene: 'stairs', move: 'pan', reason: 'compare' },
    { told: 'first-step' },
    { told: 'citation' },
  ],
}

export const P11_ZERO_TRUST = Object.freeze({
  build: inDepth(() => P11_ZERO_TRUST, RISEN),
  slug: 'zero-trust-explained',
  title: 'Zero trust, explained',
  summary: 'Never trust the network, check every request: the castle that stops working, the checkpoint that replaces it, seven tenets and the road to maturity.',
  description: 'A 10-minute night-architecture presentation for engineering, IT and security teams: why the castle-and-moat model fails, how a zero trust checkpoint decides, the seven tenets of NIST SP 800-207 in plain words, and CISA\'s maturity model drawn as a building with its four stages. Adapted from NIST SP 800-207 and CISA\'s Zero Trust Maturity Model 2.0 (both public domain); not endorsed by NIST or CISA.',
  topic: 'security',
  tags: Object.freeze(['zero trust', 'security', 'identity', 'network security', 'it', 'architecture']),
  minutes: 10,
  background: { color: NIGHT, glows: [{ x: 1500, y: 400, radius: 1800, color: '#2f6f8f', opacity: 0.18 }, { x: 7000, y: 3000, radius: 2400, color: MINT, opacity: 0.07 }, { x: 2200, y: 5200, radius: 2000, color: MINT, opacity: 0.05 }], grain: { opacity: 0.06 } },
  motionStyle: 'editorial',
  ops,
  steps: Object.freeze([
    { id: 'night', move: 'overview', reason: 'context', focus: ['t-kicker', 'moat', 'q', 'ck-resource', 'ten-7', 'tm-c3', 'st-4', 'cite-card', 'tip'], lit: 'all', fill: 0.94, kicker: 'Zero trust', narrative: 'Zero trust: never trust the network, check every request.', phoneFocus: ['t-title', 't-sub'] },
    { id: 'castle', move: 'pan', reason: 'context', focus: ['moat', 'castle-says'], lit: CASTLE_IDS, own: ['wall-cross'], fill: 0.9, kicker: 'The castle', narrative: 'The old model: get past the wall, through a VPN or the office network, and you are trusted almost everywhere.', phoneFocus: ['wall', 'wall-trusted'] },
    { id: 'assume', move: 'push', reason: 'detail', deep: true, focus: ['q'], lit: ['q', 'q-text', 'q-cite', 'q-says'], own: ['q-says'], fill: 0.9, kicker: 'No implicit trust', narrative: 'NIST SP 800-207: no implicit trust from where an account or device sits on the network.', phoneFocus: ['q-text', 'q-cite'] },
    { id: 'checkpoint', move: 'pull', reason: 'connect', focus: ['ck-control', 'ck-subject', 'ck-resource'], lit: CHECK_IDS, fill: 0.9, kicker: 'A guard at every door', narrative: 'Every request meets a checkpoint: an engine decides, an administrator opens the path, an enforcement point guards the door.', phoneFocus: ['ck-pep', 'ck-subject'] },
    { id: 'gate', move: 'zoom', reason: 'detail', roll: 2, focus: ['ck-pep'], lit: ['ck-pep', 'ck-pep-icon', 'ck-pep-name', 'ck-pep-says'], fill: 0.86, kicker: 'The gate', narrative: 'The policy enforcement point: the only way in, and it asks again on every session.', phoneFocus: ['ck-pep'] },
    { id: 'decide', move: 'pan', reason: 'follow', focus: ['ck-pe', 'ck-pa'], lit: ['ck-control', 'ck-control-k', 'ck-pe', 'ck-pe-name', 'ck-pe-says', 'ck-pa', 'ck-pa-name', 'ck-pa-says'], own: ['ck-pa', 'ck-pa-name', 'ck-pa-says'], fill: 0.9, kicker: 'Decide, then act', narrative: 'The policy engine decides from policy and live signals; the policy administrator carries the decision out.', phoneFocus: ['ck-pe', 'ck-pa'] },
    { id: 'tenets', move: 'pull', reason: 'context', focus: ['ten-1', 'ten-4', 'ten-5', 'ten-7'], lit: ['ten-kicker', ...TENETS.flatMap((_, k) => tenetIds(k))], fill: 0.9, kicker: 'Seven tenets', narrative: 'The seven tenets of SP 800-207, in plain words.', phoneFocus: ['ten-1', 'ten-2'] },
    { id: 'session', move: 'push', reason: 'detail', focus: ['ten-3'], lit: tenetIds(2), fill: 0.88, kicker: 'Per session', narrative: 'Access is granted for one resource and one session, with the least the task needs.', phoneFocus: ['ten-3'] },
    { id: 'signals', move: 'pan', reason: 'follow', roll: -2, focus: ['ten-5', 'ten-6', 'ten-7'], lit: [...tenetIds(4), ...tenetIds(5), ...tenetIds(6)], fill: 0.9, kicker: 'Watch and learn', narrative: 'Check every asset, check before every access, and use what you learn to improve the policy.', phoneFocus: ['ten-6'] },
    { id: 'temple', move: 'pull', reason: 'connect', focus: ['tm-roof', 'tm-c3', 'tm-says'], lit: TEMPLE_IDS, own: [...CROSS_CUTTING.flatMap((_, k) => [`tm-c${k + 1}`, `tm-c${k + 1}-text`]), 'tm-says'], fill: 0.9, kicker: 'Five pillars, three beams', narrative: 'CISA’s model: identity, devices, networks, applications and workloads, data, standing on visibility, automation and governance.', phoneFocus: ['tm-p1', 'tm-p2', 'tm-p3'] },
    { id: 'stairs', move: 'pan', reason: 'compare', focus: ['st-1', 'st-4'], lit: STAIR_IDS, own: ['st-4', 'st-4-name', 'st-4-says'], fill: 0.9, kicker: 'Four stages', narrative: 'Teams climb from Traditional to Initial, Advanced and Optimal, one pillar at a time.', phoneFocus: ['st-1-name', 'st-4-name', 'st-4-says'] },
    { id: 'first-step', move: 'hold', reason: 'connect', focus: ['tip'], lit: ['tip', 'tip-kicker', 'tip-text'], fill: 0.86, kicker: 'A first step', narrative: 'Start with one important app: check who and which device on every request, and log every decision.', phoneFocus: ['tip-text'] },
    { id: 'citation', move: 'pan', reason: 'arrive', focus: ['cite-card'], lit: ['cite-card', 'cite-kicker', 'cite-text', 'cite-standard', 'cite-url'], fill: 0.9, kicker: 'Sources', narrative: 'Adapted from NIST SP 800-207 and CISA’s Zero Trust Maturity Model 2.0. Not endorsed by NIST or CISA.', phoneFocus: ['cite-text'] },
  ]),
  attribution: Object.freeze({
    text: P11_ATTRIBUTION,
    license: 'Public domain in the US (NIST and CISA publications); this presentation: CC BY 4.0',
    licenseUrl: 'https://www.nist.gov/oism/copyrights',
    sources: P11_SOURCES,
    licenseRead: '2026-12-06',
    readBy: 'Slatebox (catalog wave 3 build: the SP 800-207 publication page and abstract, and the CISA Zero Trust Maturity Model page, read 2026-12-06)',
    mismatches: Object.freeze([]),
    excluded: Object.freeze(['the NIST and CISA seals and logos', 'the figures of SP 800-207 and the ZTMM (the castle, checkpoint, building and stairs are ours)', 'the per-pillar function tables of the ZTMM']),
  }),
})

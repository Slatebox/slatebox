// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// P3. NIST CSF 2.0 in 10 minutes (presentations plan 2026-12-05, P3). Clean Swiss style around the reusable CSF wheel
// (csf-wheel.mjs): why the framework exists, GOVERN at the hub, an orbit of the five other Functions, the Tiers as a
// staircase, current and target Profiles as two wheels on the same spot, the small-business quick start, one stolen
// laptop traced across all six Functions, the citation card and "copy this wheel".
//
// Sources: NIST CSWP 29, The NIST Cybersecurity Framework (CSF) 2.0 (February 26, 2024) and NIST SP 1300, the Small
// Business Quick-Start Guide (February 2024): not subject to copyright in the US. The wheel and every figure are our
// own drawing; no Quick-Start Guide image, NIST figure, NIST logo or Crossmark badge is used. Never "NIST course",
// "NIST-approved" or "NIST compliant".
import { csfWheelOps, CSF_FUNCTIONS } from './csf-wheel.mjs'
import { icon, line, note } from './kit.mjs'
import { wheelUp } from './p3-scene.mjs'
import { inDepth } from './scene.mjs'
import { board } from './told.mjs'

const PAPER = '#f6f5f1'
const INK = '#111111'
const MUTED = '#5c5c5c'
const GOV = '#3d5a80'
const RULE = '#d9d6cc'
const GREY = '#c9c6bd'
const FONT = 'Inter'
const MONO = 'IBM Plex Mono'

export const P3_SOURCES = Object.freeze([
  { title: 'The NIST Cybersecurity Framework (CSF) 2.0, NIST CSWP 29', author: 'NIST', date: '2024-02-26', url: 'https://doi.org/10.6028/NIST.CSWP.29', license: 'not subject to copyright in the US; NIST grants a worldwide reprint right outside the US', licenseUrl: 'https://www.nist.gov/oism/copyrights' },
  { title: 'NIST Cybersecurity Framework 2.0: Small Business Quick-Start Guide, NIST SP 1300', author: 'NIST', date: '2024-02', url: 'https://doi.org/10.6028/NIST.SP.1300', license: 'not subject to copyright in the US', licenseUrl: 'https://www.nist.gov/oism/copyrights' },
])

export const P3_ATTRIBUTION = 'Based on NIST Cybersecurity Framework (CSF) 2.0, NIST CSWP 29 (2024), doi:10.6028/NIST.CSWP.29. Adapted from material republished courtesy of the National Institute of Standards and Technology. Not endorsed by NIST.'

const label = (id, text, box, style = {}) => note(id, text, box, { backgroundColor: PAPER, opacity: 0, foregroundColor: INK, fontFamily: FONT, fontSize: 30, textXAlign: 'left', textYAlign: 'top', ...style })
const cite = (id, text, box) => label(id, text, box, { fontFamily: MONO, fontSize: 18, foregroundColor: MUTED })
const kicker = (id, text, box, color = GOV) => label(id, text, box, { fontFamily: MONO, fontSize: 24, foregroundColor: color, textTransform: 'uppercase', letterSpacing: 0.14 })

/** What each Function covers, in our words from CSWP 29 Sec. 2. */
const COVERS = {
  GV: 'Context, strategy, supply chain risk, roles, policy and oversight.',
  ID: 'Assets, suppliers, the risks to them, and what to improve.',
  PR: 'Identity and access, awareness and training, data, platforms and resilience.',
  DE: 'Anomalies, indicators of compromise and other possible attacks.',
  RS: 'Incident management, analysis, mitigation, reporting and communication.',
  RC: 'Restoring normal operations, and communicating while you do.',
}
const ANGLE = { ID: 36, PR: 108, DE: 180, RS: 252, RC: 324 }
const fn = (code) => CSF_FUNCTIONS.find((f) => f.code === code)

export const WHEEL = csfWheelOps({ prefix: 'w', cx: 0, cy: 0, radius: 560, hub: 210, inner: 232, gap: 2.5, ring: { pad: 24, color: '#ffffff' } })
// Two smaller wheels on the same spot: the current profile (an example, some Functions not yet met) and the target.
const PROFILE = { cx: 6400, cy: 0, radius: 420 }
export const CURRENT = csfWheelOps({ prefix: 'cur', ...PROFILE, hub: 158, inner: 174, gap: 2.5, icons: false, codes: false, colors: { DE: GREY, RS: GREY, RC: GREY }, ring: { pad: 18, color: '#ffffff' } })
export const TARGET = csfWheelOps({ prefix: 'tgt', ...PROFILE, hub: 158, inner: 174, gap: 2.5, icons: false, codes: false, ring: { pad: 18, color: '#ffffff' } })

function functionCard(code) {
  const f = fn(code)
  const a = ((ANGLE[code] - 90) * Math.PI) / 180
  const cx = Math.cos(a) * 1010
  const cy = Math.sin(a) * 1010
  const x = cx - 290
  const y = cy - 190
  const id = `card-${code.toLowerCase()}`
  return [
    note(id, '', { x, y, width: 580, height: 380 }, { backgroundColor: '#ffffff', borderColor: f.color, borderWidth: 3, elevation: 'e1' }, 'rectangle'),
    note(`${id}-bar`, '', { x, y, width: 20, height: 380 }, { backgroundColor: f.color }, 'rectangle'),
    label(`${id}-name`, `${f.name} · ${f.code}`, { x: x + 44, y: y + 22, width: 500, height: 44 }, { fontWeight: 800, fontSize: 30, letterSpacing: 0.06, foregroundColor: f.color === '#e07a1f' ? '#b35a0c' : f.color, backgroundColor: '#ffffff' }),
    label(`${id}-quote`, `“${f.outcome}”`, { x: x + 44, y: y + 76, width: 510, height: 150 }, { fontSize: 27, fontStyle: 'italic', backgroundColor: '#ffffff' }),
    label(`${id}-covers`, COVERS[code], { x: x + 44, y: y + 238, width: 510, height: 90 }, { fontSize: 22, foregroundColor: MUTED, backgroundColor: '#ffffff' }),
    cite(`${id}-cite`, 'CSWP 29, Sec. 2', { x: x + 44, y: y + 336, width: 300, height: 28 }),
  ]
}
const cardIds = (code) => ['', '-bar', '-name', '-quote', '-covers', '-cite'].map((s) => `card-${code.toLowerCase()}${s}`)
const wheelPart = (wheel, code) => [wheel.ids.wedges[code], wheel.ids.labels[code], wheel.ids.icons[code], wheel.ids.codes[code]].filter(Boolean)

function ops() {
  const out = []
  // The wheel and its title.
  out.push(
    kicker('t-kicker', 'NIST CSF 2.0 in 10 minutes', { x: -2300, y: -1060, width: 1300, height: 40 }),
    label('t-title', 'Six Functions.\nOne wheel.', { x: -2300, y: -1000, width: 1300, height: 280 }, { fontWeight: 800, fontSize: 112, letterSpacing: -0.02 }),
    label('t-sub', 'The shared language of security programs, as the framework itself draws it: GOVERN in the middle, five Functions around it.', { x: -2300, y: -700, width: 1250, height: 150 }, { fontSize: 32, foregroundColor: MUTED }),
    ...WHEEL.ops,
  )
  // Why it exists.
  out.push(
    note('why-rule', '', { x: 1470, y: -560, width: 20, height: 820 }, { backgroundColor: INK }, 'rectangle'),
    kicker('why-kicker', 'Why it exists', { x: 1530, y: -560, width: 800, height: 40 }),
    label('why-1', 'A common language for cybersecurity risk, inside and outside the organization.', { x: 1530, y: -490, width: 760, height: 130 }, { fontSize: 36, fontWeight: 700 }),
    label('why-2', 'Outcomes, not a checklist: it does not prescribe how to achieve them.', { x: 1530, y: -330, width: 760, height: 130 }, { fontSize: 36 }),
    label('why-3', 'For any organization, of any size or sector, adopted voluntarily or through policy.', { x: 1530, y: -170, width: 760, height: 130 }, { fontSize: 36 }),
    label('why-4', 'Earlier versions were used by many governments and organizations, in and outside the US.', { x: 1530, y: -10, width: 760, height: 100 }, { fontSize: 30, foregroundColor: MUTED }),
    cite('why-cite', 'CSWP 29, Sec. 1 and Sec. 2', { x: 1530, y: 200, width: 600, height: 28 }),
  )
  // GOVERN at the hub, the emphasis of 2.0.
  out.push(
    note('gv-card', '', { x: -2280, y: -330, width: 760, height: 640 }, { backgroundColor: INK }, 'rectangle'),
    label('gv-new', 'The 2.0 emphasis', { x: -2240, y: -300, width: 400, height: 40 }, { fontFamily: MONO, fontSize: 24, foregroundColor: '#f2c14e', textTransform: 'uppercase', letterSpacing: 0.14, backgroundColor: INK }),
    label('gv-head', 'GOVERN sits at the hub.', { x: -2240, y: -250, width: 700, height: 120 }, { fontWeight: 800, fontSize: 52, foregroundColor: '#ffffff', backgroundColor: INK }),
    label('gv-body', 'It informs how an organization carries out the other five. CSF 2.0 adds new features that highlight governance and supply chains.', { x: -2240, y: -110, width: 690, height: 220 }, { fontSize: 30, foregroundColor: '#ffffff', backgroundColor: INK }),
    label('gv-quote', `“${fn('GV').outcome}”`, { x: -2240, y: 120, width: 690, height: 130 }, { fontSize: 22, fontStyle: 'italic', foregroundColor: '#d9d9d9', backgroundColor: INK }),
    label('gv-cite', 'CSWP 29, Executive Summary and Sec. 2', { x: -2240, y: 262, width: 690, height: 28 }, { fontFamily: MONO, fontSize: 18, foregroundColor: '#bdbdbd', backgroundColor: INK }),
  )
  // The five Functions, a card beside each wedge.
  for (const code of ['ID', 'PR', 'DE', 'RS', 'RC']) out.push(...functionCard(code))
  // The Tiers as a staircase.
  const TIERS = [
    { n: 1, name: 'Partial', body: 'Risk is managed ad hoc, case by case.' },
    { n: 2, name: 'Risk Informed', body: 'Practices are approved by management, but may not be policy across the organization.' },
    { n: 3, name: 'Repeatable', body: 'Practices are formally approved, expressed as policy, and reviewed.' },
    { n: 4, name: 'Adaptive', body: 'Practices adapt from lessons learned and predictive indicators.' },
  ]
  out.push(kicker('tier-kicker', 'Tiers: how rigorous your practices are', { x: 2900, y: -1580, width: 1500, height: 40 }))
  TIERS.forEach((t, k) => {
    const x = 2900 + k * 420
    const y = 700 - k * 520
    const shade = ['#e3e1da', '#cfd8e3', '#a8bad0', GOV][k]
    const ink = k === 3 ? '#ffffff' : INK
    out.push(
      note(`tier-${t.n}`, '', { x, y, width: 700, height: 440 }, { backgroundColor: shade }, 'rectangle'),
      label(`tier-${t.n}-n`, `Tier ${t.n}`, { x: x + 36, y: y + 28, width: 400, height: 46 }, { fontFamily: MONO, fontSize: 26, foregroundColor: ink, backgroundColor: shade }),
      label(`tier-${t.n}-name`, t.name, { x: x + 36, y: y + 80, width: 640, height: 90 }, { fontWeight: 800, fontSize: 64, foregroundColor: ink, backgroundColor: shade }),
      label(`tier-${t.n}-body`, t.body, { x: x + 36, y: y + 190, width: 620, height: 170 }, { fontSize: 30, foregroundColor: ink, backgroundColor: shade }),
    )
  })
  out.push(
    label('tier-says', 'From informal and ad hoc toward agile, risk-informed and always improving. Climb when the risk or a mandate calls for it, and the cost makes sense.', { x: 2900, y: 1200, width: 1900, height: 110 }, { fontSize: 28, foregroundColor: MUTED }),
    cite('tier-cite', 'CSWP 29, Sec. 3.2 and Appendix B', { x: 2900, y: 1320, width: 700, height: 28 }),
  )
  // Profiles: current and target on the same spot.
  out.push(
    kicker('prof-kicker', 'Profiles: where you are, where you are going', { x: 5800, y: -760, width: 1800, height: 40 }),
    ...CURRENT.ops,
    ...TARGET.ops,
    label('prof-cur', 'Current Profile', { x: 6900, y: -300, width: 900, height: 80 }, { fontWeight: 800, fontSize: 56 }),
    label('prof-cur-body', 'The outcomes you are achieving today, and how. Gray: not met yet (an example).', { x: 6900, y: -200, width: 800, height: 140 }, { fontSize: 30 }),
    label('prof-tgt', 'Target Profile', { x: 6900, y: -300, width: 900, height: 80 }, { fontWeight: 800, fontSize: 56 }),
    label('prof-tgt-body', 'The outcomes you have chosen and prioritized, with what is coming: new rules, new technology, new threats.', { x: 6900, y: -200, width: 800, height: 170 }, { fontSize: 30 }),
    label('prof-gap', 'The gap between the two becomes a prioritized action plan. Then you update the profile, and repeat.', { x: 6900, y: 40, width: 800, height: 140 }, { fontSize: 30, foregroundColor: MUTED }),
    cite('prof-cite', 'CSWP 29, Sec. 3.1', { x: 6900, y: 200, width: 500, height: 28 }),
  )
  // The small-business quick start in five actions.
  const QUICK = [
    { code: 'ID.AM-01/02/04', text: 'List your hardware, software, systems and services.' },
    { code: 'PR.AA-03', text: 'Require multi-factor authentication on every account that offers it.' },
    { code: 'PR.PS-02', text: 'Keep software patched; turn on automatic updates.' },
    { code: 'PR.DS-11', text: 'Back up your data, and test the backups.' },
    { code: 'RS.MA-01', text: 'Know your incident response plan and who has authority under it.' },
  ]
  out.push(
    kicker('q-kicker', 'Small business? Start here', { x: 8200, y: -760, width: 1500, height: 40 }),
    label('q-head', 'Five actions to start with', { x: 8200, y: -700, width: 1600, height: 90 }, { fontWeight: 800, fontSize: 64 }),
  )
  QUICK.forEach((q, k) => {
    const y = -560 + k * 230
    out.push(
      note(`q-${k + 1}-n`, String(k + 1), { x: 8200, y, width: 150, height: 190 }, { backgroundColor: INK, foregroundColor: '#ffffff', fontFamily: FONT, fontWeight: 800, fontSize: 80 }, 'rectangle'),
      label(`q-${k + 1}-text`, q.text, { x: 8390, y: y + 10, width: 1300, height: 110 }, { fontSize: 36 }),
      label(`q-${k + 1}-code`, q.code, { x: 8390, y: y + 130, width: 600, height: 40 }, { fontFamily: MONO, fontSize: 22, foregroundColor: GOV }),
    )
  })
  out.push(cite('q-cite', 'NIST SP 1300, Small Business Quick-Start Guide (2024)', { x: 8200, y: 600, width: 1300, height: 28 }))
  // One stolen laptop, traced across all six Functions.
  const TRACE = [
    { code: 'GV', text: 'Who owns this? Named before it happens.', ref: 'GV.RR-02' },
    { code: 'ID', text: 'The asset inventory says what was on it.', ref: 'ID.AM-01' },
    { code: 'PR', text: 'Full-disk encryption keeps the data unreadable. Backups keep the work.', ref: 'PR.DS-01, PR.DS-11' },
    { code: 'DE', text: 'Watch for sign-ins and activity that break the usual pattern.', ref: 'DE.CM-06/09' },
    { code: 'RS', text: 'Assess what happened, contain it, and tell who must be told.', ref: 'RS.AN-03, RS.MI, RS.CO-02/03' },
    { code: 'RC', text: 'Check backups before restoring. Write the after-action report.', ref: 'RC.RP-03, RC.RP-06' },
  ]
  out.push(
    kicker('lap-kicker', 'One stolen laptop, all six Functions', { x: -2300, y: 1560, width: 1600, height: 40 }),
    label('lap-says', 'Our example. Each step is an action from the Small Business Quick-Start Guide.', { x: -2300, y: 1610, width: 1800, height: 50 }, { fontSize: 28, foregroundColor: MUTED }),
    icon('lap-icon', 'laptop', { x: -2300, y: 1760 }, { size: 340, color: INK }),
  )
  TRACE.forEach((t, k) => {
    const f = fn(t.code)
    const x = -1820 + (k % 3) * 560
    const y = 1700 + Math.floor(k / 3) * 460
    out.push(
      note(`lap-${t.code.toLowerCase()}`, '', { x, y, width: 520, height: 420 }, { backgroundColor: f.color }, 'rectangle'),
      label(`lap-${t.code.toLowerCase()}-name`, f.name, { x: x + 28, y: y + 20, width: 470, height: 50 }, { fontWeight: 800, fontSize: 32, letterSpacing: 0.06, foregroundColor: f.ink, backgroundColor: f.color }),
      label(`lap-${t.code.toLowerCase()}-text`, t.text, { x: x + 28, y: y + 90, width: 470, height: 230 }, { fontSize: 30, foregroundColor: f.ink, backgroundColor: f.color }),
      label(`lap-${t.code.toLowerCase()}-ref`, t.ref, { x: x + 28, y: y + 350, width: 470, height: 40 }, { fontFamily: MONO, fontSize: 20, foregroundColor: f.ink, backgroundColor: f.color }),
    )
  })
  out.push(cite('lap-cite', 'Actions from NIST SP 1300; Function definitions from CSWP 29, Sec. 2', { x: -1820, y: 2610, width: 1400, height: 28 }))
  // The citation card, and the wheel to copy.
  out.push(
    note('cite-card', '', { x: -2300, y: 2800, width: 1500, height: 640 }, { backgroundColor: '#e8edf3', borderColor: GOV, borderWidth: 2 }, 'rectangle'),
    label('cite-kicker', 'Source', { x: -2240, y: 2840, width: 600, height: 40 }, { fontFamily: MONO, fontSize: 22, foregroundColor: GOV, textTransform: 'uppercase', letterSpacing: 0.14, backgroundColor: '#e8edf3' }),
    label('cite-text', P3_ATTRIBUTION, { x: -2240, y: 2900, width: 1380, height: 220 }, { fontSize: 38, backgroundColor: '#e8edf3' }),
    label('cite-also', 'Also: NIST Cybersecurity Framework 2.0: Small Business Quick-Start Guide, NIST SP 1300 (2024), doi:10.6028/NIST.SP.1300.', { x: -2240, y: 3140, width: 1380, height: 90 }, { fontSize: 28, backgroundColor: '#e8edf3' }),
    label('cite-standard', 'Not affiliated with or endorsed by NIST. The wheel and every figure are drawn by Slatebox; NIST’s own figures, logo and badges are not used. Some icons from Noun Project (public domain), credited as each step shows them.', { x: -2240, y: 3250, width: 1380, height: 150 }, { fontSize: 26, foregroundColor: MUTED, backgroundColor: '#e8edf3' }),
    note('copy-card', '', { x: 700, y: 760, width: 1300, height: 700 }, { backgroundColor: INK }, 'rectangle'),
    label('copy-head', 'Copy this wheel into your slate.', { x: 750, y: 800, width: 1200, height: 150 }, { fontWeight: 800, fontSize: 60, foregroundColor: '#ffffff', backgroundColor: INK }),
    label('copy-body', 'Make it yours copies the whole slate. The wheel is a hub and five wedges, plain notes: recolor them for your own current and target profiles, and connect your controls to them.', { x: 750, y: 960, width: 1200, height: 330 }, { fontSize: 38, foregroundColor: '#ffffff', backgroundColor: INK }),
    label('copy-next', 'Related: How a breach happens: the Lapsus$ story · Passkeys explained', { x: 750, y: 1320, width: 1200, height: 100 }, { fontSize: 28, foregroundColor: '#bdbdbd', backgroundColor: INK }),
  )
  out.push(line('lap-icon', 'lap-gv', { lineColor: INK, lineWidth: 4 }))
  for (let k = 0; k < TRACE.length - 1; k += 1) out.push(line(`lap-${TRACE[k].code.toLowerCase()}`, `lap-${TRACE[k + 1].code.toLowerCase()}`, { lineColor: INK, lineWidth: 4 }))
  return out
}

const WHEEL_ALL = WHEEL.ids.all
// extra: a step that breaks the orbit's pans (a push into the Function's card alone, a pull back out of it)
const orbit = (code, roll, extra = {}) => ({
  id: `orbit-${code.toLowerCase()}`, move: 'pan', reason: 'follow', focus: [...wheelPart(WHEEL, code), `card-${code.toLowerCase()}`], lit: [...wheelPart(WHEEL, code), ...cardIds(code), WHEEL.ids.hub],
  own: cardIds(code).slice(2), fill: 0.86, roll, kicker: `${fn(code).name}`, narrative: `${fn(code).name}: ${fn(code).outcome}`, phoneFocus: [`card-${code.toLowerCase()}`],
  ...extra,
})
const tierIds = (n) => [`tier-${n}`, `tier-${n}-n`, `tier-${n}-name`, `tier-${n}-body`]


/** What is told before the wheel stands up and after it (told.mjs). */
function telling() {
  const b = board({ paper: PAPER, ink: INK, muted: MUTED, display: FONT, body: FONT, mono: MONO }).at(0, 5400), [gv, ...five] = CSF_FUNCTIONS
  const ring = (now) => b.over([{ ...b.shape('ellipse', 300, 300, { fill: now === 'GV' || !now ? GOV : GREY }), x: 350, y: 350 }, ...five.map((f, k) => { const a = ((k * 72 - 54) * Math.PI) / 180, here = !now || f.code === now, size = here && now ? 330 : 240; return { ...b.shape('ellipse', size, size, { fill: here ? f.color : GREY }), x: 500 + 355 * Math.cos(a) - size / 2, y: 500 + 355 * Math.sin(a) - size / 2 } })], { w: 1000, h: 1000 })
  const DOES = { GV: 'Set the strategy, and watch it', ID: 'Know what you have at risk', PR: 'Put safeguards in place', DE: 'Notice an attack', RS: 'Act on it', RC: 'Get back to work' }
  b.place('cover', { l: [b.small('NIST CSF 2.0'), b.t('Six jobs. One wheel.', 230)], r: [ring()], steps: [{ id: 'wheel', move: 'zoom', reason: 'context', kicker: 'CSF 2.0', say: 'Six Functions on one wheel. GOVERN in the middle informs the other five.' }] })
  CSF_FUNCTIONS.forEach((f, k) => b.place(`job-${f.code}`, { side: k % 2 ? 'r' : 'l', l: [ring(f.code)], r: [b.t(f.name, 170, { color: k ? f.color : GOV }), b.t(DOES[f.code], 96)], steps: [{ id: `job-${f.code.toLowerCase()}`, move: k === 0 ? 'push' : k % 2 ? 'pan' : 'zoom', reason: 'follow', roll: k === 2 ? 3 : 0, kicker: f.name, say: f.outcome }] }))
  b.place('ask', { side: 'r', l: [b.t('How high are you today?', 210)], r: [b.row(five.map((f, k) => b.over([{ ...b.shape('rectangle', 170, 620, { fill: '#e6e2d6' }) }, { ...b.shape('rectangle', 170, k < 2 ? 620 : 150, { fill: f.color }), y: k < 2 ? 0 : 470 }], { w: 170, h: 620 })), { gap: 37 }), b.small('A made-up example')], steps: [{ id: 'heights', move: 'pull', reason: 'compare', kicker: 'A Profile', say: 'Score each Function as it is today. In this example three are not met yet.' }] })
  b.close('from', 'Which Function would you work on first?', 'Source: NIST CSWP 29 (2024). Not endorsed by NIST. The example is made up.', { id: 'citation', move: 'pan' })
  return b
}

/** Where 3D is on: the profile and the four Tiers stand up (p3-scene.mjs). */
const RISEN = {
  draw: () => wheelUp({ functions: CSF_FUNCTIONS, tiers: ['Partial', 'Risk Informed', 'Repeatable', 'Adaptive'] }),
  at: { scale: 1.4, x: 6600, y: -2600 },
  drop: ['tier-kicker', 'tier-says', 'tier-cite', ...[1, 2, 3, 4].flatMap(tierIds), ...CURRENT.ids.all, ...TARGET.ids.all, 'prof-kicker', 'prof-cur', 'prof-cur-body', 'prof-tgt', 'prof-tgt-body', 'prof-gap', 'prof-cite'],
  telling,
  steps: [
    { told: 'wheel' },
    ...CSF_FUNCTIONS.map((f) => ({ told: `job-${f.code.toLowerCase()}` })),
    { told: 'heights' },
    { scene: 'now', move: 'zoom', reason: 'context' },
    { scene: 'between', move: 'push', reason: 'compare' },
    { scene: 'goal', move: 'pull', reason: 'arrive' },
    { scene: 'tiers', move: 'pan', reason: 'follow' },
    { told: 'citation' },
  ],
}

export const P3_CSF = Object.freeze({
  build: inDepth(() => P3_CSF, RISEN),
  slug: 'nist-csf-2-in-10-minutes',
  title: 'NIST CSF 2.0 in 10 minutes',
  summary: 'The Cybersecurity Framework 2.0 on one wheel: GOVERN at the hub, the five Functions, Tiers, Profiles and a small-business start.',
  description: 'A clean tour of the NIST Cybersecurity Framework 2.0: why it exists, GOVERN at the center (the emphasis of 2.0), IDENTIFY, PROTECT, DETECT, RESPOND and RECOVER, the four Tiers, current and target Profiles, five first actions from the Small Business Quick-Start Guide, and one stolen laptop traced across all six Functions. The wheel is plain Slatebox notes you can copy into your own slate. Based on NIST CSWP 29 and SP 1300; not endorsed by NIST.',
  topic: 'security',
  tags: Object.freeze(['security', 'framework', 'governance', 'risk']),
  minutes: 10,
  background: { color: PAPER, grain: { opacity: 0.03 } },
  motionStyle: 'editorial',
  ops,
  steps: Object.freeze([
    { id: 'wheel', move: 'overview', reason: 'context', focus: ['t-kicker', 't-title', 't-sub', ...WHEEL_ALL], fill: 0.92, kicker: 'CSF 2.0', narrative: 'Six Functions on one wheel. GOVERN in the middle informs the other five.', phoneFocus: WHEEL_ALL },
    { id: 'why', move: 'pan', reason: 'context', focus: ['why-rule', 'why-kicker', 'why-1', 'why-2', 'why-3', 'why-4', 'why-cite'], own: ['why-2', 'why-3', 'why-4'], fill: 0.86, kicker: 'Why it exists', narrative: 'A shared language for cybersecurity risk: outcomes, not a checklist, for organizations of any size.', phoneFocus: ['why-1', 'why-2', 'why-3'] },
    { id: 'govern', move: 'push', reason: 'detail', focus: ['gv-card', WHEEL.ids.hub], lit: ['gv-card', 'gv-new', 'gv-head', 'gv-body', 'gv-quote', 'gv-cite', ...wheelPart(WHEEL, 'GV')], deep: true, fill: 0.84, kicker: 'GOVERN', narrative: 'At the center, and the emphasis of 2.0: strategy, expectations and policy, set and watched.', phoneFocus: ['gv-card'] },
    orbit('ID', -6),
    orbit('PR', -3),
    orbit('DE', 0, { move: 'push', reason: 'detail', focus: ['card-de'], deep: true, fill: 0.8 }),
    orbit('RS', 3, { move: 'pull' }),
    orbit('RC', 6),
    { id: 'tiers-low', move: 'pull', reason: 'context', focus: [...tierIds(1), ...tierIds(2), ...tierIds(3), ...tierIds(4)], lit: ['tier-kicker', ...tierIds(1), ...tierIds(2)], fill: 0.88, kicker: 'Tiers 1 and 2', narrative: 'Four Tiers describe rigor. The first two: ad hoc, then risk informed.', phoneFocus: ['tier-1', 'tier-2'] },
    { id: 'tiers-high', move: 'push', reason: 'follow', focus: [...tierIds(3), ...tierIds(4)], lit: ['tier-kicker', ...tierIds(3), ...tierIds(4), 'tier-says', 'tier-cite'], own: ['tier-says', 'tier-cite'], fill: 0.86, kicker: 'Tiers 3 and 4', narrative: 'Up the staircase to repeatable and adaptive. Climb when the risk or a mandate calls for it.', phoneFocus: ['tier-3', 'tier-4'] },
    { id: 'profile-current', move: 'zoom', reason: 'compare', focus: [...CURRENT.ids.all, 'prof-cur', 'prof-cur-body', 'prof-gap'], lit: ['prof-kicker', ...CURRENT.ids.all, 'prof-cur', 'prof-cur-body'], hide: [...TARGET.ids.all, 'prof-tgt', 'prof-tgt-body', 'prof-gap', 'prof-cite'], fill: 0.88, kicker: 'Current Profile', narrative: 'Where you are: the outcomes you achieve today. In this example, three Functions are not met yet.', phoneFocus: CURRENT.ids.all },
    { id: 'profile-target', move: 'hold', reason: 'compare', focus: [...TARGET.ids.all, 'prof-tgt', 'prof-tgt-body', 'prof-gap'], lit: ['prof-kicker', ...TARGET.ids.all, 'prof-tgt', 'prof-tgt-body', 'prof-gap', 'prof-cite'], hide: [...CURRENT.ids.all, 'prof-cur', 'prof-cur-body'], own: ['prof-gap', 'prof-cite'], fill: 0.88, kicker: 'Target Profile', narrative: 'Where you are going. The gap between the two wheels is your action plan.', phoneFocus: TARGET.ids.all },
    { id: 'quick-start', move: 'pan', reason: 'arrive', focus: ['q-kicker', 'q-head', 'q-1-n', 'q-5-n', 'q-1-text', 'q-cite'], lit: ['q-kicker', 'q-head', 'q-cite', ...[1, 2, 3, 4, 5].flatMap((k) => [`q-${k}-n`, `q-${k}-text`, `q-${k}-code`])], fill: 0.88, kicker: 'Start here', narrative: 'For a small business: five actions from NIST’s quick-start guide.', phoneFocus: ['q-head', 'q-1-n', 'q-2-text', 'q-3-n'] },
    { id: 'laptop', move: 'pan', reason: 'connect', focus: ['lap-kicker', 'lap-icon', 'lap-gv', 'lap-rs', 'lap-rc', 'lap-cite'], lit: ['lap-kicker', 'lap-says', 'lap-icon', 'lap-cite', ...['gv', 'id', 'pr', 'de', 'rs', 'rc'].flatMap((c) => [`lap-${c}`, `lap-${c}-name`, `lap-${c}-text`, `lap-${c}-ref`])], fill: 0.9, roll: -2, kicker: 'One stolen laptop', narrative: 'One stolen laptop touches all six Functions, from who owns the response to the after-action report.', phoneFocus: ['lap-gv', 'lap-rs'] },
    { id: 'citation', move: 'push', reason: 'detail', focus: ['cite-card'], lit: ['cite-card', 'cite-kicker', 'cite-text', 'cite-also', 'cite-standard'], fill: 0.88, kicker: 'Source', narrative: 'Based on NIST CSWP 29 and SP 1300. Not endorsed by NIST.', phoneFocus: ['cite-text', 'cite-also'] },
    { id: 'copy', move: 'pull', reason: 'connect', focus: ['copy-card', ...WHEEL_ALL], lit: ['copy-card', 'copy-head', 'copy-body', 'copy-next', ...WHEEL_ALL], fill: 0.9, kicker: 'Make it yours', narrative: 'Copy the wheel into your own slate and color it for your own profiles.', phoneFocus: ['copy-head', 'copy-body'] },
  ]),
  attribution: Object.freeze({
    text: P3_ATTRIBUTION,
    sources: P3_SOURCES,
    licenseRead: '2026-12-05',
    readBy: 'Slatebox (verifier record in the presentations plan, 2026-12-05; CSWP 29 and SP 1300 re-read for this build)',
    mismatches: Object.freeze([]),
    excluded: Object.freeze(['NIST’s CSF wheel figure (redrawn as our own notes and colors)', 'Quick-Start Guide imagery', 'the NIST logo', 'the Crossmark badge']),
  }),
})

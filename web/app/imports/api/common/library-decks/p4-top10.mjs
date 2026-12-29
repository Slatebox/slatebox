// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. This file's code is MIT License (LICENSE at the
// repository root). The deck it draws (its words and its slate) is Adapted Material of the OWASP® Top 10:2025 and is
// licensed CC BY-SA 4.0 (see P4_ATTRIBUTION): a copy, a fork and every adaptation of it stay CC BY-SA 4.0.
//
// P4. The OWASP® Top 10:2025 at a glance (presentations plan 2026-12-05, P4). A card table: ten risk cards fanned like
// a hand on dark felt, how the list is built (data plus a community survey), what moved since 2021, then A01 to A10 one
// card at a time (the card's words come in once the camera lands, the flip), a pull back that regroups the ten into
// design, build and run (our grouping), the CC BY-SA notice and the next decks.
//
// Source: OWASP Top 10:2025, https://top10.owasp.org/2025 (source https://github.com/OWASP/Top10), read 2026-12-05.
// The document's own "Copyright and License" section and the repository LICENSE say CC BY-SA 4.0; the site footer
// says CC BY 3.0 (a template carry-over): we follow the stricter BY-SA 4.0 and record the mismatch. Trademark: the
// word mark only as an adjective with ® ("the OWASP® Top 10"), never in the title, never a logo, never "official".
// No OWASP figure is used: the cards, icons, colors and the design/build/run grouping are ours.
import { boxed, icon, line, note } from './kit.mjs'
import { board, told } from './told.mjs'

const FELT = '#0f3b2c'
const CREAM = '#f4ecd8'
const INK = '#1d1a16'
const MUTED = '#5e5547'
const CHALK = '#e9e4d6'
const SOFT = '#a9c2b4'
const GOLD = '#e2b74a'
const SLAB = 'Fraunces'
const BODY = 'Inter'
const MONO = 'IBM Plex Mono'

/** The three phases a card's edge is colored by (our grouping, not part of the Top 10). */
export const PHASES = Object.freeze({
  design: { name: 'Design', color: '#8a63c7' },
  build: { name: 'Build', color: '#e07a1f' },
  run: { name: 'Run', color: '#1f9e8f' },
})

export const P4_LICENSE = 'CC-BY-SA-4.0'
export const P4_LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/'

export const P4_SOURCES = Object.freeze([
  { title: 'OWASP® Top 10:2025', author: 'OWASP Top 10 Team; © 2003-2025 The OWASP® Foundation, Inc.', date: '2025', url: 'https://top10.owasp.org/2025', license: 'CC BY-SA 4.0 (the document’s Copyright and License section and the repository LICENSE)', licenseUrl: P4_LICENSE_URL },
])

// The plan's attribution, word for word (presentations plan 2026-12-05, P4).
export const P4_ATTRIBUTION = 'Adapted from the OWASP® Top 10:2025 by the OWASP Top 10 Team, © 2003-2025 The OWASP® Foundation, Inc. (https://top10.owasp.org/2025, source https://github.com/OWASP/Top10), licensed CC BY-SA 4.0. Changes: condensed, reorganized and re-illustrated by Slatebox. This adaptation is licensed CC BY-SA 4.0. The OWASP® Word Mark is a registered service mark of OWASP Foundation, Inc.; this presentation is not affiliated with or endorsed by OWASP.'

/**
 * The ten, in the 2025 order. what / fix: our condensed words from each category's Description and How to prevent;
 * fact: what the 2025 text says about its place in the list; icon: a Noun Project role icon or a deck glyph (ours).
 */
export const RISKS = Object.freeze([
  { code: 'A01', name: 'Broken Access Control', phase: 'design', icon: 'padlock',
    what: 'People act outside their permissions: they read or change someone else’s records, or reach admin functions.',
    fix: 'Check access in trusted server-side code. Deny by default. Enforce who owns each record.',
    fact: 'Still #1. Every application tested had some form of it. SSRF now rolls in here.' },
  { code: 'A02', name: 'Security Misconfiguration', phase: 'run', icon: 'gear',
    what: 'A system or cloud service set up insecurely: default accounts, features nobody needs, chatty error pages.',
    fix: 'An automated, repeatable hardening process. A minimal platform. Review cloud storage permissions.',
    fact: 'Up from #5 in 2021: more and more of an application’s behavior lives in configuration.' },
  { code: 'A03', name: 'Software Supply Chain Failures', phase: 'build', icon: 'package',
    what: 'Building, distributing or updating software is compromised, through third-party code, tools or dependencies.',
    fix: 'Keep an SBOM. Track transitive dependencies. Nobody promotes code to production without a second person.',
    fact: 'New name, wider scope. Exactly half of the community survey ranked it #1.' },
  { code: 'A04', name: 'Cryptographic Failures', phase: 'build', icon: 'key',
    what: 'Missing or weak cryptography, leaked or reused keys, and randomness that was never meant for security.',
    fix: 'Classify sensitive data. Encrypt it in transit and at rest. Manage and rotate keys; keep the most sensitive in an HSM.',
    fact: 'Down two places, from #2 in 2021. It often leads to exposed data or a compromised system.' },
  { code: 'A05', name: 'Injection', phase: 'build', icon: 'code',
    what: 'Untrusted input reaches an interpreter (a browser, a database, a shell) and runs as a command.',
    fix: 'Keep data apart from commands: a safe, parameterized API. Validate input on the server. Escape what remains.',
    fact: 'Down from #3. It has more CVEs than any other category, from cross-site scripting to SQL injection.' },
  { code: 'A06', name: 'Insecure Design', phase: 'design', icon: 'hierarchy',
    what: 'The control was never designed, so no implementation can add it. A design flaw, not a coding slip.',
    fix: 'Threat model the critical flows: sign-in, access control, business logic. Use secure patterns. Put security in user stories.',
    fact: 'Down from #4, as threat modeling and secure design gain ground.' },
  { code: 'A07', name: 'Authentication Failures', phase: 'build', icon: 'users',
    what: 'The system accepts the wrong person: credential stuffing, weak or default passwords, weak recovery, sloppy sessions.',
    fix: 'Multi-factor authentication where possible. No default credentials. Check new passwords against known-bad lists.',
    fact: 'Still #7, renamed from Identification and Authentication Failures.' },
  { code: 'A08', name: 'Software or Data Integrity Failures', phase: 'run', icon: 'shield',
    what: 'Code or data is trusted without checking it: unverified updates, plugins from untrusted sources, unsigned data.',
    fix: 'Verify signatures. Pull only from trusted repositories. Review code and config changes. Lock down the CI/CD pipeline.',
    fact: 'Still #8. It sits a level below supply chain failures: trust boundaries and integrity checks.' },
  { code: 'A09', name: 'Security Logging and Alerting Failures', phase: 'run', icon: 'broadcast',
    what: 'Attacks go unseen: events are not logged, logs are not watched, or alerts never lead to action.',
    fix: 'Log sign-in, access and validation failures with context. Alert on sensible thresholds. Keep the playbook current.',
    fact: '“Great logging with no alerting is of minimal value…” (Top 10:2025, Introduction)' },
  { code: 'A10', name: 'Mishandling of Exceptional Conditions', phase: 'build', icon: 'bolt',
    what: 'The application cannot prevent, notice or recover from the unusual: errors leak details, failures fail open.',
    fix: 'Catch errors where they happen. Fail closed: roll back the whole transaction. Handle errors in one place. Limit everything.',
    fact: 'New for 2025: 24 CWEs about error handling, logic errors and failing open.' },
])

/** The 2021 list as the 2025 Introduction traces each move (2021 code → where it is in 2025). */
export const MOVES_2021 = Object.freeze([
  { code: 'A01', name: 'Broken Access Control', to: 'A01' },
  { code: 'A02', name: 'Cryptographic Failures', to: 'A04' },
  { code: 'A03', name: 'Injection', to: 'A05' },
  { code: 'A04', name: 'Insecure Design', to: 'A06' },
  { code: 'A05', name: 'Security Misconfiguration', to: 'A02' },
  { code: 'A06', name: 'Vulnerable and Outdated Components', to: 'A03' },
  { code: 'A07', name: 'Identification and Authentication Failures', to: 'A07' },
  { code: 'A08', name: 'Software and Data Integrity Failures', to: 'A08' },
  { code: 'A09', name: 'Security Logging and Monitoring Failures', to: 'A09' },
  { code: 'A10', name: 'Server-Side Request Forgery', to: 'A01' },
])
const MOVED_NOTE = {
  A01: 'stays #1, SSRF rolled in', A02: 'up from #5', A03: 'expands A06:2021', A04: 'down from #2', A05: 'down from #3',
  A06: 'down from #4', A07: 'stays, renamed', A08: 'stays, name clarified', A09: 'stays, renamed', A10: 'new for 2025',
}

const label = (id, text, box, style = {}) => note(id, text, box, { backgroundColor: FELT, opacity: 0, foregroundColor: CHALK, fontFamily: BODY, fontSize: 36, textXAlign: 'left', textYAlign: 'top', ...style })
const onCard = (id, text, box, style = {}) => label(id, text, box, { backgroundColor: CREAM, foregroundColor: INK, ...style })
const kicker = (id, text, box, color = GOLD) => label(id, text, box, { fontFamily: MONO, fontSize: 44, foregroundColor: color, textTransform: 'uppercase', letterSpacing: 0.14 })

// The table: the hand at the top, the deal (a 5 by 2 grid of cards) below it.
const CARD = { width: 900, height: 1260 }
const GRID = { x: 0, y: 2300, gapX: 120, gapY: 140 }
const cardAt = (k) => ({ x: GRID.x + (k % 5) * (CARD.width + GRID.gapX), y: GRID.y + Math.floor(k / 5) * (CARD.height + GRID.gapY) })
const HAND = { cx: 2490, cy: 1560, radius: 1800, spread: 50, width: 360, height: 504 }

const low = (code) => code.toLowerCase()
export const cardIds = (code) => ['', '-code', '-icon', '-name', '-rule', '-what-k', '-what', '-fix-k', '-fix', '-fact', '-cite', '-phase'].map((s) => `${low(code)}${s}`)
const faceIds = (code) => cardIds(code).filter((id) => /-(what-k|what|fix-k|fix|fact|cite)$/.test(id))

function riskCard(risk, k) {
  const { x, y } = cardAt(k)
  const phase = PHASES[risk.phase]
  const id = low(risk.code)
  return [
    note(id, '', { x, y, ...CARD }, { backgroundColor: CREAM, borderColor: phase.color, borderWidth: 16, elevation: 'e3' }, 'roundedrectangle'),
    onCard(`${id}-code`, risk.code, { x: x + 60, y: y + 40, width: 520, height: 170 }, { fontFamily: SLAB, fontWeight: 900, fontSize: 150, foregroundColor: phase.color === PHASES.build.color ? '#b35a0c' : phase.color, letterSpacing: -0.02 }),
    icon(`${id}-icon`, risk.icon, { x: x + 690, y: y + 70 }, { size: 140, color: INK }),
    onCard(`${id}-name`, risk.name, { x: x + 60, y: y + 222, width: 780, height: 140 }, { fontFamily: SLAB, fontWeight: 800, fontSize: 50 }),
    note(`${id}-rule`, '', { x: x + 60, y: y + 384, width: 780, height: 8 }, { backgroundColor: phase.color }, 'rectangle'),
    onCard(`${id}-what-k`, 'What goes wrong', { x: x + 60, y: y + 418, width: 600, height: 36 }, { fontFamily: MONO, fontSize: 28, foregroundColor: MUTED, textTransform: 'uppercase', letterSpacing: 0.1 }),
    onCard(`${id}-what`, risk.what, { x: x + 60, y: y + 462, width: 780, height: 200 }, { fontSize: 36 }),
    onCard(`${id}-fix-k`, 'Do this first', { x: x + 60, y: y + 676, width: 600, height: 36 }, { fontFamily: MONO, fontSize: 28, foregroundColor: MUTED, textTransform: 'uppercase', letterSpacing: 0.1 }),
    onCard(`${id}-fix`, risk.fix, { x: x + 60, y: y + 720, width: 780, height: 200 }, { fontSize: 36, fontWeight: 700 }),
    onCard(`${id}-fact`, risk.fact, { x: x + 60, y: y + 940, width: 780, height: 150 }, { fontSize: 32, fontStyle: 'italic', foregroundColor: MUTED }),
    onCard(`${id}-cite`, `Top 10:2025, ${risk.code}`, { x: x + 60, y: y + 1170, width: 480, height: 40 }, { fontFamily: MONO, fontSize: 28, foregroundColor: MUTED }),
    onCard(`${id}-phase`, phase.name, { x: x + 560, y: y + 1170, width: 280, height: 40 }, { fontFamily: MONO, fontSize: 28, foregroundColor: phase.color === PHASES.build.color ? '#b35a0c' : phase.color, textXAlign: 'right', textTransform: 'uppercase', letterSpacing: 0.12 }),
  ]
}

function handCard(risk, k) {
  const angle = -HAND.spread + (2 * HAND.spread * k) / (RISKS.length - 1)
  const a = (angle * Math.PI) / 180
  const cx = HAND.cx + Math.sin(a) * HAND.radius
  const cy = HAND.cy - Math.cos(a) * HAND.radius
  return note(`hand-${low(risk.code)}`, risk.code, { x: cx - HAND.width / 2, y: cy - HAND.height / 2, width: HAND.width, height: HAND.height },
    { backgroundColor: CREAM, borderColor: PHASES[risk.phase].color, borderWidth: 12, foregroundColor: INK, fontFamily: SLAB, fontWeight: 900, fontSize: 104, textXAlign: 'middle', textYAlign: 'middle', rotationAngle: Math.round(angle), elevation: 'e3' }, 'roundedrectangle')
}
const HAND_IDS = RISKS.map((r) => `hand-${low(r.code)}`)

function ops() {
  const out = []
  // The title and the hand.
  out.push(
    kicker('t-kicker', 'The OWASP® Top 10:2025, at a glance', { x: 300, y: -1120, width: 2800, height: 60 }),
    label('t-title', 'Ten risks. One hand.', { x: 300, y: -1040, width: 2100, height: 200 }, { fontFamily: SLAB, fontWeight: 900, fontSize: 170, letterSpacing: -0.02 }),
    label('t-sub', 'The 2025 edition of the best-known list of web application security risks, dealt one card at a time.', { x: 300, y: -800, width: 3000, height: 110 }, { fontSize: 44, foregroundColor: SOFT }),
    ...RISKS.map(handCard),
  )
  // How the list is built.
  const METHOD = [
    { n: '8', text: 'categories ranked from contributed test data: over 2.8 million applications.' },
    { n: '2', text: 'promoted by a community survey of practitioners: risks the data cannot see yet.' },
    { n: '248', text: 'CWEs (weakness types) grouped into the ten, named by root cause where possible.' },
  ]
  out.push(
    note('m-panel', '', { x: 5500, y: -1100, width: 2000, height: 2000 }, { backgroundColor: '#0b2e22', borderColor: SOFT, borderWidth: 3 }, 'roundedrectangle'),
    kicker('m-kicker', 'How the list is built', { x: 5600, y: -1030, width: 1700, height: 60 }),
    label('m-head', 'Data, plus the people who see what data misses.', { x: 5600, y: -950, width: 1800, height: 200 }, { fontFamily: SLAB, fontWeight: 800, fontSize: 72, backgroundColor: '#0b2e22' }),
  )
  METHOD.forEach((m, k) => {
    const y = -690 + k * 340
    out.push(
      label(`m-${k + 1}-n`, m.n, { x: 5600, y, width: 420, height: 170 }, { fontFamily: SLAB, fontWeight: 900, fontSize: 150, foregroundColor: GOLD, backgroundColor: '#0b2e22' }),
      label(`m-${k + 1}-text`, m.text, { x: 6060, y: y + 10, width: 1340, height: 250 }, { fontSize: 44, backgroundColor: '#0b2e22' }),
    )
  })
  out.push(
    label('m-quote', '“data-informed, but not blindly data-driven”', { x: 5600, y: 360, width: 1800, height: 80 }, { fontFamily: SLAB, fontStyle: 'italic', fontSize: 48, foregroundColor: GOLD, backgroundColor: '#0b2e22' }),
    label('m-cite', 'Top 10:2025, Introduction: Methodology', { x: 5600, y: 460, width: 1800, height: 44 }, { fontFamily: MONO, fontSize: 40, foregroundColor: SOFT, backgroundColor: '#0b2e22' }),
    label('m-also', 'Each risk card shows the 2025 code, what goes wrong, the first thing to do, and one fact from the 2025 text.', { x: 5600, y: 560, width: 1800, height: 160 }, { fontSize: 38, foregroundColor: SOFT, backgroundColor: '#0b2e22' }),
  )
  // What moved since 2021.
  out.push(
    kicker('mv-kicker', 'What moved since 2021', { x: 8200, y: -1130, width: 2600, height: 60 }),
    label('mv-2021', '2021', { x: 8200, y: -1030, width: 1000, height: 110 }, { fontFamily: SLAB, fontWeight: 900, fontSize: 96, foregroundColor: SOFT }),
    label('mv-2025', '2025', { x: 9900, y: -1030, width: 1100, height: 110 }, { fontFamily: SLAB, fontWeight: 900, fontSize: 96, foregroundColor: GOLD }),
  )
  MOVES_2021.forEach((m, k) => {
    out.push(...boxed(`old-${low(m.code)}`, `${m.code} ${m.name}`, { x: 8200, y: -870 + k * 150, width: 1000, height: 120 }, { backgroundColor: '#163f31', borderColor: '#2c5a48', borderWidth: 2, pad: 28, words: { foregroundColor: SOFT, fontFamily: BODY, fontSize: 34 } }))
  })
  RISKS.forEach((r, k) => {
    out.push(
      note(`new-${low(r.code)}`, '', { x: 9900, y: -870 + k * 150, width: 1100, height: 120 }, { backgroundColor: CREAM, borderColor: PHASES[r.phase].color, borderWidth: 6 }, 'roundedrectangle'),
      label(`new-${low(r.code)}-name`, `${r.code} ${r.name}`, { x: 9930, y: -860 + k * 150, width: 1040, height: 56 }, { fontSize: 38, fontWeight: 700, foregroundColor: INK, backgroundColor: CREAM }),
      label(`new-${low(r.code)}-moved`, MOVED_NOTE[r.code], { x: 9930, y: -808 + k * 150, width: 1040, height: 46 }, { fontFamily: MONO, fontSize: 34, foregroundColor: r.code === 'A10' || r.code === 'A03' ? '#b35a0c' : MUTED, backgroundColor: CREAM }),
    )
  })
  out.push(label('mv-cite', 'Top 10:2025, Introduction: What’s changed in the Top 10 for 2025', { x: 8200, y: 650, width: 2800, height: 50 }, { fontFamily: MONO, fontSize: 36, foregroundColor: SOFT }))
  // The deal: A01 to A10.
  RISKS.forEach((r, k) => out.push(...riskCard(r, k)))
  // The regroup: design, build, run (our grouping).
  const RG = { x: 5700, y: 2300 }
  out.push(
    kicker('rg-kicker', 'Pull back: where each risk is mostly decided', { x: RG.x, y: RG.y - 20, width: 3400, height: 60 }),
    label('rg-head', 'Design. Build. Run.', { x: RG.x, y: RG.y + 60, width: 3400, height: 170 }, { fontFamily: SLAB, fontWeight: 900, fontSize: 140 }),
  )
  Object.entries(PHASES).forEach(([key, phase], col) => {
    const x = RG.x + col * 1160
    const list = RISKS.filter((r) => r.phase === key)
    out.push(
      note(`rg-${key}`, '', { x, y: RG.y + 300, width: 1080, height: 120 }, { backgroundColor: phase.color }, 'roundedrectangle'),
      label(`rg-${key}-name`, phase.name, { x: x + 40, y: RG.y + 320, width: 1000, height: 80 }, { fontFamily: SLAB, fontWeight: 900, fontSize: 64, foregroundColor: '#ffffff', backgroundColor: phase.color, textYAlign: 'middle' }),
    )
    list.forEach((r, k) => {
      out.push(...boxed(`rg-${key}-${low(r.code)}`, `${r.code}  ${r.name}`, { x, y: RG.y + 460 + k * 190, width: 1080, height: 160 }, { backgroundColor: CREAM, borderColor: phase.color, borderWidth: 8, pad: 40, words: { foregroundColor: INK, fontFamily: BODY, fontWeight: 700, fontSize: 40 } }))
    })
  })
  out.push(label('rg-says', 'Our grouping, not part of the Top 10: most risks touch all three. Use it to decide who owns the first fix.', { x: RG.x, y: RG.y + 1480, width: 3400, height: 120 }, { fontSize: 42, foregroundColor: SOFT }))
  // The CC BY-SA notice, and the next decks.
  const CITE = { x: 9600, y: 2300, width: 1400, height: 1180 }
  out.push(
    note('cite-card', '', CITE, { backgroundColor: CREAM, borderColor: GOLD, borderWidth: 10 }, 'roundedrectangle'),
    onCard('cite-kicker', 'Source and license', { x: CITE.x + 60, y: CITE.y + 46, width: 1200, height: 50 }, { fontFamily: MONO, fontSize: 36, foregroundColor: '#8a6a12', textTransform: 'uppercase', letterSpacing: 0.12 }),
    onCard('cite-text', P4_ATTRIBUTION, { x: CITE.x + 60, y: CITE.y + 116, width: 1280, height: 560 }, { fontSize: 40 }),
    onCard('cite-license', `CC BY-SA 4.0: ${P4_LICENSE_URL.replace('https://', '')}. Copy, share and adapt this slate; adaptations stay CC BY-SA 4.0.`, { x: CITE.x + 60, y: CITE.y + 690, width: 1280, height: 130 }, { fontSize: 40, fontWeight: 700 }),
    onCard('cite-standard', 'Not affiliated with or endorsed by the OWASP Foundation. Cards, icons and the design, build and run grouping are drawn by Slatebox; no logo or figure from the source is used. Some icons from Noun Project (public domain), credited as each step shows them.', { x: CITE.x + 60, y: CITE.y + 840, width: 1280, height: 300 }, { fontSize: 36, foregroundColor: MUTED }),
  )
  const NEXT = { x: 9600, y: 3700 }
  out.push(
    note('next-card', '', { x: NEXT.x, y: NEXT.y, width: 1400, height: 820 }, { backgroundColor: '#0b2e22', borderColor: GOLD, borderWidth: 4 }, 'roundedrectangle'),
    label('next-kicker', 'Next in the library', { x: NEXT.x + 60, y: NEXT.y + 50, width: 1200, height: 50 }, { fontFamily: MONO, fontSize: 38, foregroundColor: GOLD, textTransform: 'uppercase', letterSpacing: 0.12, backgroundColor: '#0b2e22' }),
    label('next-1', 'How a breach happens: the Lapsus$ story', { x: NEXT.x + 60, y: NEXT.y + 140, width: 1280, height: 70 }, { fontFamily: SLAB, fontWeight: 800, fontSize: 56, backgroundColor: '#0b2e22' }),
    label('next-2', 'NIST CSF 2.0 in 10 minutes', { x: NEXT.x + 60, y: NEXT.y + 240, width: 1280, height: 70 }, { fontFamily: SLAB, fontWeight: 800, fontSize: 56, backgroundColor: '#0b2e22' }),
    label('next-3', 'Make it yours: copy the presentation, deal the cards into your own threat model, and mark the ones you own.', { x: NEXT.x + 60, y: NEXT.y + 380, width: 1280, height: 380 }, { fontSize: 46, foregroundColor: SOFT, backgroundColor: '#0b2e22' }),
  )
  // The moves drawn as chalk lines (2021 → 2025); SSRF's line is dashed (rolled into A01).
  MOVES_2021.forEach((m) => out.push(line(`old-${low(m.code)}`, `new-${low(m.to)}`, { lineColor: m.code === 'A10' ? GOLD : CHALK, lineWidth: 4, showChildArrow: true, ...(m.code === 'A10' && { lineDash: 'dashed' }) })))
  return out
}

const NEW_ROWS = RISKS.map((r) => `new-${low(r.code)}`)
const moved = RISKS.flatMap((r) => [`new-${low(r.code)}`, `new-${low(r.code)}-name`, `new-${low(r.code)}-moved`])
// focus: what the camera frames instead of the whole card (a push into its face: what goes wrong and the first fix)
const deal = (risk, k, { move = 'pan', reason = 'follow', roll = 0, deep = false, focus = null } = {}) => ({
  id: `deal-${low(risk.code)}`, move, reason, focus: focus || [low(risk.code)], lit: cardIds(risk.code), own: faceIds(risk.code), roll, ...(deep && { deep: true }), fill: 0.9,
  kicker: `${risk.code} · ${risk.name}`, narrative: `${risk.code}, ${risk.name}. ${risk.what}`, phoneFocus: [low(risk.code)],
})

// As a presentation (told.mjs): one card in the hand at a time. Beside it: what to do, and where the risk stood in 2021 on a ladder of ten,
// so the climb or the fall is seen.
const DO = {
  A01: 'Check access on the server. Deny by default.', A02: 'Harden by script. Ship a minimal platform.', A03: 'Know every dependency. Two people promote code.', A04: 'Encrypt in transit and at rest. Rotate keys.', A05: 'Keep data apart from commands.',
  A06: 'Threat model the critical flows.', A07: 'Multi-factor sign-in. No default passwords.', A08: 'Verify signatures. Pull from trusted places.', A09: 'Log with context. Alert on it.', A10: 'Fail closed. Roll back everything.',
}
const CAME = { A01: 1, A02: 5, A03: 6, A04: 2, A05: 3, A06: 4, A07: 7, A08: 8, A09: 9, A10: 0 }
const SAID = { A01: 'Still first', A02: 'Up from 5th', A03: 'Wider, up from 6th', A04: 'Down from 2nd', A05: 'Down from 3rd', A06: 'Down from 4th', A07: 'Still 7th', A08: 'Still 8th', A09: 'Still 9th', A10: 'New in 2025' }
function telling() {
  const b = board({ paper: FELT, ink: CHALK, muted: SOFT, display: SLAB, body: BODY, mono: MONO }).at(0, 7200)
  const face = (r, turn = 0) => { const { color } = PHASES[r.phase]; return b.over([b.shape('roundedrectangle', 860, 1060, { fill: CREAM, style: { borderColor: color, borderWidth: 16, elevation: 'e4', rotationAngle: turn } }), { ...b.t(r.code, 170, { w: 700, color, on: CREAM }), x: 80, y: 60 }, { ...b.icon(r.icon, 260, color), x: 80, y: 330 }, { ...b.t(r.name, r.name.length > 34 || /\S{15}/.test(r.name) ? 72 : 88, { w: 740, color: INK, on: CREAM }), x: 80, y: 660 }], { w: 860, h: 1060 }) }
  // the ladder: ten places, the one it came from outlined, the one it holds filled
  const ladder = (now, was, color) => b.over(Array.from({ length: 10 }, (_, i) => { const n = i + 1, here = n === now, from = n === was && was !== now; return { ...b.shape('roundedrectangle', 84, here ? 200 : 110, { fill: here ? color : from ? FELT : '#1a4a39', style: from ? { borderColor: GOLD, borderWidth: 8, borderStyle: 'dashed' } : {} }), x: i * 101, y: here ? 0 : 90 } }), { w: 1000, h: 200 })
  b.place('cover', { l: [b.small('OWASP® Top 10:2025, condensed'), b.t('Ten ways web apps break', 200)], r: [b.over(RISKS.slice(0, 5).map((r, k) => ({ ...b.shape('roundedrectangle', 430, 600, { fill: CREAM, words: r.code, style: { foregroundColor: PHASES[r.phase].color, fontFamily: SLAB, fontWeight: 800, fontSize: 130, borderColor: PHASES[r.phase].color, borderWidth: 12, elevation: 'e3', rotationAngle: (k - 2) * 7, textXAlign: 'middle', textYAlign: 'middle' } }), x: 30 + k * 130, y: 60 + Math.abs(k - 2) * 40 })), { w: 1000, h: 800 })], steps: [{ id: 'hand', move: 'zoom', reason: 'context', kicker: 'The hand', say: 'Ten risk cards, the 2025 edition of the best-known list of web application security risks.' }] })
  b.place('how', { side: 'r', l: [b.t('2.8 million', 190, { color: GOLD, gap: 10 }), b.t('applications tested', 80)], r: [b.row(Array.from({ length: 8 }, () => b.shape('roundedrectangle', 100, 140, { fill: CREAM })), { gap: 28, after: 24 }), b.t('Eight risks come from the data', 64, { gap: 80 }), b.row([1, 2].map(() => b.shape('roundedrectangle', 100, 140, { fill: GOLD })), { gap: 28, after: 24 }), b.t('Two from asking practitioners', 64)], steps: [{ id: 'method', move: 'pan', reason: 'context', kicker: 'How it is built', say: 'Eight categories come from test data on over 2.8 million applications; two are promoted by a survey of practitioners.' }] })
  RISKS.forEach((r, k) => { const { color } = PHASES[r.phase], here = k + 1; b.place(`card-${here}`, {
    side: k % 2 ? 'r' : 'l', l: [face(r, k % 2 ? 2 : -2)], r: [b.t(DO[r.code], 118, { gap: 110 }), ladder(here, CAME[r.code], color), b.t(SAID[r.code], 58, { color: here < CAME[r.code] || !CAME[r.code] ? GOLD : SOFT })],
    steps: [{ id: low(r.code), move: k % 3 === 1 ? 'zoom' : 'pan', reason: 'follow', roll: [0, 2, 0, 0, -2, 0, 0, 2, 0, 0][k], kicker: `${r.code} ${r.name}`, say: r.what }],
  }) })
  const pile = (key) => { const { name, color } = PHASES[key], held = RISKS.filter((r) => r.phase === key); return [b.t(name, 84, { color: key === 'design' ? '#b79be6' : key === 'run' ? '#4cc9ba' : color, gap: 10 }), b.row(held.map((r) => b.shape('roundedrectangle', 176, 210, { fill: CREAM, words: r.code, style: { foregroundColor: color, fontFamily: SLAB, fontWeight: 800, fontSize: 70, borderColor: color, borderWidth: 8, textXAlign: 'middle', textYAlign: 'middle' } })), { gap: 20, after: 50 })] }
  b.place('piles', { l: [b.t('Half are decided while you build', 170), b.small('Our grouping', { gap: 0 })], r: ['design', 'build', 'run'].flatMap(pile), steps: [{ id: 'regroup', move: 'pull', reason: 'connect', kicker: 'Design, build, run', say: 'The ten regroup by where each is mostly decided. Our grouping, not part of the list.' }] })
  b.close('license', 'Which one will you check first?', 'Adapted from the OWASP® Top 10:2025. CC BY-SA 4.0, like this presentation. Not endorsed by OWASP.', { id: 'citation', move: 'pan' })
  return [b, ['hand', 'method', ...RISKS.map((r) => low(r.code)), 'regroup', 'citation']]
}

export const P4_TOP10 = Object.freeze({
  build: told(() => P4_TOP10, telling),
  slug: 'web-app-security-risks-2025',
  title: 'Top 10 web app security risks of 2025, at a glance',
  license: P4_LICENSE,
  summary: 'The OWASP® Top 10:2025 as a hand of ten cards: what goes wrong, the first fix, and what moved since 2021. CC BY-SA 4.0.',
  description: 'A 12-minute card table for engineering onboarding and audits: how the 2025 list is built, what moved since 2021, and A01 to A10 one card at a time, each with what goes wrong and the first thing to do. Adapted from the OWASP® Top 10:2025 (OWASP Top 10 Team, The OWASP® Foundation); not affiliated with or endorsed by OWASP. This presentation is licensed CC BY-SA 4.0: copy and adapt it, and your adaptation stays CC BY-SA 4.0.',
  topic: 'security',
  tags: Object.freeze(['security', 'engineering', 'application security', 'secure coding']),
  minutes: 12,
  background: { color: FELT, glows: [{ x: 2490, y: 600, radius: 2200, color: '#2f7d5c', opacity: 0.35 }, { x: 2490, y: 3000, radius: 2600, color: '#2f7d5c', opacity: 0.22 }, { x: 9000, y: 0, radius: 1800, color: GOLD, opacity: 0.06 }], grain: { opacity: 0.07 } },
  motionStyle: 'editorial',
  ops,
  steps: Object.freeze([
    { id: 'hand', move: 'overview', reason: 'context', focus: ['t-kicker', 't-title', 't-sub', ...HAND_IDS], fill: 0.9, kicker: 'The hand', narrative: 'Ten risk cards, the 2025 edition of the best-known list of web application security risks.', phoneFocus: ['t-title', 'hand-a05', 'hand-a06'] },
    { id: 'method', move: 'pan', reason: 'context', focus: ['m-panel'], lit: ['m-panel', 'm-kicker', 'm-head', 'm-1-n', 'm-1-text', 'm-2-n', 'm-2-text', 'm-3-n', 'm-3-text', 'm-quote', 'm-cite', 'm-also'], own: ['m-2-n', 'm-2-text', 'm-3-n', 'm-3-text', 'm-quote', 'm-cite'], fill: 0.9, kicker: 'How it is built', narrative: 'Eight categories come from test data on over 2.8 million applications; two are promoted by a survey of practitioners.', phoneFocus: ['m-1-text', 'm-2-text'] },
    { id: 'moved', move: 'pan', reason: 'compare', focus: ['mv-2021', 'mv-2025', ...MOVES_2021.map((m) => `old-${low(m.code)}`), ...NEW_ROWS, 'mv-cite'], lit: ['mv-kicker', 'mv-2021', 'mv-2025', ...MOVES_2021.map((m) => `old-${low(m.code)}`), ...moved, 'mv-cite'], own: RISKS.map((r) => `new-${low(r.code)}-moved`), roll: 2, fill: 0.9, kicker: 'Since 2021', narrative: 'Misconfiguration climbs to #2, supply chain failures arrive at #3, and exceptional conditions is new at #10.', phoneFocus: ['mv-2025', ...NEW_ROWS] },
    deal(RISKS[0], 0, { move: 'push', reason: 'detail', deep: true }),
    deal(RISKS[1], 1),
    deal(RISKS[2], 2, { move: 'zoom', reason: 'detail', roll: -3 }),
    deal(RISKS[3], 3),
    deal(RISKS[4], 4, { roll: 2 }),
    deal(RISKS[5], 5, { move: 'zoom', reason: 'connect' }),
    deal(RISKS[6], 6),
    deal(RISKS[7], 7, { move: 'push', reason: 'detail', roll: -2, deep: true, focus: ['-what-k', '-what', '-fix-k', '-fix'].map((part) => `${low(RISKS[7].code)}${part}`) }),
    deal(RISKS[8], 8),
    deal(RISKS[9], 9, { move: 'push', reason: 'detail' }),
    { id: 'regroup', move: 'pull', reason: 'connect', focus: ['rg-kicker', 'rg-head', 'rg-design', 'rg-run', 'rg-says'], lit: ['rg-kicker', 'rg-head', 'rg-says', ...Object.keys(PHASES).flatMap((key) => [`rg-${key}`, `rg-${key}-name`, ...RISKS.filter((r) => r.phase === key).map((r) => `rg-${key}-${low(r.code)}`)])], fill: 0.92, kicker: 'Design, build, run', narrative: 'Pull back: the ten regroup by where each is mostly decided. Our grouping, not part of the list.', phoneFocus: ['rg-design', 'rg-design-a06', 'rg-design-a01'] },
    { id: 'citation', move: 'push', reason: 'detail', focus: ['cite-card'], lit: ['cite-card', 'cite-kicker', 'cite-text', 'cite-license', 'cite-standard'], fill: 0.9, kicker: 'CC BY-SA 4.0', narrative: 'Adapted from the OWASP® Top 10:2025, licensed CC BY-SA 4.0; this presentation is too. Not affiliated with or endorsed by OWASP.', phoneFocus: ['cite-text'] },
    { id: 'next', move: 'pan', reason: 'arrive', focus: ['next-card'], lit: ['next-card', 'next-kicker', 'next-1', 'next-2', 'next-3'], fill: 0.88, kicker: 'Next', narrative: 'Next: how a breach actually happens, and the framework that ties the fixes together.', phoneFocus: ['next-1', 'next-3'] },
  ]),
  attribution: Object.freeze({
    text: P4_ATTRIBUTION,
    license: 'CC BY-SA 4.0',
    licenseUrl: P4_LICENSE_URL,
    sources: P4_SOURCES,
    licenseRead: '2026-12-05',
    readBy: 'Slatebox (catalog wave 2 build: the 2025 Introduction, About OWASP “Copyright and License”, every A01 to A10 page and the repository LICENSE, read 2026-12-05)',
    mismatches: Object.freeze(['The site footer says “Creative Commons Attribution 3.0 Unported”; the document’s “Copyright and License” section and the repository LICENSE say CC BY-SA 4.0. We follow the stricter CC BY-SA 4.0.', 'The Introduction and the category pages differ on some numbers (A01’s average incidence 3.73% vs 3.74%, A05’s CWE count 38 vs 37); the deck shows none of the disputed figures.']),
    excluded: Object.freeze(['the OWASP logo and any OWASP figure or chart (the cards, icons and grouping are ours)', 'the OWASP name in the title', 'embedded videos (none in this presentation)', 'the per-category data tables']),
  }),
})

// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// P1. How a breach happens: the Lapsus$ story (presentations plan 2026-12-05, P1). A noir thriller on one slate: a
// phone buzzing in the dark, the title, the red attack thread of six moves, why it worked, the review board's four
// recommendation areas, what a team does Monday, the citation card and the next deck.
//
// Source: Cyber Safety Review Board, "Review of the Attacks Associated with Lapsus$ and Related Threat Groups", July
// 24, 2023 (a US Government work, public domain in the US). Every fact below names the page of that report it comes
// from; third-party facts the report footnotes are paraphrased from the report's own words, never copied. Victim
// organizations are never named (the report anonymizes them). No CISA, DHS or CSRB mark is drawn.
import { icon, line, note } from './kit.mjs'
import { descent } from './p1-scene.mjs'
import { inDepth } from './scene.mjs'
import { board } from './told.mjs'

const BG = '#0a0a0d'
const RED = '#e5383b'
const CYAN = '#48cae4'
const INK = '#f1f1ee'
const MUTED = '#9a9aa5'
const CARD = '#141419'
const DISPLAY = 'Anton'
const BODY = 'Space Grotesk'
const MONO = 'IBM Plex Mono'

export const P1_SOURCE = Object.freeze({
  title: 'Review of the Attacks Associated with Lapsus$ and Related Threat Groups',
  author: 'Cyber Safety Review Board, US Department of Homeland Security',
  date: '2023-07-24',
  url: 'https://www.cisa.gov/sites/default/files/2023-08/CSRB_Lapsus%24_508c.pdf',
  license: 'public domain in the US (a work of the US Government, 17 USC 105)',
  licenseUrl: 'https://www.law.cornell.edu/uscode/text/17/105',
})

export const P1_ATTRIBUTION = "Adapted from 'Review of the Attacks Associated with Lapsus$ and Related Threat Groups', Cyber Safety Review Board, US Department of Homeland Security, July 24, 2023 (US Government work, public domain in the US). Not endorsed by CISA, DHS or the CSRB."

// The six moves of the attack thread: where each card sits, its words and the page they come from.
const MOVES = [
  { n: '01', title: 'Buy or phish the login', body: 'Initial access brokers sold valid logins. Spoofed sign-in pages collected more.', cite: 'CSRB review, pp. iv, 6, 8–9', glyph: 'key', x: 0, y: 1300 },
  { n: '02', title: 'Swap the SIM', body: 'With hijacked carrier staff accounts, they moved a victim’s number to their own SIM.', cite: 'CSRB review, p. 7', glyph: 'sim', x: 1000, y: 1750 },
  { n: '03', title: 'Wear them down', body: 'Sign-in prompt after sign-in prompt, sometimes late at night.', cite: 'CSRB review, p. 7', glyph: 'smartphone', x: 2000, y: 1300 },
  { n: '04', title: 'Call the help desk', body: 'Callers armed with answers to security questions talked support staff into resetting credentials.', cite: 'CSRB review, p. 6', glyph: 'headset', x: 3000, y: 1750 },
  { n: '05', title: 'Inside: chat, tickets, code', body: 'Inside, they read the wikis, chats and tickets teams keep, and found the keys left there.', cite: 'CSRB review, p. 9', glyph: 'chat', x: 4000, y: 1300 },
  { n: '06', title: 'Extort, loudly', body: 'Demands, some posted publicly to embarrass the target, and threats to leak what they took.', cite: 'CSRB review, pp. 1, 14', glyph: 'broadcast', x: 5000, y: 1750 },
]
const CARD_W = 640
const CARD_H = 420

function moveOps(m, k) {
  const id = `m${k + 1}`
  const { x, y } = m
  return [
    note(`${id}-card`, '', { x, y, width: CARD_W, height: CARD_H }, { backgroundColor: CARD, borderColor: RED, borderWidth: 3, elevation: 'e3', shadowColor: '#000000' }, 'roundedrectangle'),
    note(`${id}-num`, m.n, { x: x + 36, y: y + 26, width: 180, height: 120 }, { backgroundColor: CARD, foregroundColor: RED, fontFamily: DISPLAY, fontSize: 96, textXAlign: 'left', opacity: 0 }),
    icon(`${id}-icon`, m.glyph, { x: x + CARD_W - 150, y: y + 40 }, { size: 100, color: INK }),
    note(`${id}-title`, m.title, { x: x + 36, y: y + 150, width: CARD_W - 72, height: 76 }, { backgroundColor: CARD, foregroundColor: INK, fontFamily: DISPLAY, fontSize: 40, textXAlign: 'left', textTransform: 'uppercase', opacity: 0 }),
    note(`${id}-body`, m.body, { x: x + 36, y: y + 230, width: CARD_W - 72, height: 120 }, { backgroundColor: CARD, foregroundColor: INK, fontFamily: BODY, fontSize: 25, textXAlign: 'left', textYAlign: 'top', opacity: 0 }),
    note(`${id}-cite`, m.cite, { x: x + 36, y: y + CARD_H - 56, width: CARD_W - 72, height: 32 }, { backgroundColor: CARD, foregroundColor: MUTED, fontFamily: MONO, fontSize: 17, textXAlign: 'left', opacity: 0 }),
  ]
}

/** A fact on a card: the card, its words inset, and the page it comes from. */
function factCard(id, text, source, { x, y }) {
  return [
    note(id, '', { x, y, width: 460, height: 330 }, { backgroundColor: CARD, borderColor: CYAN, borderWidth: 2 }, 'roundedrectangle'),
    note(`${id}-text`, text, { x: x + 32, y: y + 30, width: 396, height: 220 }, { backgroundColor: CARD, opacity: 0, foregroundColor: INK, fontFamily: BODY, fontSize: 28, textXAlign: 'left', textYAlign: 'top' }),
    note(`${id}-cite`, source, { x: x + 32, y: y + 270, width: 396, height: 32 }, { backgroundColor: CARD, opacity: 0, foregroundColor: MUTED, fontFamily: MONO, fontSize: 17, textXAlign: 'left' }),
  ]
}

const label = (id, text, box, style = {}) => note(id, text, box, { backgroundColor: BG, opacity: 0, foregroundColor: INK, fontFamily: BODY, fontSize: 26, textXAlign: 'left', textYAlign: 'top', ...style })

function ops() {
  const out = []
  // 1. Cold open: a phone in the dark, a prompt on it, the room lit red.
  out.push(
    icon('cold-phone', 'smartphone', { x: 160, y: 150 }, { size: 560, color: '#22222b', glow: { color: RED, radius: 40, opacity: 0.35 } }),
    note('cold-prompt', 'Approve sign-in request?', { x: 200, y: 330, width: 293, height: 120 }, { backgroundColor: INK, foregroundColor: BG, fontFamily: BODY, fontWeight: 700, fontSize: 24 }, 'roundedrectangle'),
    note('cold-deny', 'Deny', { x: 200, y: 470, width: 138, height: 60 }, { backgroundColor: '#2e2e38', foregroundColor: INK, fontFamily: BODY, fontWeight: 600, fontSize: 22 }, 'roundedrectangle'),
    note('cold-approve', 'Approve', { x: 355, y: 470, width: 138, height: 60 }, { backgroundColor: RED, foregroundColor: INK, fontFamily: BODY, fontWeight: 700, fontSize: 22 }, 'roundedrectangle'),
    icon('cold-buzz', 'broadcast', { x: 470, y: 90 }, { size: 130, color: RED }),
    label('cold-line', 'Again.\nAnd again.\nAnd again.', { x: 800, y: 210, width: 620, height: 330 }, { fontFamily: DISPLAY, fontSize: 84, textTransform: 'uppercase' }),
    label('cold-fact', 'Attackers flooded employees with sign-in prompts, sometimes late at night, until someone approved one.', { x: 800, y: 560, width: 620, height: 110 }, { fontSize: 25, foregroundColor: MUTED }),
    label('cold-cite', 'CSRB review, p. 7', { x: 800, y: 680, width: 400, height: 32 }, { fontFamily: MONO, fontSize: 17, foregroundColor: MUTED }),
  )
  // 2. The title, with the line it stands on.
  out.push(
    label('title-kicker', 'How a breach happens · the Lapsus$ story', { x: 1800, y: 150, width: 1400, height: 46 }, { fontFamily: MONO, fontSize: 26, foregroundColor: RED, textTransform: 'uppercase', letterSpacing: 0.12 }),
    label('title-main', 'No zero-days\nrequired.', { x: 1800, y: 210, width: 1200, height: 420 }, { fontFamily: DISPLAY, fontSize: 176, textTransform: 'uppercase', lineHeight: 0.95 }),
    icon('title-quote-mark', 'quote', { x: 1800, y: 690 }, { size: 80, color: RED }),
    label('title-quote', '“Security researchers observed no use of novel or ‘zero-day’ vulnerabilities.”', { x: 1910, y: 680, width: 1100, height: 120 }, { fontSize: 40, fontStyle: 'italic' }),
    label('title-quote-by', 'Cyber Safety Review Board, Lapsus$ review, p. 8', { x: 1910, y: 812, width: 900, height: 34 }, { fontFamily: MONO, fontSize: 18, foregroundColor: MUTED }),
  )
  // 3. The thread: six moves.
  MOVES.forEach((m, k) => out.push(...moveOps(m, k)))
  out.push(
    label('m2-number', '$20,000 a week', { x: 1000, y: 2230, width: 900, height: 140 }, { fontFamily: DISPLAY, fontSize: 112, foregroundColor: RED, textTransform: 'uppercase' }),
    label('m2-number-says', 'The most the group’s ads offered for access at carriers, to run SIM swaps.', { x: 1000, y: 2380, width: 760, height: 80 }, { fontSize: 25, foregroundColor: INK }),
    label('m2-number-cite', 'CSRB review, p. 8', { x: 1000, y: 2465, width: 400, height: 32 }, { fontFamily: MONO, fontSize: 17, foregroundColor: MUTED }),
    icon('m3-quote-mark', 'quote', { x: 2000, y: 1125 }, { size: 70, color: RED }),
    label('m3-quote', '“…until they said yes.”', { x: 2090, y: 1100, width: 620, height: 100 }, { fontFamily: DISPLAY, fontSize: 64, textTransform: 'uppercase' }),
    label('m3-quote-by', 'CSRB review, p. 7, on MFA fatigue', { x: 2090, y: 1205, width: 600, height: 32 }, { fontFamily: MONO, fontSize: 17, foregroundColor: MUTED }),
    label('m4-note', 'In a few cases they posed as the help desk in chat and urged employees to approve the prompts.', { x: 3000, y: 2210, width: 640, height: 110 }, { fontSize: 25, foregroundColor: INK }),
    label('m4-note-cite', 'CSRB review, p. 7', { x: 3000, y: 2325, width: 400, height: 32 }, { fontFamily: MONO, fontSize: 17, foregroundColor: MUTED }),
    note('m5-tag1', 'Admin passwords in a spreadsheet', { x: 4000, y: 1120, width: 300, height: 110 }, { backgroundColor: '#1f1f27', foregroundColor: INK, fontFamily: MONO, fontSize: 19, borderColor: RED, borderWidth: 1, borderStyle: 'dashed' }, 'roundedrectangle'),
    note('m5-tag2', 'Cloud access keys in a chat', { x: 4330, y: 1120, width: 300, height: 110 }, { backgroundColor: '#1f1f27', foregroundColor: INK, fontFamily: MONO, fontSize: 19, borderColor: RED, borderWidth: 1, borderStyle: 'dashed' }, 'roundedrectangle'),
    note('m5-tag3', 'Privileged credentials inside a script', { x: 4660, y: 1120, width: 300, height: 110 }, { backgroundColor: '#1f1f27', foregroundColor: INK, fontFamily: MONO, fontSize: 19, borderColor: RED, borderWidth: 1, borderStyle: 'dashed' }, 'roundedrectangle'),
    label('m5-tags-cite', 'Examples the board lists, CSRB review, p. 9', { x: 4000, y: 1240, width: 700, height: 32 }, { fontFamily: MONO, fontSize: 17, foregroundColor: MUTED }),
    label('m6-fbi', 'Did anyone pay? The FBI found no evidence anyone did, but has not ruled it out. Other experts saw some pay.', { x: 5000, y: 2210, width: 660, height: 120 }, { fontSize: 25, foregroundColor: INK }),
    label('m6-fbi-cite', 'CSRB review, p. 14', { x: 5000, y: 2340, width: 400, height: 32 }, { fontFamily: MONO, fontSize: 17, foregroundColor: MUTED }),
  )
  // 4. Why it worked.
  out.push(
    label('why-kicker', 'Why it worked', { x: 6200, y: 1150, width: 1400, height: 44 }, { fontFamily: MONO, fontSize: 26, foregroundColor: CYAN, textTransform: 'uppercase', letterSpacing: 0.12 }),
    label('why-head', 'Identity is the perimeter.', { x: 6200, y: 1200, width: 1500, height: 170 }, { fontFamily: DISPLAY, fontSize: 112, textTransform: 'uppercase' }),
    ...factCard('why-mfa', 'The board found the MFA in wide use today “not sufficient for most organizations or consumers.”', 'CSRB review, p. iv', { x: 6200, y: 1420 }),
    ...factCard('why-crew', 'Eight to ten known members as of April 2022, based mainly in the UK and Brazil.', 'CSRB review, p. 1', { x: 6720, y: 1420 }),
    ...factCard('why-young', 'Some of the perpetrators were teenagers.', 'CSRB review, p. v', { x: 7240, y: 1420 }),
    label('why-close', 'No novel exploits. They went through people, phones and processes, again and again.', { x: 6200, y: 1800, width: 1500, height: 110 }, { fontSize: 30, foregroundColor: MUTED }),
  )
  // 5. The board's four recommendation areas.
  const PILLARS = [
    { id: 'p31', n: '3.1', head: 'Identity and access', body: 'Move toward a passwordless world. Require phishing-resistant MFA for sensitive actions.', cite: 'pp. 32–34' },
    { id: 'p32', n: '3.2', head: 'Telecoms and resellers', body: 'Let customers lock their accounts against SIM swaps. Treat a swap as a highly privileged action.', cite: 'p. 34' },
    { id: 'p33', n: '3.3', head: 'Resilience and outsourcers', body: 'Plan for disruptive intrusions, and hold outsourcers to standards similar to your own.', cite: 'pp. v, 37' },
    { id: 'p34', n: '3.4', head: 'Law enforcement and young offenders', body: 'Fund programs that steer young people away from cybercrime. Report attacks quickly.', cite: 'pp. v, 41' },
  ]
  out.push(label('pillars-head', 'The board’s four recommendation areas', { x: 0, y: 2700, width: 3000, height: 100 }, { fontFamily: DISPLAY, fontSize: 64, textTransform: 'uppercase' }))
  PILLARS.forEach((p, k) => {
    const x = (k % 2) * 1560
    const y = 2840 + Math.floor(k / 2) * 600
    out.push(
      note(`${p.id}-col`, '', { x, y, width: 1500, height: 540 }, { backgroundColor: CARD, borderColor: CYAN, borderWidth: 2 }, 'roundedrectangle'),
      label(`${p.id}-n`, p.n, { x: x + 48, y: y + 30, width: 300, height: 130 }, { fontFamily: DISPLAY, fontSize: 112, foregroundColor: CYAN, backgroundColor: CARD }),
      label(`${p.id}-head`, p.head, { x: x + 360, y: y + 60, width: 1100, height: 90 }, { fontFamily: DISPLAY, fontSize: 56, textTransform: 'uppercase', backgroundColor: CARD }),
      label(`${p.id}-body`, p.body, { x: x + 48, y: y + 190, width: 1400, height: 240 }, { fontSize: 44, backgroundColor: CARD }),
      label(`${p.id}-cite`, `CSRB review, ${p.cite}`, { x: x + 48, y: y + 470, width: 700, height: 34 }, { fontFamily: MONO, fontSize: 22, foregroundColor: MUTED, backgroundColor: CARD }),
    )
  })
  // 6. Monday: the notes a presenter copies onto their own slate.
  const MONDAY = [
    { text: 'Move off SMS and voice codes to phishing-resistant MFA.', cite: 'p. v' },
    { text: 'Ask for a phishing-resistant check before sensitive actions, like raising privileges.', cite: 'p. 34' },
    { text: 'Help desk: answers to security questions are not proof. Attackers gathered them first.', cite: 'p. 6' },
    { text: 'Admins’ phones: turn on the carrier’s SIM-swap lock where it is offered.', cite: 'p. 34' },
    { text: 'Set up an out-of-band channel for incident response before you need it.', cite: 'pp. iv, 17' },
    { text: 'Train people on social engineering often, possibly monthly, in plain words.', cite: 'p. 34' },
  ]
  out.push(label('monday-head', 'What your team does Monday', { x: 4400, y: 2700, width: 3200, height: 90 }, { fontFamily: DISPLAY, fontSize: 64, textTransform: 'uppercase', foregroundColor: CYAN }))
  MONDAY.forEach((m, k) => {
    const x = 4400 + (k % 3) * 1080
    const y = 2820 + Math.floor(k / 3) * 380
    out.push(
      note(`monday-${k + 1}`, '', { x, y, width: 1000, height: 330 }, { backgroundColor: '#e8f7fb', groupId: 'monday', elevation: 'e2' }, 'roundedrectangle'),
      note(`monday-${k + 1}-text`, m.text, { x: x + 40, y: y + 34, width: 920, height: 210 }, { backgroundColor: '#e8f7fb', opacity: 0, foregroundColor: BG, fontFamily: BODY, fontWeight: 600, fontSize: 40, textXAlign: 'left', textYAlign: 'top', groupId: 'monday' }),
      note(`monday-${k + 1}-cite`, `CSRB review, ${m.cite}`, { x: x + 40, y: y + 270, width: 600, height: 34 }, { backgroundColor: '#e8f7fb', opacity: 0, foregroundColor: '#4a5563', fontFamily: MONO, fontSize: 20, textXAlign: 'left', groupId: 'monday' }),
    )
  })
  // 7. The citation card, and the next deck.
  out.push(
    note('cite-card', '', { x: 0, y: 4100, width: 1300, height: 730 }, { backgroundColor: '#15171f', borderColor: '#5a6b85', borderWidth: 2 }, 'roundedrectangle'),
    label('cite-kicker', 'Source', { x: 60, y: 4140, width: 600, height: 40 }, { fontFamily: MONO, fontSize: 22, foregroundColor: '#8fa3c0', textTransform: 'uppercase', letterSpacing: 0.12, backgroundColor: '#15171f' }),
    label('cite-text', P1_ATTRIBUTION, { x: 60, y: 4200, width: 1180, height: 320 }, { fontSize: 40, backgroundColor: '#15171f' }),
    label('cite-url', P1_SOURCE.url, { x: 60, y: 4530, width: 1180, height: 44 }, { fontFamily: MONO, fontSize: 22, foregroundColor: CYAN, backgroundColor: '#15171f' }),
    label('cite-standard', 'Not affiliated with or endorsed by the Cyber Safety Review Board, CISA or DHS. Facts the report footnotes to others are in our own words. Victims are not named.', { x: 60, y: 4590, width: 1180, height: 110 }, { fontSize: 26, foregroundColor: MUTED, backgroundColor: '#15171f' }),
    label('cite-icons', 'Some icons from Noun Project (public domain, credited as each step shows them). Drawn by Slatebox, shared under CC BY 4.0.', { x: 60, y: 4710, width: 1180, height: 80 }, { fontSize: 24, foregroundColor: MUTED, backgroundColor: '#15171f' }),
    label('next-kicker', 'Next', { x: 1700, y: 4140, width: 600, height: 44 }, { fontFamily: MONO, fontSize: 26, foregroundColor: RED, textTransform: 'uppercase', letterSpacing: 0.12 }),
    label('next-deck', 'Passkeys explained: the end of phishable passwords', { x: 1700, y: 4200, width: 1700, height: 260 }, { fontFamily: DISPLAY, fontSize: 92, textTransform: 'uppercase' }),
    icon('next-key', 'key', { x: 3500, y: 4260 }, { size: 260, color: CYAN }),
    label('next-then', 'Then: NIST CSF 2.0 in 10 minutes · the Security awareness course in the library', { x: 1700, y: 4490, width: 2000, height: 60 }, { fontSize: 30, foregroundColor: MUTED }),
  )
  // The red thread between the moves (lines last: plansOf puts them after the notes).
  for (let k = 1; k < MOVES.length; k += 1) out.push(line(`m${k}-card`, `m${k + 1}-card`, { lineColor: RED, lineWidth: 7 }))
  out.push(line('why-mfa', 'why-crew', { lineColor: CYAN, lineWidth: 2, showChildArrow: false, lineDash: 'dashed' }))
  return out
}

const moveIds = (k) => ['card', 'num', 'icon', 'title', 'body', 'cite'].map((part) => `m${k}-${part}`)
const THREAD = [1, 2, 3, 4, 5, 6].flatMap(moveIds)


/** What is told before the stairs and after them (told.mjs). */
function telling() {
  const b = board({ paper: BG, ink: INK, muted: MUTED, display: DISPLAY, displayWeight: 400, body: BODY, mono: MONO }).at(0, 5200)
  const prompt = (y, last) => ({ ...b.over([b.shape('roundedrectangle', 860, 210, { fill: last ? RED : INK }), { ...b.t('Approve?', 100, { w: 700, color: last ? INK : BG, on: last ? RED : INK }), x: 60, y: 42 }], { w: 860, h: 210 }), y })
  b.place('cover', { l: [b.small('The Lapsus$ story', { color: RED }), b.t('How a breach happens', 280)], r: [b.icon('smartphone', 900, '#2c2c38')], gap: 200, steps: [{ id: 'title', move: 'zoom', reason: 'context', kicker: 'The story', say: 'Lapsus$: how a breach happens. The review board found no use of zero-day vulnerabilities.' }] })
  b.place('dark', { side: 'r', l: [b.over([0, 1, 2, 3].map((k) => ({ ...prompt(k * 170, k === 3), x: k * 45 })), { w: 1000, h: 720 })], r: [b.t('Again. And again. And again.', 210), b.small('CSRB review, p. 7')], steps: [{ id: 'cold-open', move: 'push', reason: 'detail', roll: -3, kicker: 'Cold open', say: 'A phone lights up in the dark: approve this sign-in? Then again. And again. Until someone says yes.' }] })
  b.place('because', { l: [b.t('No zero-days. Just people.', 290)], r: [b.t('“…no use of novel or ‘zero-day’ vulnerabilities.”', 84, { face: BODY, weight: 400, italic: true }), b.small('CSRB review, p. 8')], steps: [{ id: 'why', move: 'pull', reason: 'connect', kicker: 'Why it worked', say: 'No novel exploits. They went through people, phones and processes, again and again.' }] })
  b.place('monday-now', { side: 'r', l: [b.t('On Monday', 330, { color: CYAN })], r: [['key', 'Passkeys, not text codes'], ['sim', 'Lock the SIM of every admin'], ['headset', 'Answers are not proof']].map(([key, words]) => b.row([b.icon(key, 170, CYAN), b.t(words, 84, { w: 770, face: BODY, weight: 700 })], { gap: 60, after: 70 })), steps: [{ id: 'monday', move: 'pan', reason: 'arrive', kicker: 'Monday', say: 'Move off text codes, lock admins’ numbers at the carrier, and stop taking security answers as proof.' }] })
  b.close('from', 'Which of your logins would a text message open?', 'Source: Cyber Safety Review Board, July 2023. Not endorsed by CISA, DHS or the board.', { id: 'citation', move: 'pull', face: BODY, weight: 700 })
  return b
}
/** Where 3D is on: the thread goes down six terraces (p1-scene.mjs) in the place of the six cards. */
const RISEN = {
  draw: descent,
  at: { scale: 0.9, x: -3300, y: 900 },
  shift: [[['why-kicker', 'why-head', 'why-close', ...['why-mfa', 'why-crew', 'why-young'].flatMap((id) => [id, `${id}-text`, `${id}-cite`])], -6200, 0]],
  drop: [...THREAD, 'm2-number', 'm2-number-says', 'm2-number-cite', 'm3-quote-mark', 'm3-quote', 'm3-quote-by', 'm4-note', 'm4-note-cite', 'm5-tag1', 'm5-tag2', 'm5-tag3', 'm5-tags-cite', 'm6-fbi', 'm6-fbi-cite'],
  telling,
  steps: [
    { told: 'title' },
    { told: 'cold-open' },
    { scene: 'down', move: 'pan', reason: 'follow' },
    { scene: 'm1', move: 'zoom', reason: 'arrive' },
    { scene: 'm2', move: 'pan', reason: 'follow' },
    { scene: 'm3', move: 'push', reason: 'detail', deep: true },
    { scene: 'm4', move: 'pan', reason: 'follow' },
    { scene: 'm5', move: 'pan', reason: 'follow' },
    { scene: 'm6', move: 'push', reason: 'detail' },
    { told: 'why' },
    { told: 'monday' },
    { told: 'citation' },
  ],
}

export const P1_LAPSUS = Object.freeze({
  build: inDepth(() => P1_LAPSUS, RISEN),
  slug: 'lapsus-how-a-breach-happens',
  title: 'How a breach happens: the Lapsus$ story',
  summary: 'No zero-days required: SIM swaps, MFA fatigue and help-desk calls, move by move, and what your team does Monday.',
  description: 'A noir walk through the Cyber Safety Review Board’s review of the Lapsus$ attacks: how a loosely organized group, some of them teenagers, got into well-defended companies with stolen logins, SIM swaps, prompt floods and help-desk calls; why it worked; the board’s four recommendation areas; and six things a team can do on Monday. Adapted from the board’s public-domain report.',
  topic: 'security',
  tags: Object.freeze(['security', 'identity', 'mfa', 'incident']),
  minutes: 10,
  background: { color: BG, glows: [{ x: 440, y: 420, radius: 900, color: RED, opacity: 0.22 }, { x: 2500, y: 450, radius: 1100, color: CYAN, opacity: 0.06 }, { x: 6900, y: 1500, radius: 1300, color: CYAN, opacity: 0.08 }, { x: 2600, y: 1800, radius: 2400, color: RED, opacity: 0.07 }], grain: { opacity: 0.06 } },
  motionStyle: 'neon',
  ops,
  steps: Object.freeze([
    { id: 'opening', layout: 'title', move: 'overview', reason: 'context', focus: 'all', lit: 'all', fill: 0.94, kicker: '', narrative: 'Lapsus$: how a breach happens', phoneFocus: ['title-kicker', 'title-main'] },
    { id: 'cold-open', move: 'push', reason: 'detail', focus: ['cold-phone', 'cold-buzz', 'cold-line', 'cold-fact', 'cold-cite'], lit: ['cold-phone', 'cold-prompt', 'cold-deny', 'cold-approve', 'cold-buzz', 'cold-line', 'cold-fact', 'cold-cite'], own: ['cold-line', 'cold-fact', 'cold-cite'], roll: -3, deep: true, fill: 0.84, kicker: 'Cold open', narrative: 'A phone lights up in the dark: approve this sign-in? Then again. And again. That is how many of these breaches started: wearing people down.', phoneFocus: ['cold-phone', 'cold-buzz'] },
    { id: 'title', move: 'pull', reason: 'context', focus: ['title-kicker', 'title-main', 'title-quote', 'title-quote-by', 'title-quote-mark'], own: ['title-quote', 'title-quote-by', 'title-quote-mark'], fill: 0.86, kicker: 'The story', narrative: 'The review board found no use of novel or zero-day vulnerabilities. The attackers went after people and processes instead.', phoneFocus: ['title-main', 'title-quote-mark', 'title-quote', 'title-quote-by'] },
    { id: 'thread', move: 'overview', reason: 'context', focus: THREAD, lit: THREAD, fill: 0.92, kicker: 'The thread', narrative: 'Six moves, one red thread. We walk it from the first login to the extortion.', phoneFocus: moveIds(1) },
    { id: 'move-1', move: 'zoom', reason: 'arrive', focus: moveIds(1), fill: 0.8, kicker: 'Move 01', narrative: 'They bought valid logins from initial access brokers, or phished them with spoofed sign-in pages.', phoneFocus: moveIds(1) },
    { id: 'move-2', move: 'pan', reason: 'follow', focus: [...moveIds(2), 'm2-number', 'm2-number-says', 'm2-number-cite'], own: ['m2-number', 'm2-number-says', 'm2-number-cite'], fill: 0.84, roll: 2, kicker: 'Move 02', narrative: 'With a victim’s number on their own SIM, the text-message codes came to them. They even advertised for carrier insiders to do it.', phoneFocus: moveIds(2) },
    { id: 'move-3', move: 'push', reason: 'detail', focus: ['m3-quote', 'm3-quote-mark', 'm3-quote-by'], lit: [...moveIds(3), 'm3-quote', 'm3-quote-mark', 'm3-quote-by'], own: ['m3-quote', 'm3-quote-mark', 'm3-quote-by'], fill: 0.84, roll: -2, deep: true, kicker: 'Move 03', narrative: 'MFA fatigue: prompt after prompt until someone said yes.', phoneFocus: [...moveIds(3)] },
    { id: 'move-4', move: 'pull', reason: 'follow', focus: [...moveIds(4), 'm4-note', 'm4-note-cite'], own: ['m4-note', 'm4-note-cite'], fill: 0.84, roll: 2, kicker: 'Move 04', narrative: 'Answers to security questions, gathered in advance, were enough to get a reset over the phone.', phoneFocus: moveIds(4) },
    { id: 'move-5', move: 'pan', reason: 'follow', focus: [...moveIds(5), 'm5-tag1', 'm5-tag2', 'm5-tag3', 'm5-tags-cite'], own: ['m5-tag1', 'm5-tag2', 'm5-tag3', 'm5-tags-cite'], fill: 0.84, roll: -2, kicker: 'Move 05', narrative: 'Once inside, the documentation teams keep became the map, and the secrets left in it became the keys.', phoneFocus: moveIds(5) },
    { id: 'move-6', move: 'push', reason: 'detail', focus: [...moveIds(6), 'm6-fbi', 'm6-fbi-cite'], own: ['m6-fbi', 'm6-fbi-cite'], fill: 0.8, deep: true, kicker: 'Move 06', narrative: 'Then the extortion, sometimes in public. Whether anyone paid is unclear: the FBI found no evidence anyone did, though other experts saw some pay.', phoneFocus: moveIds(6) },
    { id: 'why', move: 'pull', reason: 'connect', focus: ['why-kicker', 'why-head', 'why-mfa', 'why-crew', 'why-young', 'why-close'], lit: ['why-kicker', 'why-head', 'why-close', ...['why-mfa', 'why-crew', 'why-young'].flatMap((id) => [id, `${id}-text`, `${id}-cite`])], own: ['why-mfa', 'why-mfa-text', 'why-mfa-cite', 'why-crew', 'why-crew-text', 'why-crew-cite', 'why-young', 'why-young-text', 'why-young-cite', 'why-close'], fill: 0.88, kicker: 'Why it worked', narrative: 'Every move went through identity: a login, a phone number, a prompt, a reset.', phoneFocus: ['why-mfa'] },
    { id: 'pillars', move: 'zoom', reason: 'compare', focus: ['pillars-head', 'p31-col', 'p32-col', 'p33-col', 'p34-col'], lit: ['pillars-head', ...['p31', 'p32', 'p33', 'p34'].flatMap((p) => ['col', 'n', 'head', 'body', 'cite'].map((s) => `${p}-${s}`))], fill: 0.9, kicker: 'The board’s answer', narrative: 'The board grouped its recommendations in four areas: identity, telecoms, resilience with outsourcers, and law enforcement and young offenders.', phoneFocus: ['p31-col'] },
    { id: 'monday', move: 'pan', reason: 'arrive', focus: ['monday-head', 'monday-1', 'monday-2', 'monday-3', 'monday-4', 'monday-5', 'monday-6'], lit: ['monday-head', ...[1, 2, 3, 4, 5, 6].flatMap((k) => [`monday-${k}`, `monday-${k}-text`, `monday-${k}-cite`])], fill: 0.9, roll: 0, kicker: 'Monday', narrative: 'Six things a team can start on Monday. Copy these notes onto your own slate.', phoneFocus: ['monday-1'] },
    { id: 'citation', move: 'push', reason: 'detail', focus: ['cite-card'], lit: ['cite-card', 'cite-kicker', 'cite-text', 'cite-url', 'cite-standard', 'cite-icons'], fill: 0.88, kicker: 'Source', narrative: 'Adapted from the Cyber Safety Review Board’s public-domain report. Not endorsed by CISA, DHS or the board.', phoneFocus: ['cite-text'] },
    { id: 'next', move: 'pan', reason: 'connect', focus: ['next-kicker', 'next-deck', 'next-key', 'next-then'], fill: 0.86, roll: 2, kicker: 'Next', narrative: 'The fix is the other half of the story: passkeys.', phoneFocus: ['next-deck'] },
  ]),
  attribution: Object.freeze({
    text: P1_ATTRIBUTION,
    sources: Object.freeze([P1_SOURCE]),
    licenseRead: '2026-12-05',
    readBy: 'Slatebox (verifier record in the presentations plan, 2026-12-05; report re-read for this build)',
    mismatches: Object.freeze([]),
    excluded: Object.freeze(['CISA logo, DHS seal and CSRB branding', 'the report’s figures (redrawn, not copied)', 'quoted passages from third-party sources the report footnotes', 'victim organization names']),
  }),
})

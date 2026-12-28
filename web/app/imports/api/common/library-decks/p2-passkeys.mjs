// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// P2. Passkeys explained: the end of phishable passwords (presentations plan 2026-12-05, P2). The optimistic half of
// the Lapsus$ story: why a typed secret can be phished, the key pair, the signed challenge, the look-alike site that
// never gets a signature, synced and device-bound passkeys under NIST SP 800-63B-4, recovery, rollout and a myth.
//
// Sources (each fact names its own): NIST SP 800-63B-4 (2025; not subject to copyright in the US), CISA "Implementing
// Phishing-Resistant MFA" (October 2022; public domain), and NCSC "Passkeys: what you need to know" (Crown copyright,
// Open Government Licence v3.0). passkeys.dev is linked only. Every diagram is drawn here; no NCSC picture, NIST
// figure, FIDO mark or passkey icon is used, and no vendor or agency logo appears.
import { boxed, icon, line, note } from './kit.mjs'
import { board, told } from './told.mjs'

const NAVY = '#0e1b33'
const PANEL = '#16284a'
const MINT = '#2ec4b6'
const YELLOW = '#ffc857'
const WHITE = '#f7fbff'
const MUTED = '#a7b8cc'
const RED = '#e5383b'
const ORANGE = '#f4a259'
const DISPLAY = 'Manrope'
const BODY = 'Inter'
const MONO = 'IBM Plex Mono'

export const P2_SOURCES = Object.freeze([
  { title: 'NIST SP 800-63B-4, Digital Identity Guidelines: Authentication and Authenticator Management', author: 'NIST', date: '2025-07', url: 'https://doi.org/10.6028/NIST.SP.800-63B-4', license: 'not subject to copyright in the US (a work of the US Government)', licenseUrl: 'https://www.nist.gov/oism/copyrights' },
  { title: 'Implementing Phishing-Resistant MFA (fact sheet)', author: 'CISA', date: '2022-10', url: 'https://www.cisa.gov/sites/default/files/publications/fact-sheet-implementing-phishing-resistant-mfa-508c.pdf', license: 'public domain in the US (a work of the US Government)', licenseUrl: 'https://www.law.cornell.edu/uscode/text/17/105' },
  { title: 'Passkeys: what you need to know', author: 'National Cyber Security Centre (UK)', accessed: '2026-12-05', url: 'https://www.ncsc.gov.uk/passkeys', license: 'Open Government Licence v3.0', licenseUrl: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/' },
])

export const P2_ATTRIBUTION = "Adapted from NIST SP 800-63B-4 (NIST, 2025); NIST content is not subject to copyright in the US. Adapted from CISA 'Implementing Phishing-Resistant MFA' (public domain). Contains public sector information licensed under the Open Government Licence v3.0 (nationalarchives.gov.uk/doc/open-government-licence/version/3). Not endorsed by NIST, CISA or NCSC."

const label = (id, text, box, style = {}) => note(id, text, box, { backgroundColor: NAVY, opacity: 0, foregroundColor: WHITE, fontFamily: BODY, fontSize: 28, textXAlign: 'left', textYAlign: 'top', ...style })
const cite = (id, text, box) => label(id, text, box, { fontFamily: MONO, fontSize: 18, foregroundColor: MUTED })
const panel = (id, box, style = {}) => note(id, '', box, { backgroundColor: PANEL, borderColor: '#2b4370', borderWidth: 2, ...style }, 'roundedrectangle')
const kicker = (id, text, box, color = MINT) => label(id, text, box, { fontFamily: MONO, fontSize: 24, foregroundColor: color, textTransform: 'uppercase', letterSpacing: 0.12 })
const head = (id, text, box, style = {}) => label(id, text, box, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 72, ...style })

/** A small browser window with an address (split into parts so a typo can be red) and a sign-in field. */
function browser(prefix, { x, y }, parts, { frame = MINT, mark = null } = {}) {
  const out = [
    note(`${prefix}-frame`, '', { x, y, width: 760, height: 470 }, { backgroundColor: '#0b1528', borderColor: frame, borderWidth: 4, elevation: 'e3' }, 'roundedrectangle'),
    note(`${prefix}-bar`, '', { x: x + 30, y: y + 28, width: 700, height: 70 }, { backgroundColor: PANEL, borderWidth: 0 }, 'roundedrectangle'),
  ]
  // a typo marked in red behind the address letters `from` to `to` (a monospace face: 25.5 units a letter)
  if (mark) out.push(note(mark.id, '', { x: x + 54 + mark.from * 25.5, y: y + 34, width: (mark.to - mark.from) * 25.5 + 12, height: 58 }, { backgroundColor: RED, opacity: 0.6 }, 'roundedrectangle'))
  let cx = x + 60
  parts.forEach(([text, color], k) => {
    const width = Math.round(text.length * 25.5) + 4
    out.push(label(`${prefix}-addr-${k}`, text, { x: cx, y: y + 38, width, height: 50 }, { fontFamily: MONO, fontSize: 42, foregroundColor: color, backgroundColor: PANEL }))
    cx += width
  })
  out.push(
    label(`${prefix}-field-label`, 'Password', { x: x + 60, y: y + 150, width: 300, height: 40 }, { fontSize: 26, foregroundColor: MUTED, backgroundColor: '#0b1528' }),
    ...boxed(`${prefix}-field`, '••••••••••', { x: x + 60, y: y + 200, width: 640, height: 90 }, { backgroundColor: WHITE, pad: 24, words: { foregroundColor: NAVY, fontFamily: MONO, fontSize: 40 } }),
    note(`${prefix}-button`, 'Sign in', { x: x + 60, y: y + 320, width: 220, height: 80 }, { backgroundColor: frame, foregroundColor: NAVY, fontFamily: DISPLAY, fontWeight: 800, fontSize: 28 }, 'roundedrectangle'),
  )
  return out
}

function ops() {
  const out = []
  // A. The password field shatters.
  out.push(
    kicker('a-kicker', 'Passkeys explained', { x: 0, y: 40, width: 900, height: 40 }),
    head('a-title', 'The end of phishable passwords', { x: 0, y: 90, width: 1500, height: 200 }, { fontSize: 96 }),
    ...boxed('a-field', '••••••••••••', { x: 200, y: 420, width: 900, height: 140 }, { backgroundColor: WHITE, elevation: 'e3', pad: 36, words: { foregroundColor: NAVY, fontFamily: MONO, fontSize: 64 } }),
    label('a-field-label', 'Password', { x: 200, y: 360, width: 400, height: 44 }, { fontSize: 30, foregroundColor: MUTED }),
  )
  const SHARDS = [
    { x: 1160, y: 330, size: 150, color: WHITE, r: 20 }, { x: 1330, y: 480, size: 110, color: MINT, r: -35 }, { x: 1180, y: 600, size: 90, color: YELLOW, r: 60 },
    { x: 1420, y: 300, size: 70, color: WHITE, r: -10 }, { x: 1500, y: 620, size: 120, color: WHITE, r: 110 }, { x: 1080, y: 720, size: 60, color: MINT, r: 15 },
  ]
  SHARDS.forEach((s, k) => out.push(icon(`a-shard-${k + 1}`, 'shard', { x: s.x, y: s.y }, { size: s.size, color: s.color, rotationAngle: s.r })))
  out.push(label('a-line', 'A password is a shared secret. Anything you can type, you can be tricked into typing somewhere else.', { x: 0, y: 820, width: 1500, height: 100 }, { fontSize: 32, foregroundColor: MUTED }))

  // B. Shared secrets can be typed into a fake site.
  out.push(
    kicker('b-kicker', 'The problem', { x: 2000, y: 40, width: 900, height: 40 }),
    ...browser('b-real', { x: 2000, y: 120 }, [['bank.example', WHITE]]),
    ...browser('b-fake', { x: 2860, y: 220 }, [['bank.example', WHITE]], { frame: RED }),
    ...boxed('b-quote', '“manual entry does not bind the authenticator output to the specific session”', { x: 2000, y: 720, width: 1100, height: 160 }, { backgroundColor: PANEL, words: { foregroundColor: WHITE, fontFamily: BODY, fontStyle: 'italic', fontSize: 32 } }),
    cite('b-cite', 'NIST SP 800-63B-4, Sec. 3.2.5', { x: 2000, y: 900, width: 1100, height: 32 }),
    label('b-says', 'So a code you type can be relayed by a fake site.', { x: 2000, y: 945, width: 1100, height: 50 }, { fontSize: 30, foregroundColor: MUTED }),
  )

  // C. Not all MFA is equal: CISA's table, strongest to weakest.
  const RUNGS = [
    { id: 'c-r1', name: 'Phishing-resistant MFA (FIDO/WebAuthn, PKI)', says: 'Resistant to phishing.', color: MINT, ink: NAVY },
    { id: 'c-r2', name: 'App codes, or push with number matching', says: 'Vulnerable to phishing.', color: YELLOW, ink: NAVY },
    { id: 'c-r3', name: 'Push without number matching', says: 'Vulnerable to push bombing.', color: ORANGE, ink: NAVY },
    { id: 'c-r4', name: 'SMS or voice codes', says: 'Vulnerable to phishing, SS7 and SIM swap attacks.', color: RED, ink: WHITE },
  ]
  out.push(
    kicker('c-kicker', 'MFA, strongest to weakest', { x: 4100, y: 40, width: 1200, height: 40 }),
    head('c-head', 'Codes and pushes still get phished.', { x: 4100, y: 90, width: 1700, height: 110 }, { fontSize: 60 }),
  )
  RUNGS.forEach((r, k) => {
    const y = 230 + k * 175
    const indent = k * 40
    out.push(
      ...boxed(r.id, `${r.name}\n${r.says}`, { x: 4100 + indent, y, width: 1200 - indent, height: 150 }, { backgroundColor: r.color, words: { foregroundColor: r.ink, fontFamily: BODY, fontWeight: 600, fontSize: 36 } }),
    )
  })
  out.push(cite('c-cite', 'CISA, Implementing Phishing-Resistant MFA, Table 1', { x: 4100, y: 940, width: 900, height: 32 }))

  // J. CISA's definition.
  out.push(
    kicker('j-kicker', 'The gold standard', { x: 6200, y: 40, width: 900, height: 40 }),
    icon('j-mark', 'quote', { x: 6200, y: 120 }, { size: 120, color: YELLOW }),
    label('j-quote', '“The only widely available phishing-resistant authentication is FIDO/WebAuthn authentication.”', { x: 6200, y: 260, width: 1700, height: 330 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 64 }),
    cite('j-cite', 'CISA, Implementing Phishing-Resistant MFA, p. 3', { x: 6200, y: 620, width: 900, height: 32 }),
    label('j-says', 'CISA calls phishing-resistant MFA “the gold standard”, and urges admins and other high-value targets to move first. Passkeys are built on FIDO2.', { x: 6200, y: 680, width: 1700, height: 120 }, { fontSize: 28, foregroundColor: MUTED }),
    cite('j-cite-2', 'CISA fact sheet, pp. 1–2; NCSC, Passkeys: what you need to know', { x: 6200, y: 820, width: 1300, height: 32 }),
  )

  // D. The key pair.
  out.push(
    kicker('d-kicker', 'The key pair', { x: 0, y: 1300, width: 900, height: 40 }),
    head('d-head', 'Two keys. One never leaves your device.', { x: 0, y: 1350, width: 1800, height: 110 }, { fontSize: 60 }),
    icon('d-phone', 'smartphone', { x: 60, y: 1500 }, { size: 560, color: '#24406e' }),
    icon('d-private', 'key', { x: 110, y: 1720 }, { size: 260, color: YELLOW }),
    label('d-private-says', 'Private key: made and kept on your device by its credential manager.', { x: 520, y: 1560, width: 560, height: 140 }, { fontSize: 30 }),
    icon('d-server', 'server', { x: 1260, y: 1560 }, { size: 260, color: MUTED }),
    icon('d-public', 'key', { x: 1290, y: 1850 }, { size: 200, color: MINT }),
    label('d-public-says', 'Public key: the site keeps one for each passkey. It can check a signature, never make one.', { x: 520, y: 1890, width: 700, height: 140 }, { fontSize: 30 }),
    cite('d-cite', 'NCSC; NIST SP 800-63B-4, Sec. 3.1.6.2', { x: 520, y: 2045, width: 900, height: 32 }),
  )

  // E. The challenge, signed after you unlock.
  const FLOW = [
    { id: 'e-1', glyph: 'packet', head: 'The site sends a challenge', body: 'A fresh random number, new every time.' },
    { id: 'e-2', glyph: 'padlock', head: 'You unlock', body: 'Face, fingerprint or PIN: the way you already unlock the device.' },
    { id: 'e-3', glyph: 'key', head: 'Your device signs it', body: 'With the private key for this site.' },
    { id: 'e-4', glyph: 'check', head: 'The site checks', body: 'With the public key it kept. The private key never left your device.' },
  ]
  out.push(kicker('e-kicker', 'Signing in', { x: 2100, y: 1300, width: 900, height: 40 }))
  FLOW.forEach((s, k) => {
    const x = 2100 + k * 560
    out.push(
      panel(`${s.id}-card`, { x, y: 1370, width: 500, height: 560 }),
      label(`${s.id}-n`, String(k + 1), { x: x + 30, y: 1390, width: 90, height: 90 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 64, foregroundColor: YELLOW, backgroundColor: PANEL }),
      icon(`${s.id}-icon`, s.glyph, { x: x + 300, y: 1410 }, { size: 150, color: MINT }),
      label(`${s.id}-head`, s.head, { x: x + 30, y: 1600, width: 440, height: 110 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 40, backgroundColor: PANEL }),
      label(`${s.id}-body`, s.body, { x: x + 30, y: 1720, width: 440, height: 160 }, { fontSize: 28, foregroundColor: MUTED, backgroundColor: PANEL }),
    )
  })
  out.push(cite('e-cite', 'NIST SP 800-63B-4, Secs. 3.1.6.2 and 3.1.7; NCSC, Passkeys: what you need to know', { x: 2100, y: 1960, width: 1800, height: 32 }))

  // G. Synced and device-bound.
  out.push(
    kicker('g-kicker', 'Synced or device-bound', { x: 4600, y: 1300, width: 900, height: 40 }),
    panel('g-synced', { x: 4600, y: 1370, width: 900, height: 700 }),
    icon('g-synced-icon', 'cloud', { x: 4640, y: 1400 }, { size: 170, color: MINT }),
    label('g-synced-head', 'Synced passkeys', { x: 4840, y: 1410, width: 620, height: 80 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 48, backgroundColor: PANEL }),
    label('g-synced-body', 'Copied to your other devices through a sync fabric, encrypted. Allowed at AAL2, with the extra rules in Appendix B.', { x: 4640, y: 1580, width: 820, height: 200 }, { fontSize: 30, backgroundColor: PANEL }),
    note('g-synced-rule', '“syncable authenticators SHALL NOT be used at AAL3”', { x: 4640, y: 1800, width: 820, height: 110 }, { backgroundColor: RED, foregroundColor: WHITE, fontFamily: MONO, fontSize: 28 }, 'roundedrectangle'),
    cite('g-synced-cite', 'NIST SP 800-63B-4, Sec. 2.3.2; App. B.2, B.4 and B.5', { x: 4640, y: 1940, width: 820, height: 32 }),
    panel('g-bound', { x: 5560, y: 1370, width: 900, height: 700 }),
    icon('g-bound-icon', 'padlock', { x: 5600, y: 1410 }, { size: 150, color: YELLOW }),
    label('g-bound-head', 'Device-bound passkeys', { x: 5790, y: 1410, width: 640, height: 80 }, { fontFamily: DISPLAY, fontWeight: 800, fontSize: 48, backgroundColor: PANEL }),
    label('g-bound-body', 'The private key cannot be exported. AAL3 asks for exactly that: a non-exportable private key that resists phishing.', { x: 5600, y: 1580, width: 820, height: 200 }, { fontSize: 30, backgroundColor: PANEL }),
    cite('g-bound-cite', 'NIST SP 800-63B-4, Sec. 2.3.2', { x: 5600, y: 1940, width: 820, height: 32 }),
  )

  // K. The myth.
  out.push(
    ...boxed('k-myth', 'Myth: your fingerprint is sent to the website.', { x: 6800, y: 1370, width: 1200, height: 220 }, { backgroundColor: RED, pad: 44, words: { foregroundColor: WHITE, fontFamily: DISPLAY, fontWeight: 800, fontSize: 50 } }),
    icon('k-cross', 'cross', { x: 7860, y: 1310 }, { size: 120, color: WHITE }),
    ...boxed('k-fact', 'Fact: the check happens on your device, before the passkey is used. The site receives a signed answer to its challenge.', { x: 6800, y: 1650, width: 1200, height: 280 }, { backgroundColor: MINT, pad: 44, words: { foregroundColor: NAVY, fontFamily: BODY, fontWeight: 600, fontSize: 36 } }),
    cite('k-cite', 'NCSC; NIST SP 800-63B-4, Secs. 2.3.1 and 3.1.6.2', { x: 6800, y: 1960, width: 1200, height: 32 }),
  )

  // F. The look-alike: the camera follows the challenge and stops dead at the fake.
  out.push(
    kicker('f-kicker', 'Why a passkey cannot be phished', { x: 0, y: 2700, width: 1400, height: 40 }),
    ...browser('f-real', { x: 0, y: 2780 }, [['bank.example', WHITE]]),
    ...browser('f-fake', { x: 2900, y: 2780 }, [['bannk.example', WHITE]], { frame: RED, mark: { id: 'f-typo-mark', from: 2, to: 4 } }),
    note('f-typo', 'one extra n', { x: 3060, y: 2700, width: 260, height: 56 }, { backgroundColor: RED, foregroundColor: WHITE, fontFamily: MONO, fontSize: 24 }, 'roundedrectangle'),
    icon('f-you', 'smartphone', { x: 1700, y: 3000 }, { size: 300, color: '#24406e' }),
    icon('f-you-key', 'key', { x: 1720, y: 3110 }, { size: 160, color: YELLOW }),
    icon('f-packet-real', 'packet', { x: 1020, y: 3360 }, { size: 140, color: MINT }),
    icon('f-check', 'check', { x: 820, y: 3330 }, { size: 120, color: MINT }),
    label('f-real-says', 'The passkey was made for bank.example. It signs here.', { x: 0, y: 3290, width: 780, height: 110 }, { fontSize: 30 }),
    icon('f-packet-fake', 'packet', { x: 2520, y: 3360 }, { size: 140, color: MUTED }),
    icon('f-stop', 'cross', { x: 2720, y: 3340 }, { size: 120, color: RED }),
    label('f-fake-says', 'No passkey exists for bannk.example. Nothing to sign, nothing to steal.', { x: 2900, y: 3290, width: 780, height: 110 }, { fontSize: 30 }),
    ...boxed('f-rule', 'Your device picks the key by the site’s authenticated name. A look-alike gets nothing, however convincing it looks.', { x: 600, y: 3560, width: 2500, height: 150 }, { backgroundColor: PANEL, words: { foregroundColor: WHITE, fontFamily: BODY, fontSize: 34 } }),
    cite('f-cite', 'NIST SP 800-63B-4, Sec. 3.2.5.2 (verifier name binding, the way WebAuthn resists phishing)', { x: 600, y: 3730, width: 2500, height: 32 }),
  )

  // H. Recovery and lost phones.
  out.push(
    kicker('h-kicker', 'Lost your phone?', { x: 4100, y: 2700, width: 900, height: 40 }),
    head('h-head', 'Plan the way back in.', { x: 4100, y: 2750, width: 1800, height: 100 }, { fontSize: 60 }),
    panel('h-1', { x: 4100, y: 2880, width: 560, height: 420 }),
    label('h-1-text', 'Synced passkeys come back from the backup your credential manager keeps.', { x: 4130, y: 2910, width: 500, height: 300 }, { fontSize: 34, backgroundColor: PANEL }),
    cite('h-1-cite', 'NCSC', { x: 4130, y: 3240, width: 400, height: 32 }),
    panel('h-2', { x: 4700, y: 2880, width: 560, height: 420 }),
    label('h-2-text', 'That backup is guarded too: reaching keys in the sync fabric takes MFA equal to AAL2.', { x: 4730, y: 2910, width: 500, height: 300 }, { fontSize: 34, backgroundColor: PANEL }),
    cite('h-2-cite', 'NIST SP 800-63B-4, App. B.2', { x: 4730, y: 3240, width: 500, height: 32 }),
    panel('h-3', { x: 5300, y: 2880, width: 560, height: 420 }),
    label('h-3-text', 'Keep two ways in. NIST requires providers to let you register more than one authenticator.', { x: 5330, y: 2910, width: 500, height: 300 }, { fontSize: 34, backgroundColor: PANEL }),
    cite('h-3-cite', 'NIST SP 800-63B-4, Sec. 4.1.2.1', { x: 5330, y: 3240, width: 500, height: 32 }),
  )

  // I. Rollout at work.
  const ROLL = [
    { text: 'Start with admins and the help desk, then widen.', cite: 'CISA fact sheet, p. 4' },
    { text: 'Start with services that already support FIDO, like hosted mail and single sign-on.', cite: 'CISA fact sheet, p. 4' },
    { text: 'Keep a fallback: number matching where passkeys are not ready; strong passwords and two-step verification where they are not offered.', cite: 'CISA fact sheet, p. 3; NCSC' },
  ]
  out.push(
    kicker('i-kicker', 'Rolling out at work', { x: 6200, y: 2700, width: 900, height: 40 }),
    head('i-head', 'Admins first. Keep a fallback.', { x: 6200, y: 2750, width: 1800, height: 100 }, { fontSize: 60 }),
  )
  ROLL.forEach((r, k) => {
    const y = 2890 + k * 300
    out.push(
      note(`i-${k + 1}-n`, String(k + 1), { x: 6200, y, width: 130, height: 130 }, { backgroundColor: YELLOW, foregroundColor: NAVY, fontFamily: DISPLAY, fontWeight: 800, fontSize: 64 }, 'ellipse'),
      label(`i-${k + 1}-text`, r.text, { x: 6370, y, width: 1100, height: 200 }, { fontSize: 36 }),
      cite(`i-${k + 1}-cite`, r.cite, { x: 6370, y: y + 210, width: 900, height: 32 }),
    )
  })

  // L. Citations and the link-out.
  out.push(
    note('l-card', '', { x: 0, y: 4300, width: 1400, height: 800 }, { backgroundColor: '#132340', borderColor: '#4d6a96', borderWidth: 2 }, 'roundedrectangle'),
    label('l-kicker', 'Sources', { x: 60, y: 4340, width: 600, height: 40 }, { fontFamily: MONO, fontSize: 22, foregroundColor: MUTED, textTransform: 'uppercase', letterSpacing: 0.12, backgroundColor: '#132340' }),
    label('l-text', P2_ATTRIBUTION, { x: 60, y: 4400, width: 1280, height: 330 }, { fontSize: 38, backgroundColor: '#132340' }),
    label('l-urls', 'doi.org/10.6028/NIST.SP.800-63B-4\ncisa.gov (Implementing Phishing-Resistant MFA)\nncsc.gov.uk/passkeys\nOGL: nationalarchives.gov.uk/doc/open-government-licence/version/3', { x: 60, y: 4750, width: 1280, height: 140 }, { fontFamily: MONO, fontSize: 24, foregroundColor: MINT, backgroundColor: '#132340' }),
    label('l-standard', 'Not affiliated with or endorsed by NIST, CISA or NCSC. Every diagram is drawn by Slatebox; no source images are reused. Some icons from Noun Project (public domain), credited as each step shows them.', { x: 60, y: 4910, width: 1280, height: 150 }, { fontSize: 26, foregroundColor: MUTED, backgroundColor: '#132340' }),
    kicker('m-kicker', 'Building passkeys into your product?', { x: 1700, y: 4340, width: 1800, height: 40 }, YELLOW),
    note('m-link', 'passkeys.dev', { x: 1700, y: 4400, width: 1100, height: 180 }, { backgroundColor: MINT, foregroundColor: NAVY, fontFamily: DISPLAY, fontWeight: 800, fontSize: 80, link: 'https://passkeys.dev' }, 'roundedrectangle'),
    label('m-says', 'Implementer guides live there; we link to them and do not copy them.', { x: 1700, y: 4610, width: 1700, height: 80 }, { fontSize: 28, foregroundColor: MUTED }),
    label('m-next', 'Back to the story: How a breach happens: the Lapsus$ story · Next: NIST CSF 2.0 in 10 minutes', { x: 1700, y: 4740, width: 2200, height: 90 }, { fontSize: 30 }),
  )
  out.push(
    line('f-you', 'f-packet-real', { lineColor: MINT, lineWidth: 5, lineDash: 'dashed' }),
    line('f-packet-real', 'f-real-field', { lineColor: MINT, lineWidth: 5 }),
    line('f-you', 'f-packet-fake', { lineColor: MUTED, lineWidth: 5, lineDash: 'dashed' }),
    line('d-private', 'd-public', { lineColor: YELLOW, lineWidth: 3, lineDash: 'dashed', showChildArrow: false }),
    line('e-1-card', 'e-2-card', { lineColor: MINT, lineWidth: 5 }),
    line('e-2-card', 'e-3-card', { lineColor: MINT, lineWidth: 5 }),
    line('e-3-card', 'e-4-card', { lineColor: MINT, lineWidth: 5 }),
  )
  return out
}

const ids = (prefix, parts) => parts.map((p) => `${prefix}-${p}`)
const BROWSER = ['frame', 'bar', 'field-label', 'field', 'button']

// As a presentation (told.mjs): the look-alike site is the story. One address with one letter too many, first shown as a person sees it,
// then as a passkey does; the ladder of MFA and what to do follow.
function telling() {
  const b = board({ paper: NAVY, ink: WHITE, muted: MUTED, display: DISPLAY, body: BODY, mono: MONO }).at(0, 6200), DARK = '#0b1528'
  const site = (name, edge, inside = [], marked = false) => { const [head, tail] = marked ? ['ban', 'nk.example'] : [name, '']; const wide = 38.4 // one letter of the address (Plex Mono, 64)
    return b.over([b.shape('roundedrectangle', 1000, 660, { fill: DARK, style: { borderColor: edge, borderWidth: 10, elevation: 'e3' } }), { ...b.shape('roundedrectangle', 900, 130, { fill: PANEL }), x: 50, y: 50 },
      ...(marked ? [{ ...b.shape('roundedrectangle', wide + 14, 90, { fill: RED }), x: 100 + 3 * wide - 7, y: 70 }] : []),
      { ...b.t(marked ? `${head}${tail}` : name, 64, { w: 800, face: MONO, on: PANEL }), x: 88, y: 76 }, ...inside], { w: 1000, h: 660 }) }
  const typed = [{ ...b.shape('roundedrectangle', 800, 130, { fill: WHITE }), x: 100, y: 270 }, ...Array.from({ length: 8 }, (_, i) => ({ ...b.shape('ellipse', 36, 36, { fill: NAVY }), x: 150 + i * 62, y: 317 }))]
  const signed = (key, color) => [{ ...b.icon(key, 220, color), x: 390, y: 320 }]
  b.place('cover', { l: [b.small('Passkeys explained', { color: MINT }), b.t('The end of phishable passwords', 180)], r: [b.icon('key', 1000, YELLOW)], steps: [{ id: 'shatter', move: 'zoom', reason: 'context', kicker: 'Why passkeys', say: 'The password field is where phishing wins. Passkeys take it away.' }] })
  b.place('spot', { l: [site('bank.example', MINT, typed), b.small('Yours', { gap: 0 })], r: [site('bannk.example', MINT, typed), b.small('Theirs')], steps: [{ id: 'typed', move: 'pan', reason: 'compare', kicker: 'Two sites', say: 'Same page. Did you see it? Anything you can type, you can be tricked into typing somewhere else.' }] })
  b.place('letter', { side: 'r', l: [b.t('One letter too many', 190, { color: '#ff7b7d' }), b.t('People miss it. A password goes through.', 72)], r: [site('bannk.example', RED, typed, true)], steps: [{ id: 'look-alike', move: 'push', reason: 'detail', roll: 3, kicker: 'The look-alike', say: 'One extra letter in the address. A person can miss it, and a code you type can be relayed by the fake site.' }] })
  b.place('pair', { l: [b.icon('smartphone', 330, MINT), b.t('Your device keeps the private key', 110)], r: [b.icon('server', 330, YELLOW), b.t('The site keeps only the public one', 110)], steps: [{ id: 'key-pair', move: 'pan', reason: 'compare', kicker: 'The key pair', say: 'A passkey is a key pair. The private half stays on your device; the site keeps only the public half.' }] })
  b.place('signing', { l: [b.t('Signing in', 190), b.t('No secret is typed. None is sent.', 72, { color: MUTED })], r: ['The site asks', 'You unlock', 'Your device signs', 'The site checks'].map((words, k) => b.row([b.shape('ellipse', 150, 150, { fill: [YELLOW, MINT, MINT, YELLOW][k], words: String(k + 1), style: { foregroundColor: NAVY, fontFamily: DISPLAY, fontWeight: 800, fontSize: 76, textXAlign: 'middle', textYAlign: 'middle' } }), b.t(words, 84, { w: 800, face: DISPLAY, weight: 800 })], { gap: 50, after: 44 })), steps: [{ id: 'challenge', move: 'zoom', reason: 'follow', kicker: 'Signing in', say: 'The site sends a challenge, you unlock your device, it signs, the site checks. No secret is typed and none crosses the wire.' }] })
  b.place('opens', { side: 'r', l: [b.t('The right site', 170, { color: MINT }), b.t('The key was made for this name. It signs.', 72)], r: [site('bank.example', MINT, signed('check', MINT))], steps: [{ id: 'signs', move: 'pan', reason: 'compare', kicker: 'bank.example', say: 'The passkey was made for bank.example. It signs here.' }] })
  b.place('dead', { l: [b.t('The fake one', 170, { color: '#ff7b7d' }), b.t('No key for this name. Nothing to steal.', 72)], r: [site('bannk.example', RED, signed('cross', RED), true)], steps: [{ id: 'stopped', move: 'push', reason: 'detail', roll: -3, kicker: 'Stopped dead', say: 'There is no passkey for that name, so there is nothing to sign and nothing to steal.' }] })
  const RANK = [['Passkeys and security keys', MINT, 1000, NAVY], ['App codes', YELLOW, 760, NAVY], ['Push', ORANGE, 560, NAVY], ['SMS', RED, 380, WHITE]]
  b.place('ladder-now', { side: 'r', l: [b.t('Only one kind resists phishing', 160), b.small('CISA, strongest to weakest')], r: RANK.map(([words, fill, w, ink]) => ({ ...b.over([b.shape('roundedrectangle', w, 180, { fill }), { ...b.t(words, 62, { w: w - 70, face: DISPLAY, weight: 800, color: ink, on: fill }), x: 50, y: 48 }], { w: 1000, h: 180 }), gap: 30 })), steps: [{ id: 'ladder', move: 'pull', reason: 'compare', kicker: 'MFA, ranked', say: 'Codes sent by text, codes typed from an app and push prompts can all be phished or worn down.' }] })
  b.place('kinds', { l: [b.icon('cloud', 280, MINT), b.t('Synced', 170, { color: MINT }), b.t('Comes back with your account. Fine at AAL2.', 66)], r: [b.icon('padlock', 280, YELLOW), b.t('Bound', 170, { color: YELLOW }), b.t('Never leaves the device. Needed at AAL3.', 66)], steps: [{ id: 'synced', move: 'pan', reason: 'compare', kicker: 'Synced or device-bound', say: 'Synced passkeys are fine at AAL2. NIST says they shall not be used at AAL3, which needs a key that cannot be exported.' }] })
  b.place('myth-now', { l: [b.small('Myth', { color: ORANGE }), b.t('“They get my fingerprint”', 170, { color: ORANGE })], r: [b.small('Fact', { color: MINT }), b.t('It stays on your device', 170, { color: MINT })], steps: [{ id: 'myth', move: 'zoom', reason: 'compare', roll: -2, kicker: 'Myth', say: 'Your face or fingerprint is checked on your device. The site gets a signed answer.' }] })
  b.place('plan', { side: 'r', l: [b.t('Roll it out', 230)], r: ['Admins and help desk first', 'Two ways back in', 'A fallback for the rest'].map((words, k) => b.row([b.t(String(k + 1), 170, { w: 130, color: YELLOW }), b.t(words, 84, { w: 810, face: DISPLAY, weight: 800 })], { gap: 50, after: 50 })), steps: [{ id: 'rollout', move: 'pan', reason: 'connect', kicker: 'Rollout', say: 'Admins and the help desk first, more than one way back in, and a fallback where passkeys are not ready.' }] })
  b.close('from', 'Nothing to type. Nothing to give away.', 'Sources: NIST SP 800-63B-4, CISA and the UK’s NCSC. Not endorsed by any of them. For builders: passkeys.dev', { id: 'sources', move: 'pull' })
  return [b, ['shatter', 'typed', 'look-alike', 'key-pair', 'challenge', 'signs', 'stopped', 'ladder', 'synced', 'myth', 'rollout', 'sources']]
}

export const P2_PASSKEYS = Object.freeze({
  build: told(() => P2_PASSKEYS, telling),
  slug: 'passkeys-explained',
  title: 'Passkeys explained: the end of phishable passwords',
  summary: 'Why a passkey cannot be phished: the key pair, the signed challenge, the look-alike site that gets nothing, and how to roll out.',
  description: 'The fix half of the Lapsus$ story. Why typed secrets and codes get phished, how a passkey’s key pair and signed challenge work, why a look-alike site never gets a signature, synced and device-bound passkeys under NIST SP 800-63B-4, recovery, rollout at work and one myth. Adapted from NIST, CISA and NCSC guidance.',
  topic: 'security',
  tags: Object.freeze(['security', 'identity', 'passkeys', 'mfa']),
  minutes: 8,
  background: { color: NAVY, glows: [{ x: 700, y: 500, radius: 1100, color: MINT, opacity: 0.16 }, { x: 7000, y: 600, radius: 1100, color: YELLOW, opacity: 0.1 }, { x: 1800, y: 3300, radius: 1400, color: MINT, opacity: 0.1 }, { x: 3200, y: 3200, radius: 700, color: RED, opacity: 0.12 }], grain: { opacity: 0.04 } },
  motionStyle: 'voyage',
  ops,
  steps: Object.freeze([
    { id: 'opening', layout: 'title', move: 'overview', reason: 'context', focus: 'all', lit: 'all', fill: 0.94, kicker: '', narrative: 'Passkeys explained', phoneFocus: ['a-kicker', 'a-title'] },
    { id: 'shatter', move: 'push', reason: 'arrive', focus: ['a-kicker', 'a-title', 'a-field', 'a-field-label', 'a-line', 'a-shard-1', 'a-shard-5'], own: ['a-shard-1', 'a-shard-2', 'a-shard-3', 'a-shard-4', 'a-shard-5', 'a-shard-6', 'a-line'], lit: 'all', fill: 0.86, roll: -2, kicker: 'Why passkeys', narrative: 'The password field is where phishing wins. Passkeys take it away.', phoneFocus: ['a-title', 'a-field'] },
    { id: 'typed', move: 'pan', reason: 'compare', focus: [...ids('b-real', BROWSER), ...ids('b-fake', BROWSER), 'b-quote', 'b-says'], lit: [...ids('b-real', BROWSER), ...ids('b-fake', BROWSER), 'b-real-addr-0', 'b-fake-addr-0', 'b-kicker', 'b-quote', 'b-cite', 'b-says'], fill: 0.88, kicker: 'The problem', narrative: 'A shared secret works anywhere it is typed, including a fake site that relays it.', phoneFocus: ['b-quote', 'b-cite', 'b-says'] },
    { id: 'ladder', move: 'pan', reason: 'compare', focus: ['c-kicker', 'c-head', 'c-r1', 'c-r2', 'c-r3', 'c-r4', 'c-cite'], own: ['c-r4', 'c-r3', 'c-r2', 'c-r1'], fill: 0.88, roll: 2, kicker: 'MFA, ranked', narrative: 'Codes sent by text, codes typed from an app and push prompts can all be phished or worn down. Only phishing-resistant MFA is not.', phoneFocus: ['c-r1', 'c-r2', 'c-r3', 'c-r4'] },
    { id: 'key-pair', move: 'zoom', reason: 'detail', focus: ['d-head', 'd-phone', 'd-private', 'd-private-says', 'd-server', 'd-public', 'd-public-says', 'd-cite'], lit: ['d-kicker', 'd-head', 'd-phone', 'd-private', 'd-private-says', 'd-server', 'd-public', 'd-public-says', 'd-cite'], fill: 0.86, kicker: 'The key pair', narrative: 'A passkey is a key pair. The private half stays on your device; the site keeps only the public half.', phoneFocus: ['d-phone', 'd-private', 'd-private-says'] },
    { id: 'challenge', move: 'pan', reason: 'follow', focus: ['e-1-card', 'e-2-card', 'e-3-card', 'e-4-card', 'e-cite'], lit: ['e-kicker', 'e-cite', ...[1, 2, 3, 4].flatMap((k) => ids(`e-${k}`, ['card', 'n', 'icon', 'head', 'body']))], fill: 0.9, kicker: 'Signing in', narrative: 'The site sends a challenge, you unlock your device, it signs, the site checks. No secret is typed and none crosses the wire.', phoneFocus: ['e-1-card', 'e-2-card'] },
    { id: 'look-alike', move: 'overview', reason: 'compare', focus: [...ids('f-real', BROWSER), ...ids('f-fake', BROWSER), 'f-you', 'f-rule'], lit: 'all', hide: ['f-check', 'f-stop'], fill: 0.92, kicker: 'The look-alike', narrative: 'Same page, one extra letter in the address. A person can miss it. The passkey cannot.', phoneFocus: ['f-fake-frame', 'f-typo'] },
    { id: 'stopped', move: 'push', reason: 'detail', focus: ['f-packet-fake', 'f-stop', 'f-fake-says', 'f-fake-frame'], lit: ['f-packet-fake', 'f-stop', 'f-fake-says', ...ids('f-fake', BROWSER), 'f-fake-addr-0', 'f-typo', 'f-typo-mark', 'f-you', 'f-you-key'], own: ['f-stop', 'f-check'], deep: true, fill: 0.84, roll: 3, kicker: 'Stopped dead', narrative: 'The challenge reaches the fake site and stops: there is no passkey for that name, so there is nothing to sign and nothing to steal.', phoneFocus: ['f-packet-fake', 'f-stop', 'f-fake-says'] },
    { id: 'synced', move: 'zoom', reason: 'compare', focus: ['g-synced', 'g-bound'], lit: ['g-kicker', 'g-synced', 'g-synced-icon', 'g-synced-head', 'g-synced-body', 'g-synced-rule', 'g-synced-cite', 'g-bound', 'g-bound-icon', 'g-bound-head', 'g-bound-body', 'g-bound-cite'], own: ['g-synced-rule'], fill: 0.9, kicker: 'Synced or device-bound', narrative: 'Synced passkeys are fine at AAL2. NIST says they shall not be used at AAL3, which needs a key that cannot be exported.', phoneFocus: ['g-synced-head', 'g-synced-body', 'g-synced-rule'] },
    { id: 'recovery', move: 'pan', reason: 'follow', focus: ['h-head', 'h-1', 'h-2', 'h-3'], lit: ['h-kicker', 'h-head', 'h-1', 'h-1-text', 'h-1-cite', 'h-2', 'h-2-text', 'h-2-cite', 'h-3', 'h-3-text', 'h-3-cite'], fill: 0.9, roll: -2, kicker: 'Recovery', narrative: 'Plan the way back in before anyone loses a phone.', phoneFocus: ['h-1', 'h-2'] },
    { id: 'rollout', move: 'pan', reason: 'arrive', focus: ['i-head', 'i-1-n', 'i-1-text', 'i-2-text', 'i-3-text', 'i-3-cite'], lit: ['i-kicker', 'i-head', ...[1, 2, 3].flatMap((k) => ids(`i-${k}`, ['n', 'text', 'cite']))], fill: 0.9, kicker: 'Rollout', narrative: 'Admins and the help desk first, the services that already support it first, and a fallback for the rest.', phoneFocus: ['i-1-n', 'i-1-text', 'i-2-text'] },
    { id: 'definition', move: 'pull', reason: 'context', focus: ['j-kicker', 'j-mark', 'j-quote', 'j-cite', 'j-says'], fill: 0.86, kicker: 'The standard', narrative: 'CISA’s word for it: the gold standard, and the only widely available kind is FIDO and WebAuthn.', phoneFocus: ['j-quote', 'j-cite'] },
    { id: 'myth', move: 'zoom', reason: 'detail', focus: ['k-myth', 'k-fact', 'k-cite', 'k-cross'], own: ['k-fact', 'k-cite'], fill: 0.86, roll: -3, kicker: 'Myth', narrative: 'Your face or fingerprint is checked on your device. The site gets a signed answer.', phoneFocus: ['k-myth', 'k-fact'] },
    { id: 'sources', move: 'push', reason: 'detail', focus: ['l-card'], lit: ['l-card', 'l-kicker', 'l-text', 'l-urls', 'l-standard'], fill: 0.88, kicker: 'Sources', narrative: 'Adapted from NIST, CISA and NCSC guidance. Not endorsed by any of them.', phoneFocus: ['l-text'] },
    { id: 'link-out', move: 'pan', reason: 'connect', focus: ['m-kicker', 'm-link', 'm-says', 'm-next'], fill: 0.86, kicker: 'Next', narrative: 'For builders: passkeys.dev. For the whole program: the CSF wheel.', phoneFocus: ['m-kicker', 'm-link', 'm-says'] },
  ]),
  attribution: Object.freeze({
    text: P2_ATTRIBUTION,
    sources: P2_SOURCES,
    licenseRead: '2026-12-05',
    readBy: 'Slatebox (verifier record in the presentations plan, 2026-12-05; NIST, CISA and NCSC pages re-read for this build)',
    mismatches: Object.freeze(['The NCSC page moved from /collection/passkeys/passkeys-what-you-need-to-know to /passkeys; OGL v3.0 per the NCSC terms and conditions page.']),
    excluded: Object.freeze(['NCSC images (some are stock)', 'NIST figures', 'the FIDO mark and the passkey icon', 'passkeys.dev content (CC BY-NC-ND, link only)', 'agency and vendor logos']),
    linkOnly: Object.freeze(['https://passkeys.dev']),
  }),
})

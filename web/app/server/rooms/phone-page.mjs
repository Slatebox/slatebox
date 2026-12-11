// Join by phone: the phone page at /j and /j/<CODE>. Server-rendered plain HTML with one nonce script, not the
// Meteor client bundle: the script is private/rooms/phone-logic.mjs then private/rooms/phone-client.js, inlined in
// one function (phoneScript). It reaches only this server's /j/api (connect-src 'self'): no analytics, no
// third-party script, font or picture, no cookies. It keeps one thing in localStorage, the seat, removed when it
// runs out or the room ends. The QR's #k is read by the script and sent only in the join request's body.
//
// The page plus its script stays under 150 KB gzip (scripts/rooms-phone-page.test.mjs checks it; it is about
// 12 KB), outside the homepage's first-load budget. While the switch is off, /j answers 404 with ROOMS_OFF. Pure:
// meteor.js and scripts/rooms-local-server.mjs pass the script text and the switch.
import { randomBytes, createHash } from 'node:crypto'
import { ROOMS_OFF } from '../../imports/api/common/rooms/flag.mjs'
import { formatRoomCode, normalizeRoomCode } from '../../imports/api/common/rooms/code.mjs'
import { madeWithLinkHtml } from '../../imports/api/common/made-with.mjs'

export const PHONE_PAGE_PATHS = Object.freeze(['/j', '/j/:code'])
// The files the script is made of, in order, under private/ (Meteor Assets) and web/app/private on disk.
export const PHONE_SCRIPT_FILES = Object.freeze(['rooms/phone-logic.mjs', 'rooms/phone-client.js'])
export const PHONE_PAGE_BUDGET_GZIP = 150 * 1024

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/** The page's one script from its two files: the logic's exports become plain names, all in one function. */
export function phoneScript(logicSource, clientSource) {
  const logic = String(logicSource).replace(/^export\s+(?=(?:const|let|function|async\s+function)\b)/gm, '')
  if (/^\s*(?:import|export)\b/m.test(logic) || /^\s*(?:import|export)\b/m.test(clientSource))
    throw new Error('The phone script cannot import or export: it runs as one plain script.')
  if (/<\/script/i.test(logic) || /<\/script/i.test(clientSource)) throw new Error('The phone script cannot contain </script.')
  return `(function () {\n'use strict';\n${logic}\n${clientSource}\n})();\n`
}

/** A short hash of the script, shown in the page (data-build) so a runtime proof can match what shipped. */
export const scriptHash = (script) => createHash('sha256').update(String(script)).digest('hex').slice(0, 12)

export function phoneHeaders(nonce) {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    // no-transform: a proxy in front (Cloudflare) must not rewrite the page or its script.
    'Cache-Control': 'no-store, no-transform',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
  }
}

const STYLE = `
:root { color-scheme: light dark; --ink: #14171a; --paper: #ffffff; --soft: #eef1f4; --line: #6b7580; --accent: #0b57d0; --accent-ink: #ffffff; --bad: #b3261e; --good: #146c2e; }
@media (prefers-color-scheme: dark) { :root { --ink: #f1f3f5; --paper: #121417; --soft: #23272c; --line: #9aa4ae; --accent: #8ab4f8; --accent-ink: #0b1d3a; --bad: #ffb4ab; --good: #8fd6a3; } }
* { box-sizing: border-box; }
/* The reactions bar sits over the page's foot: whatever gets focus or is scrolled to stays above it. */
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; scroll-padding-bottom: 6rem; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 1.125rem/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.wrap { width: min(36rem, 100% - 2rem); margin: 0 auto; padding: 1.25rem 0 7rem; }
.brand { margin: 0 0 .5rem; font-weight: 700; letter-spacing: .02em; }
/* "Made with Slatebox · Make your own" (made-with.mjs), at the page's foot above the reactions bar's room */
.made-with { margin: 2rem 0 0; font-size: .875rem; text-align: center; }
.made-with a { display: inline-block; padding: .6rem .25rem; min-height: 2.75rem; color: inherit; opacity: .85; }
h1 { font-size: 1.75rem; line-height: 1.2; margin: 0 0 .5rem; }
h2 { font-size: 1.5rem; line-height: 1.25; margin: .75rem 0 .75rem; overflow-wrap: anywhere; }
h3 { font-size: 1.125rem; margin: 1.25rem 0 .5rem; }
h1:focus, h2:focus { outline: none; }
h1:focus-visible, h2:focus-visible { outline: 3px solid var(--accent); outline-offset: 4px; }
p { margin: 0 0 .75rem; overflow-wrap: anywhere; }
label { display: block; font-weight: 600; margin: .75rem 0 .35rem; }
input[type=text], input:not([type]), textarea { width: 100%; font: inherit; padding: .75rem; border: 2px solid var(--line); border-radius: 10px; background: var(--paper); color: var(--ink); }
#code { font-size: 1.75rem; letter-spacing: .15em; text-transform: uppercase; text-align: center; }
textarea { resize: vertical; min-height: 6rem; }
button, .button { display: inline-block; font: inherit; font-weight: 600; min-height: 3rem; padding: .7rem 1.25rem; border-radius: 10px; border: 2px solid var(--accent); background: transparent; color: var(--ink); cursor: pointer; text-decoration: none; text-align: center; }
button.primary, .button { background: var(--accent); color: var(--accent-ink); width: 100%; margin-top: .75rem; }
button.secondary { width: 100%; }
button.link { border: 0; min-height: 2.75rem; text-decoration: underline; padding: .5rem 0; }
button:disabled { opacity: .55; cursor: default; }
button:focus-visible, .button:focus-visible, input:focus-visible, textarea:focus-visible, a:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
button[aria-pressed=true] { background: var(--accent); color: var(--accent-ink); }
a { color: var(--accent); }
.hint, .caption { color: inherit; opacity: .85; font-size: 1rem; }
.error { color: var(--bad); font-weight: 600; min-height: 1px; }
.bar { font-size: 1rem; padding: .5rem .75rem; background: var(--soft); border-radius: 10px; }
.tabs, .sort { display: flex; gap: .5rem; margin: .75rem 0; flex-wrap: wrap; }
.tabs button, .sort button { flex: 1 1 8rem; }
fieldset { border: 0; padding: 0; margin: 0; }
.option { display: flex; align-items: center; gap: .75rem; padding: .6rem .75rem; margin: .5rem 0; border: 2px solid var(--line); border-radius: 10px; }
.option input { width: 1.6rem; height: 1.6rem; flex: none; margin: 0; }
.option label { margin: 0; font-weight: 500; flex: 1; cursor: pointer; }
.scale, .choices { display: flex; flex-wrap: wrap; gap: .6rem; }
.scale .choice { flex: 1 1 3.5rem; min-height: 4rem; font-size: 1.5rem; }
.choices .choice { flex: 1 1 100%; min-height: 3.75rem; }
.locked { font-weight: 700; color: var(--good); }
.bars { list-style: none; padding: 0; margin: 0 0 .75rem; }
.bars li { display: grid; grid-template-columns: 1fr auto; gap: .25rem .75rem; padding: .5rem 0; }
.bars .track { grid-column: 1 / -1; height: .75rem; background: var(--soft); border-radius: 6px; overflow: hidden; }
.bars .fill { display: block; height: 100%; background: var(--line); transition: width .4s ease; }
.bars .mine .fill { background: var(--accent); }
.tag { display: inline-block; margin-left: .5rem; padding: 0 .5rem; border-radius: 999px; background: var(--soft); font-size: .875rem; font-weight: 600; }
.questions { list-style: none; padding: 0; margin: 0; }
.questions li { display: flex; gap: .75rem; align-items: flex-start; justify-content: space-between; padding: .75rem 0; border-bottom: 1px solid var(--soft); }
.questions li p { margin: 0; flex: 1; }
.questions .answered p { text-decoration: line-through; }
.vote { min-width: 4.5rem; flex: none; }
.reactions { position: fixed; left: 0; right: 0; bottom: 0; background: var(--paper); border-top: 1px solid var(--soft); padding: .5rem 1rem calc(.5rem + env(safe-area-inset-bottom)); }
.reaction-row { display: flex; gap: .4rem; justify-content: center; max-width: 36rem; margin: 0 auto; }
.reaction-row button { flex: 1; min-height: 3rem; padding: .25rem; font-size: 1.5rem; border-color: var(--soft); }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
/* After sending: a pop on what was sent and a small burst of confetti (phone-client.js celebrate), never with reduced motion. */
.pop { animation: pop .32s ease-out; }
@keyframes pop { 0% { transform: scale(1); } 45% { transform: scale(1.08); } 100% { transform: scale(1); } }
.confetti { position: fixed; left: 50%; top: 45%; width: 0; height: 0; pointer-events: none; z-index: 10; }
.confetti i { position: absolute; width: .5rem; height: .75rem; border-radius: 2px; background: var(--accent); opacity: 0; animation: confetti 1.1s ease-out forwards; }
.confetti i:nth-child(3n) { background: var(--good); }
.confetti i:nth-child(3n+1) { background: #f9a825; }
.confetti i:nth-child(4n) { background: #e53935; }
.confetti i:nth-child(1) { --x: -9rem; --y: -7rem; } .confetti i:nth-child(2) { --x: -7rem; --y: -10rem; }
.confetti i:nth-child(3) { --x: -5rem; --y: -5rem; } .confetti i:nth-child(4) { --x: -3rem; --y: -11rem; }
.confetti i:nth-child(5) { --x: -1rem; --y: -8rem; } .confetti i:nth-child(6) { --x: 1rem; --y: -12rem; }
.confetti i:nth-child(7) { --x: 3rem; --y: -6rem; } .confetti i:nth-child(8) { --x: 5rem; --y: -10rem; }
.confetti i:nth-child(9) { --x: 7rem; --y: -7rem; } .confetti i:nth-child(10) { --x: 9rem; --y: -9rem; }
.confetti i:nth-child(11) { --x: -6rem; --y: 3rem; } .confetti i:nth-child(12) { --x: 6rem; --y: 4rem; }
.confetti i:nth-child(13) { --x: -2rem; --y: 5rem; } .confetti i:nth-child(14) { --x: 2rem; --y: 2rem; }
@keyframes confetti { 0% { opacity: 1; transform: translate(0, 0) rotate(0); } 100% { opacity: 0; transform: translate(var(--x, 0), calc(var(--y, 0) + 9rem)) rotate(540deg); } }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } .confetti { display: none; } }
@media (max-height: 30rem) { .reactions { position: static; } .wrap { padding-bottom: 1.5rem; } }
`

function shell({ title, body, appName = 'Slatebox', nonce = null, script = null, build = '', madeWith = false, cloud = true }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta name="format-detection" content="telephone=no">
<title>${esc(title)} · ${esc(appName)}</title>
<style>${STYLE}</style>
</head>
<body${build ? ` data-build="${esc(build)}"` : ''}>
<div class="wrap">
<p class="brand">${esc(appName)}</p>
${body}
${madeWith ? `<p class="made-with">${madeWithLinkHtml('room', { cloud })}</p>` : ''}
</div>
${script ? `<script nonce="${esc(nonce)}" data-cfasync="false">${script}</script>` : ''}
</body>
</html>`
}

/**
 * The page. code: the code from the address (/j/<CODE>), prefilled; script: phoneScript's text; madeWith: whether this
 * server shows "Made with Slatebox · Make your own" (made-with.mjs: Cloud always, a self-hosted server once turned on);
 * cloud: false on a self-hosted server (the mark's link goes to Slatebox Cloud).
 */
export function phonePage({ nonce, script, code = null, appName = 'Slatebox', madeWith = false, cloud = true } = {}) {
  const typed = normalizeRoomCode(code || '')
  const body = `<main id="join-screen" aria-labelledby="join-heading">
<h1 id="join-heading">Join by phone</h1>
<p>Type the code you see on the screen.</p>
<form id="join-form" action="/j" method="get" novalidate>
<label for="code">Code</label>
<input id="code" name="code" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="12" aria-describedby="join-error" value="${esc(typed ? formatRoomCode(typed) : '')}">
<button id="join-button" class="primary" type="submit">Join</button>
<p id="join-error" class="error" role="alert"></p>
</form>
<noscript><p>This page needs JavaScript turned on to join a room.</p></noscript>
<p class="hint">No account needed unless the room asks for one. This page keeps nothing about you but your seat in the room.</p>
</main>
<main id="room-screen" hidden></main>
<p id="live" class="visually-hidden" role="status" aria-live="polite"></p>`
  return shell({ title: 'Join by phone', body, appName, nonce, script, build: script ? scriptHash(script) : '', madeWith, cloud })
}

/** The page while the switch is off (status 404). */
export function phoneOffPage({ appName = 'Slatebox' } = {}) {
  return shell({ title: 'Join by phone', appName, body: `<main aria-labelledby="off-heading">\n<h1 id="off-heading">Join by phone</h1>\n<p>${esc(ROOMS_OFF)}</p>\n</main>` })
}

const newNonce = () => randomBytes(18).toString('base64').replace(/[^A-Za-z0-9]/g, '')

/**
 * Mounts GET /j and /j/:code on an express app. deps: on() the switch; script() → the script text (or a promise of
 * it; read once); nonce?(); appName?; log?(message, detail); madeWith?() → whether the mark shows (or a promise of it;
 * off when it fails); cloud? (false on a self-hosted server).
 */
export function mountPhonePage(app, { on, script, nonce = newNonce, appName = 'Slatebox', log = () => {}, madeWith = () => false, cloud = true }) {
  let text = null
  const scriptText = async () => {
    if (text === null) text = await script()
    return text
  }
  const serve = async (req, res) => {
    const n = nonce()
    res.set(phoneHeaders(n))
    if (!on()) return res.status(404).send(phoneOffPage({ appName }))
    try {
      const mark = await Promise.resolve().then(madeWith).then((shown) => shown === true, () => false)
      return res.status(200).send(phonePage({ nonce: n, script: await scriptText(), code: req.params.code || req.query.code || null, appName, madeWith: mark, cloud }))
    } catch (error) {
      log('[rooms] phone page', error?.message)
      return res.status(500).send(shell({ title: 'Join by phone', appName, body: '<main><h1>Join by phone</h1><p>This page did not load. Try again in a moment.</p></main>' }))
    }
  }
  app.get('/j', serve)
  app.get('/j/:code', serve)
}

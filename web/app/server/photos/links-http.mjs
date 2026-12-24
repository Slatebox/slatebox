// The page behind a photo link, and its three calls. Plain HTML with one nonce script, like Join by phone's page
// (server/rooms/phone-page.mjs): not the app's bundle, no cookies, no analytics, nothing from another host.
//
//   GET    /photos/:token                      the page
//   POST   /photos/:token/add                  one photo as the request's body; X-Photo-Visitor, X-Photo-From → { id, key }
//   POST   /photos/:token/take-back            { id, key }: the visitor's own photo, while it waits
//   POST   /photos/:token/report               { visitor, reason }
//
// Nothing here logs a link, an address or a name. Off (photoLinksOn), and for a closed, ended or made-up link, the page
// answers 404 in plain words. Pure: meteor.js passes the links, the address and the script's text.
import { randomBytes } from 'node:crypto'
import { Buffer } from 'node:buffer'
import express from 'express'
import { PHOTO_LINKS_OFF, REPORT_REASONS } from './links.mjs'

export const PHOTO_LINK_PATH = '/photos'
export const PHOTO_SCRIPT_FILE = 'photos/add-photos.js'
/** Whether a path is one of these calls (expressApp leaves their bodies to this router). */
export const isPhotoLinkPath = (path) => typeof path === 'string' && /^\/photos\/[^/]+\/(add|take-back|report)\/?$/.test(path)

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const REASON_WORDS = { 'not-mine': 'It shows my photos without asking', unkind: 'It is unkind to someone', illegal: 'It may be against the law', spam: 'It is spam', other: 'Something else' }

const STYLE = `
:root { color-scheme: light dark; --ink: #14171a; --paper: #ffffff; --soft: #eef1f4; --line: #6b7580; --accent: #0b57d0; --accent-ink: #ffffff; --bad: #b3261e; }
@media (prefers-color-scheme: dark) { :root { --ink: #f1f3f5; --paper: #121417; --soft: #23272c; --line: #9aa4ae; --accent: #8ab4f8; --accent-ink: #0b1d3a; --bad: #ffb4ab; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 1.0625rem/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.wrap { width: min(36rem, 100% - 2.5rem); margin: 0 auto; padding: 1.5rem 0 3rem; }
.brand { margin: 0 0 1rem; font-weight: 700; }
h1 { font-size: 1.75rem; line-height: 1.2; margin: 0 0 .5rem; overflow-wrap: anywhere; }
p { margin: 0 0 1rem; overflow-wrap: anywhere; }
label { display: block; font-weight: 600; margin: 0 0 .35rem; }
input[type=text], select { width: 100%; font: inherit; min-height: 3rem; padding: .6rem .75rem; border: 2px solid var(--line); border-radius: 10px; background: var(--paper); color: var(--ink); }
button { font: inherit; font-weight: 600; min-height: 3rem; padding: .7rem 1.25rem; border-radius: 10px; border: 2px solid var(--accent); background: transparent; color: var(--ink); cursor: pointer; }
button.primary { width: 100%; background: var(--accent); color: var(--accent-ink); margin: 1rem 0; }
button.quiet { border: 0; min-height: 2.75rem; padding: .5rem 0; text-decoration: underline; font-weight: 500; }
button:disabled { opacity: .55; cursor: default; }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
.hint { font-size: .9375rem; opacity: .85; }
.error { color: var(--bad); font-weight: 600; }
#photos { list-style: none; margin: 1rem 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: 1rem; }
#photos li { display: flex; flex-direction: column; gap: .35rem; padding: .5rem; background: var(--soft); border-radius: 12px; }
#photos img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 8px; display: block; background: var(--paper); }
#photos button { min-height: 2.75rem; padding: .35rem; }
#photos span { font-size: .9375rem; }
.foot { margin-top: 2.5rem; border-top: 1px solid var(--soft); padding-top: 1rem; }
form.report { padding: 1rem; background: var(--soft); border-radius: 12px; }
form.report button { width: 100%; margin-top: 1rem; }
[hidden] { display: none !important; }
`

export function photoPageHeaders(nonce) {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    // the address is the way in, so it goes to nobody else
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-Robots-Tag': 'noindex, nofollow',
    'Permissions-Policy': 'geolocation=(), microphone=(), interest-cohort=()',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'`,
  }
}

const shell = ({ title, body, script = null, nonce = null }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)} · Slatebox</title>
<style>${STYLE}</style>
</head>
<body>
<div class="wrap">
<p class="brand">Slatebox</p>
${body}
</div>
${script ? `<script nonce="${esc(nonce)}" data-cfasync="false">${script}</script>` : ''}
</body>
</html>`

export function photoPage({ name, aDay, left, script, nonce }) {
  const body = `<main>
<h1>Add your photos</h1>
<p>They go to the people making <strong>${esc(name || 'this slate')}</strong>, who choose which ones to use. No account needed.</p>
<label for="from">Your first name (optional)</label>
<input id="from" type="text" maxlength="40" autocomplete="given-name">
<input id="files" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif" multiple hidden>
<button id="choose" class="primary" type="button">Choose photos</button>
<p class="hint">Up to ${Math.min(aDay, left)} photos a day. A photo's location is removed before it is kept.</p>
<p id="status" role="status" aria-live="polite"></p>
<p id="problem" class="error" role="alert"></p>
<ul id="photos" aria-label="Photos you added"></ul>
<noscript><p class="error">This page needs JavaScript turned on to add photos.</p></noscript>
<div class="foot">
<button id="report-open" class="quiet" type="button" aria-expanded="false" aria-controls="report">Report this link</button>
<form id="report" class="report" hidden>
<label for="reason">What is wrong?</label>
<select id="reason">${REPORT_REASONS.map((reason) => `<option value="${reason}">${esc(REASON_WORDS[reason])}</option>`).join('')}</select>
<button type="submit">Send report</button>
</form>
</div>
</main>`
  return shell({ title: 'Add your photos', body, script, nonce })
}

const closedPage = (words) => shell({ title: 'Add your photos', body: `<main><h1>Add your photos</h1><p>${esc(words)}</p></main>` })

/**
 * links: createPhotoLinks. on(): the switch. nameOf(slateId) → the slate's name. addressOf(req). script() → the page's
 * script. busy: how many photos this server cleans at once for these links; slow: how long one may take to arrive.
 */
export function photoLinksRouter({ links, on, nameOf, addressOf, script, maxBytes, busy = 4, slow = 2 * 60 * 1000, log = () => {} }) {
  const router = express.Router()
  let arriving = 0
  let working = 0
  const waiting = []
  async function inTurn(work) {
    if (working >= busy) await new Promise((go) => { waiting.push(go) })
    else working += 1
    try {
      return await work()
    } finally {
      // the place goes straight to the next in line, or is free again
      if (waiting.length) waiting.shift()()
      else working -= 1
    }
  }
  let text = null
  const refuse = (res, error) => {
    if (error?.name === 'PhotoLinkError') return res.status(error.status).json({ error: error.code, message: error.message })
    if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'photo_too_large', message: 'Photos must be under 8 MB.' })
    if (error?.status >= 400 && error?.status < 500) return res.status(error.status).json({ error: 'invalid_request', message: 'That request could not be read.' })
    log('failed', { name: error?.name })
    return res.status(500).json({ error: 'failed', message: 'That did not work. Try again.' })
  }
  const answer = (work) => async (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' })
    if (!on()) return res.status(404).json({ error: 'off', message: PHOTO_LINKS_OFF })
    try {
      return res.json(await work(req))
    } catch (error) {
      return refuse(res, error)
    }
  }
  // Only a page of this address sends these: a browser names where a request came from, and another site's is refused.
  const sameSite = (req, res, next) => (['same-origin', 'none', undefined].includes(req.get('sec-fetch-site')) ? next() : res.status(403).json({ error: 'forbidden', message: 'Open the link itself to add photos.' }))
  // The link is checked before a byte of the photo is read, so a closed one costs nothing.
  const known = async (req, res, next) => {
    if (!on()) return res.status(404).json({ error: 'off', message: PHOTO_LINKS_OFF })
    try {
      await links.visit(req.params.token)
      return next()
    } catch (error) { return refuse(res, error) }
  }
  const photoBody = express.raw({ type: () => true, limit: maxBytes })
  const json = express.json({ limit: '4kb' })

  router.get('/:token', async (req, res) => {
    const nonce = randomBytes(18).toString('base64url')
    res.set(photoPageHeaders(nonce))
    if (!on()) return res.status(404).send(closedPage(PHOTO_LINKS_OFF))
    try {
      const { slateId, left, aDay } = await links.visit(req.params.token)
      text ??= await script()
      return res.send(photoPage({ name: await nameOf(slateId), aDay, left, script: text, nonce }))
    } catch (error) {
      if (error?.name === 'PhotoLinkError') return res.status(error.status).send(closedPage(error.message))
      log('page failed', { name: error?.name })
      return res.status(500).send(closedPage('This page did not load. Try again in a moment.'))
    }
  })

  // Photos are on their way for as long as each phone's connection takes, so many may be; only `busy` are worked on at once,
  // the others wait their turn. One still not whole after `slow` is let go, so a stalled phone never keeps a place.
  router.post('/:token/add', sameSite, known, (req, res, next) => {
    if (arriving >= busy * 4) return res.status(503).set('Retry-After', '5').json({ error: 'busy', message: 'Many photos are arriving right now. Trying again.' })
    arriving += 1
    let over = false
    const late = setTimeout(() => { if (!req.complete) req.destroy() }, slow)
    const done = () => { if (!over) { over = true; arriving -= 1; clearTimeout(late) } }
    res.once('finish', done)
    res.once('close', done)
    return next()
  }, photoBody, answer((req) => inTurn(() => links.add(req.params.token, {
    bytes: Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0),
    visitor: req.get('x-photo-visitor'),
    from: fromHeader(req.get('x-photo-from')),
    address: addressOf(req),
  }))))
  router.post('/:token/take-back', sameSite, json, answer(async (req) => {
    await links.takeBack(req.params.token, { photoId: req.body?.id, key: req.body?.key })
    return { ok: true }
  }))
  router.post('/:token/report', sameSite, json, answer(async (req) => {
    await links.report(req.params.token, { visitor: req.body?.visitor, address: addressOf(req), reason: req.body?.reason })
    return { ok: true }
  }))
  // A body that could not be read (too large, not JSON) is answered in the same shape.
  router.use((error, req, res, _next) => refuse(res, error))
  return router
}

// A header carries plain letters only, so the page sends the name percent-encoded.
function fromHeader(value) {
  try { return decodeURIComponent(String(value ?? '')) } catch { return '' }
}

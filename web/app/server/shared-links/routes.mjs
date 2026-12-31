// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The addresses of a shared link, ahead of the app's page. Each asks the database whether the link is on (core.open)
// before anything is answered, also when the visitor's browser holds the file already:
//   GET  /s/<id>                                   the page
//   GET  /s/<id>/present                           the app's player with its presentation
//   GET  /s/<id>/diagram.png | .svg | .pdf         a file, shown (?dl=1: saved; &ready=1: only whether it is made yet)
//   GET  /s/<id>/slides.pptx                       the PowerPoint file, saved
//   GET  /s/<id>/card.png                          the small picture shown where the link is pasted (?of=present: its presentation's)
//   GET  /s/<id>/copy                              the app's page that makes a copy
//   POST /s/<id>/open                              a person has had the page before them (counted, never who)
// A link that is off answers 410 in every form; one that is not there 404. No Meteor: what it needs is passed in.
import { EXPORT_SVG_CSP, STORED_FILE_CSP } from '../common/stored-file-headers.mjs'
import { LINK_WORDS } from './core.mjs'
import { FILE_TYPES, FilesBusyError, LATE_FORMS } from './files.mjs'
import { FILE_FORMS, savedName } from './handover.mjs'
import { LINK_PICTURE_FIELDS } from '../common/shared-picture.mjs'
import { pageHeaders, pageOf, sayPage, sharedPage } from './page.mjs'

const PARTS = new Set(['', 'present', 'copy', 'card.png', 'open', ...Object.keys(FILE_FORMS)])
const STATES = { off: [410, LINK_WORDS.off], ended: [410, LINK_WORDS.ended], unknown: [404, LINK_WORDS.unknown], unavailable: [404, LINK_WORDS.unavailable], paused: [404, LINK_WORDS.unavailable] }
// a PDF is ours, made of pictures; a sandboxed one is not shown by a browser's own reader
const PDF_CSP = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"
export const MAKING = 'Getting your file ready'
const PREFETCH = /prefetch|prerender/i

/** The two pages of the app's own (client/main.jsx): checked here, then handed on. */
export const APP_PAGES = Object.freeze(['present', 'copy'])

/**
 * links: createSharedLinks(). files: createLinkFiles(). over(req): whether this address asks too often. count(step, kind,
 * link, req): the counters. start: whether visitors are offered a slate of their own where they may not copy this one.
 * report: where a page can be reported, or null. waitMs: how long a visitor's request waits for a file being drawn before
 * it is told to look again. pictures: createSharedPictures(), which draws the card; without it, the one made with the link.
 */
export function createSharedRoutes({ links, files, origin, over = () => false, count = () => {}, start = false, report = null, waitMs = 8000, slowMs = 10000, pictures = null, log = () => {} }) {
  const send = (req, res, status, headers, body = '') => {
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
    res.statusCode = status
    res.end(req.method === 'HEAD' ? undefined : body)
  }
  const html = (req, res, status, body, more = {}) => send(req, res, status, { ...pageHeaders(), ...more }, body)
  // a picture asked for by a page or a chat gets words, not a document
  const wantsPage = (req) => /text\/html/i.test(String(req.headers.accept || ''))
  const say = (req, res, status, title, { words = '', more = {}, refresh = null } = {}) =>
    wantsPage(req) ? html(req, res, status, sayPage(title, words, { refresh }), more) : send(req, res, status, { ...pageHeaders(), 'Content-Type': 'text/plain; charset=utf-8', ...more }, `${title}${words ? ` ${words}` : ''}\n`)
  const updating = (req, res) => say(req, res, 503, 'One moment', { words: 'This link is being updated.', refresh: 2, more: { 'Retry-After': '2' } })
  const soon = (asked, ms = slowMs) => {
    let timer
    const late = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('no answer in time')), ms) })
    return Promise.race([asked, late]).finally(() => clearTimeout(timer))
  }
  const tell = (...args) => { try { count(...args) } catch { /* never in the visitor's way */ } }

  const fileHeaders = ({ name, form, save, etag }) => ({
    'Content-Type': FILE_TYPES[form],
    // kept by nobody between: a browser may hold it, and asks again before it is shown
    'Cache-Control': 'private, no-cache, no-transform',
    'CDN-Cache-Control': 'no-store',
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': form === 'svg' ? EXPORT_SVG_CSP : form === 'pdf' ? PDF_CSP : STORED_FILE_CSP,
    'Content-Disposition': `${save ? 'attachment' : 'inline'}; filename="${savedName(name, form === 'card' ? 'png' : form)}"`,
  })
  const holds = (req, etag) => String(req.headers['if-none-match'] || '').split(',').map((tag) => tag.trim().replace(/^W\//, '')).includes(etag)

  /**
   * The card as it is drawn for a chat, or false: the one kept with the link stands in (it cannot be drawn just now, or shows its
   * maker's photos). That one shows the whole slate, so a link that gives only its presentation has our mark in its place.
   */
  async function sendCard(req, res, link, url) {
    const alone = link.forms.includes('present') && !link.forms.includes('view'), present = alone || (link.forms.includes('present') && url.searchParams.get('of') === 'present')
    const instead = () => {
      if (alone) send(req, res, 302, { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', Location: `${origin()}/brand/link-card.png` })
      return alone
    }
    if (!pictures) return instead()
    const kept = await soon(links.versionOf(link, { name: 1, 'files.card.app': 1 }))
    if (!kept || (kept.files?.card?.app && !alone)) return instead()
    const found = await soon(pictures.link(link, () => links.versionOf(link, LINK_PICTURE_FIELDS), { present })).catch(() => null)
    if (!found) return instead()
    const headers = fileHeaders({ name: kept.name, form: 'card', save: false, etag: found.etag })
    if (holds(req, found.etag)) send(req, res, 304, headers)
    else send(req, res, 200, { ...headers, 'Content-Length': found.png.length }, found.png)
    return true
  }

  async function sendFile(req, res, { link, version, form, save, shownHere = false }) {
    const file = version.files[form]
    const etag = `"${link._id}.${link.version}.${form}.${file.sha256.slice(0, 16)}"`
    const headers = fileHeaders({ name: version.name, form, save, etag })
    if (holds(req, etag)) return send(req, res, 304, headers)
    if (req.method === 'HEAD') return send(req, res, 200, { ...headers, 'Content-Length': file.size })
    const got = await soon(files.read(file), 30000)
    // brought up to date between the two reads: the new file is there at the next one
    if (!got) return updating(req, res)
    res.once('close', got.release)
    // saved, or shown somewhere (a chat, a page of somebody's own). Our own page shows the PNG too (?v=): that is an open
    if (form !== 'card' && (save || !shownHere) && !req.headers.range && !PREFETCH.test(`${req.headers.purpose || ''} ${req.headers['sec-purpose'] || ''}`)) tell('link-file', save ? form : `${form}-shown`, link, req)
    return send(req, res, 200, { ...headers, 'Content-Length': got.bytes.length }, got.bytes)
  }

  async function file(req, res, opened, form, url) {
    const { link } = opened
    if (form !== 'card' && !link.forms.includes(form) && !(form === 'png' && link.forms.includes('view'))) return say(req, res, 404, LINK_WORDS.unavailable)
    const save = form === 'pptx' || url.searchParams.get('dl') === '1'
    const read = () => soon(links.versionOf(link, { name: 1, files: 1 }))
    let version = await read()
    if (version && LATE_FORMS.includes(form) && files.stateOf(version.files?.[form]) !== 'ready') {
      if (req.method !== 'HEAD') {
        const drawing = await files.start(version, form)
        if (drawing) await Promise.race([drawing, new Promise((resolve) => { setTimeout(resolve, waitMs) })])
      }
      version = await read()
      const state = files.stateOf(version?.files?.[form])
      if (version && state !== 'ready') {
        if (state === 'large') return say(req, res, 413, 'This slate is too large for this file', { words: 'Its page and its PNG show all of it.' })
        if (state === 'failed') return say(req, res, 503, "This file couldn't be made", { words: 'Try again in a few minutes.', more: { 'Retry-After': '600' } })
        return say(req, res, 202, MAKING, { words: 'It takes a few seconds the first time.', refresh: 3, more: { 'Retry-After': '3' } })
      }
    }
    if (!version) return updating(req, res)
    if (!version.files?.[form]) return say(req, res, 404, LINK_WORDS.unavailable)
    // the page asks before it saves, so a file being made never takes the drawing away
    if (url.searchParams.get('ready') === '1') return send(req, res, 204, { 'Cache-Control': 'no-store', 'CDN-Cache-Control': 'no-store' })
    return sendFile(req, res, { link, version, form, save, shownHere: url.searchParams.has('v') })
  }

  async function handle(req, res, next) {
    const url = new URL(req.originalUrl || req.url, 'http://shared.invalid')
    const parts = url.pathname.replace(/\/+$/, '').split('/').slice(1)
    if (parts[0] !== 's') return next()
    const part = parts[2] || ''
    if (parts.length < 2 || parts.length > 3 || !PARTS.has(part)) return say(req, res, 404, LINK_WORDS.unknown)
    const posts = part === 'open'
    if (posts ? req.method !== 'POST' : req.method !== 'GET' && req.method !== 'HEAD') return send(req, res, 405, { Allow: posts ? 'POST' : 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }, 'Not here.\n')
    if (over(req)) return say(req, res, 429, 'Too many requests', { words: 'Try again in a minute.', more: { 'Retry-After': '60' } })
    const opened = await soon(links.open(parts[1]))
    if (opened.state !== 'on') return say(req, res, STATES[opened.state][0], STATES[opened.state][1])
    const { link } = opened
    if (posts) {
      const site = String(req.headers['sec-fetch-site'] || 'same-origin')
      const form = url.searchParams.get('form') === 'present' ? 'present' : 'view'
      if (site === 'same-origin' && link.forms.includes(form)) tell('link-open', form, link, req)
      return send(req, res, 204, { 'Cache-Control': 'no-store', 'CDN-Cache-Control': 'no-store' })
    }
    if (part === 'card.png') return (await sendCard(req, res, link, url)) || file(req, res, opened, 'card', url)
    if (Object.hasOwn(FILE_FORMS, part)) return file(req, res, opened, FILE_FORMS[part], url)
    const copy = links.copyOf(opened)
    if (part === 'copy' ? !copy : part === 'present' ? !link.forms.includes('present') : !link.forms.includes('view')) return say(req, res, 404, LINK_WORDS.unavailable)
    if (APP_PAGES.includes(part)) {
      res.setHeader('X-Robots-Tag', 'noindex')
      res.setHeader('Referrer-Policy', 'no-referrer')
      return next()
    }
    const version = await soon(links.pageVersionOf(link))
    if (!version) return updating(req, res)
    return html(req, res, 200, sharedPage(pageOf({ link, version, copy, start, report, origin: origin() })))
  }

  return (req, res, next) => handle(req, res, next).catch((error) => {
    if (!(error instanceof FilesBusyError)) log('[shared-links] page', error?.message)
    if (res.headersSent) return res.end()
    return say(req, res, 503, 'One moment', { words: 'Slatebox is busy. Try again shortly.', more: { 'Retry-After': '5' } })
  })
}

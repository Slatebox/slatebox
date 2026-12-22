// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The addresses of /map, ahead of the app's page:
//   GET /map                          the box to paste a repository into, and examples (?repo= goes to its map)
//   GET /map/<owner>/<repo>           its map
//   GET /map/<owner>/<repo>/embed     the map alone, for a frame (?theme=light|dark)
//   GET /map/<owner>/<repo>/badge.svg the README badge: the same picture for all, so it reads nothing
//   GET /map/<owner>/<repo>/og.png    the picture a link shows
//   GET /map/<owner>/<repo>/state     { state }: whether a map being made is ready
//   /map/<owner>/<repo>/copy          the app's page (imports/ui/pages/MapCopy.jsx): a copy as a slate
// Nothing here stores anything for a visit. No Meteor: what it needs is passed in, so the tests run it on plain objects.
import { mapPath, parseRepo, repoKey, repoOf } from '../../imports/api/common/repo-map/address.mjs'
import { BADGE, EXAMPLES, embedPage, indexPage, isWhole, mapPage, pageHeaders, problemPage, workingPage } from './page.mjs'
import { withoutTrailingSlashes } from '../../imports/api/common/trailing-slashes.mjs'

const THEMES = new Set(['light', 'dark'])
const PARTS = new Set(['', 'embed', 'badge.svg', 'og.png', 'state', 'copy'])
// programs that show a link's title and picture, and search engines: they ask once, so they wait for the map
const READER = /bot\b|bot\/|crawler|spider|facebookexternalhit|slack|discord|telegram|whatsapp|twitter|linkedin|embedly|iframely|preview|skype|teams|pinterest|mastodon|bluesky/i

/**
 * maps: createRepoMaps(). picture(value): its PNG. allowed(key, cost, perMinute): whether an address may ask again now.
 * blocked(at): its owner asked for no map (asked on every request: a removal holds from the next one). count(step, kind, req): the growth counters.
 */
export function createMapRoutes({ maps, on = () => true, origin, contact, picture, blocked = () => false, allowed = () => true, addressOf = () => '', count = () => {}, examples = EXAMPLES, waitMs = 900, readerMs = 7000, stateMs = 8000, slowMs = 10000, log = () => {} }) {
  const send = (req, res, status, headers, body) => {
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
    res.statusCode = status
    res.end(req.method === 'HEAD' ? undefined : body)
  }
  const html = (req, res, status, body, options, more = {}) => send(req, res, status, { ...pageHeaders(options), ...more }, body)
  const text = (req, res, status, words) => send(req, res, status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, words)
  const goTo = (req, res, to) => send(req, res, 302, { Location: to, 'Cache-Control': 'no-store' }, '')
  // a database that does not answer: its visitor is told, and no request waits without end
  const soon = (asked, ms = slowMs) => {
    let timer
    const late = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('no answer in time')), ms) })
    return Promise.race([asked, late]).finally(() => clearTimeout(timer))
  }
  const tell = (step, kind, req) => { try { count(step, kind, req) } catch { /* never in the page's way */ } }

  async function index(req, res, query) {
    const asked = query.get('repo')
    if (asked !== null) {
      const at = parseRepo(asked)
      if (at) return goTo(req, res, mapPath(at.repo))
    }
    const shown = new Map()
    const out = new Set()
    await Promise.all(examples.map(async (repo) => {
      if (await soon(blocked(parseRepo(repo)))) return out.add(repo)
      const found = await soon(maps.peek(parseRepo(repo))).catch(() => null)
      if (found?.value.layouts) shown.set(repo, found.value.map.sha)
    }))
    // an example nobody has opened yet is made behind the page, for a later visit, when nobody waits for one
    if (shown.size + out.size < examples.length) maps.prepare(examples).catch(() => {})
    return html(req, res, asked === null ? 200 : 400, indexPage({ origin: origin(), wrong: asked === null ? null : asked.slice(0, 200), examples: examples.filter((r) => !out.has(r)), shown }), { index: asked === null })
  }

  async function handle(req, res, next) {
    const url = new URL(req.originalUrl || req.url, 'http://map.invalid')
    const parts = withoutTrailingSlashes(url.pathname).split('/').slice(1)
    if (parts[0] !== 'map') return next()
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(req, res, 405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' }, 'Only GET.')
    const part = parts[3] || ''
    const embed = part === 'embed'
    const theme = THEMES.has(url.searchParams.get('theme')) ? url.searchParams.get('theme') : null
    const problem = (code, at = null, more = {}, wait = 0) => {
      const page = problemPage(code, { at, origin: origin(), embed, theme, wait })
      return html(req, res, page.status, page.html, { embed }, more)
    }
    if (!on()) return ['', 'embed', 'copy'].includes(part) ? problem('off') : text(req, res, 404, 'Maps are turned off on this server.')
    if (parts.length === 1) return index(req, res, url.searchParams)
    const at = parts.length <= 4 && PARTS.has(part) ? repoOf(parts[1], parts[2] ?? '') : null
    if (!at) return problem('not_found')
    if (part === 'badge.svg') {
      if (await soon(blocked(at))) return text(req, res, 404, 'There is no map of this repository.')
      tell('map-badge', null, req)
      // GitHub's picture proxy keeps it this long, so a busy README asks once an hour, not once a reader. (It says
      // nothing of the repository; a removal ends it within the hour.)
      return send(req, res, 200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'CDN-Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'Access-Control-Allow-Origin': '*' }, BADGE)
    }
    if (part === 'copy') {
      if (await soon(blocked(at))) return problem('blocked', at)
      res.setHeader('X-Robots-Tag', 'noindex')
      return next()
    }
    const address = addressOf(req)
    // (an address many people share is held by the limits for everyone)
    if (address !== null && !allowed(address, part === 'og.png' ? 5 : 1, 240)) return part === 'og.png' || part === 'state' ? text(req, res, 429, 'Too many requests. Try again in a minute.') : problem('many', at, { 'Retry-After': '60' })
    const reader = READER.test(String(req.headers['user-agent'] || ''))
    const check = part === '' && url.searchParams.get('check') === '1' && !reader
    const wait = check ? readerMs : part === 'state' ? stateMs : part === 'og.png' || reader ? readerMs : waitMs
    const answer = await soon(maps.get(at, { address, check, waitMs: wait }), wait + slowMs)
    if (part === 'state') return send(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, JSON.stringify({ state: answer.state, ...(answer.wait && { wait: answer.wait }) }))
    if (part === 'og.png') {
      if (answer.state !== 'ready' || !answer.value.layouts) return text(req, res, 404, 'There is no picture of this map.')
      const png = await picture(answer.value)
      return send(req, res, 200, { 'Content-Type': 'image/png', // (kept by whoever shows it for a moment, never by a cache in front of this server: a removal must hold at once)
        'Cache-Control': 'public, max-age=300', 'CDN-Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, png)
    }
    if (answer.state === 'working') return html(req, res, 200, workingPage(at, { origin: origin(), embed, theme, wait: answer.wait }), { embed })
    if (answer.state === 'problem') return problem(answer.code, at, answer.retryAfter ? { 'Retry-After': String(answer.retryAfter) } : {}, answer.retryAfter)
    if (check) return goTo(req, res, mapPath(answer.repo))
    // renamed on GitHub: the address it has now
    if (repoKey(answer.repo) !== repoKey(at.repo)) return goTo(req, res, `${mapPath(answer.repo)}${embed ? `/embed${theme ? `?theme=${theme}` : ''}` : ''}`)
    if (!reader) tell('map-view', embed ? 'embed' : 'page', req)
    return embed
      ? html(req, res, 200, embedPage(answer.value, { origin: origin(), theme }), { embed })
      : html(req, res, 200, mapPage(answer.value, { origin: origin(), contact: contact() }), { index: isWhole(answer.value) })
  }

  return (req, res, next) => handle(req, res, next).catch((error) => {
    log('[repo-map] page', error?.message)
    if (res.headersSent) return res.end()
    const page = problemPage('failed', { origin: origin() })
    return html(req, res, page.status, page.html)
  })
}

/** The PNGs drawn lately, so a link shared widely is drawn once. draw(value) → Buffer */
export function keepPictures(draw, { keep = 60 } = {}) {
  const kept = new Map()
  return (value) => {
    const id = `${repoKey(value.map.repo)}@${value.map.sha}`
    if (!kept.has(id)) kept.set(id, draw(value).catch((error) => { kept.delete(id); throw error }))
    const made = kept.get(id)
    kept.delete(id)
    kept.set(id, made)
    if (kept.size > keep) kept.delete(kept.keys().next().value)
    return made
  }
}

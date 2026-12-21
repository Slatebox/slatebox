// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The pages of /map: whole HTML documents the server sends, with the map drawn in the first one, so it is there before
// any script and needs none of the app. One small script (page-script.mjs) adds panning, zooming and the card that
// shows the code behind a box or a line. Every name on them was written by a stranger: each goes through esc(), the
// policy allows this one script by its hash and no other address, and every link out is built here, to github.com. Pure.
import { createHash } from 'node:crypto'
import { ROLE_WORDS } from '../../imports/api/common/repo-map/part-role.mjs'
import { esc, mapSvg, plain, themeCss } from '../../imports/api/common/repo-map/svg.mjs'
import { mapPath, sourceUrl } from '../../imports/api/common/repo-map/address.mjs'
import { boxUrl } from '../../imports/api/common/repo-map/slate.mjs'
import { SCRIPT } from './page-script.mjs'
import { STYLE } from './page-style.mjs'

export const EXAMPLES = Object.freeze(['GoogleCloudPlatform/microservices-demo', 'kubernetes/kubernetes', 'mastodon/mastodon', 'rails/rails', 'dotnet/eShop', 'excalidraw/excalidraw'])
export const CONTACT = 'https://slatebox.com/contact/'

const THEME = `:root{${themeCss('light')}}@media(prefers-color-scheme:dark){:root:not([data-theme=light]){${themeCss('dark')}}}:root[data-theme=dark]{${themeCss('dark')}}`
const CSS = THEME + STYLE
const HASH = createHash('sha256').update(SCRIPT).digest('base64')
export const FONT = '/fonts/manrope/manrope-latin-wght-normal.woff2'

/** The headers of every page here. embed: the map alone, which other sites may frame. */
export function pageHeaders({ embed = false, index = false } = {}) {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    // no-transform: a proxy in front must not rewrite the page's script (its hash would no longer match)
    'Cache-Control': 'no-cache, no-transform',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    ...(!index && { 'X-Robots-Tag': 'noindex' }),
    ...(!embed && { 'X-Frame-Options': 'DENY' }),
    'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; script-src 'sha256-${HASH}'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors ${embed ? '*' : "'none'"}`,
  }
}

const short = (sha) => String(sha).slice(0, 7)
const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
const LOGO = '<svg class="logo" viewBox="-25 -23 50 46" aria-hidden="true"><path d="M16.5 15.4H1.6v7.4h14.9ZM-1.6-18h-14.9v7.4h14.9ZM16.5-2.6H1.6v14.9h14.9ZM-1.6-7.4H-25v21.3h23.4ZM25-22.8H1.6v17H25Z"/></svg>'
const X = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'

const form = ({ value = '', big = false } = {}) => `<form class="ask${big ? ' big' : ''}" action="/map" method="get" role="search"><label class="sr" for="repo">A public GitHub repository</label><input id="repo" name="repo" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" required maxlength="500" placeholder="${big ? 'github.com/owner/repo' : 'Map another repo: owner/repo'}" value="${esc(value)}"><button type="submit">Map it</button></form>`

function head({ title, description = '', origin, path = null, image = null, index = false, refresh = null }) {
  const tags = [
    '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${esc(title)}</title>`, `<meta name="description" content="${esc(description)}">`,
    ...(index ? [] : ['<meta name="robots" content="noindex">']),
    ...(path ? [`<link rel="canonical" href="${esc(origin + path)}">`, `<meta property="og:url" content="${esc(origin + path)}">`] : []),
    '<meta property="og:type" content="website">', '<meta property="og:site_name" content="Slatebox">',
    `<meta property="og:title" content="${esc(title)}">`, `<meta property="og:description" content="${esc(description)}">`,
    ...(image ? [`<meta property="og:image" content="${esc(image.url)}">`, '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">', `<meta property="og:image:alt" content="${esc(image.alt)}">`, '<meta name="twitter:card" content="summary_large_image">'] : ['<meta name="twitter:card" content="summary">']),
    ...(refresh ? [`<noscript><meta http-equiv="refresh" content="${refresh}"></noscript>`] : []),
    '<link rel="icon" href="/images/yellow_favicon.png">', `<link rel="preload" href="${FONT}" as="font" type="font/woff2" crossorigin>`,
    `<style>${CSS}</style>`,
  ]
  return `<head>${tags.join('')}</head>`
}
const doc = (headHtml, body, { theme = null, cls = '' } = {}) => `<!DOCTYPE html><html lang="en"${theme ? ` data-theme="${theme}"` : ''}>${headHtml}<body${cls ? ` class="${cls}"` : ''}>${body}<script data-cfasync="false">${SCRIPT}</script></body></html>`
const bar = (right = '', ask = '') => `<header class="bar"><a class="brand" href="/" aria-label="Slatebox">${LOGO}<b>Slatebox</b></a>${ask}<div class="right">${right}</div></header>`
/** A wait in words: never shorter than it is. */
export const waitWords = (seconds) => (seconds < 50 ? 'less than a minute' : seconds < 5400 ? `about ${count(Math.ceil(seconds / 60), 'minute')}` : `about ${count(Math.ceil(seconds / 3600), 'hour')}`)
const footOf = (more = '') => `<footer class="foot"><span>Slatebox is a free, open source team canvas.</span><a href="https://github.com/slatebox/slatebox" rel="noopener">Source on GitHub</a>${more}</footer>`
const foot = footOf('<a href="/map">Map a repo</a>')

const VERB = { uses: 'uses', connects: 'connects to', keeps: 'keeps its data in', client: 'uses', calls: 'calls' }
const LEGEND = { way: 'Main path', uses: 'Uses its code', connects: 'Connects to it', keeps: 'Keeps data in it', client: 'Has a client for it', calls: 'Calls it' }

const evidence = (map, at) => (at || []).slice(0, 6).map((a) => ({ u: sourceUrl(map.repo, map.sha, a.file, a.line > 1 ? a.line : null), t: plain(a.line > 1 ? `${a.file}:${a.line}` : a.file), ...(a.why && { w: a.why }) }))

const labelOf = (b) => (b.kind === 'more' ? 'Also here' : b.label || ROLE_WORDS[b.role] || ROLE_WORDS.library)
/** What the card shows for each box and line: plain words and links, put on the page as text by its script. */
export function factsOf(map, layout) {
  const names = new Map(map.boxes.map((b) => [b.id, b.name]))
  const boxes = {}
  for (const b of map.boxes) {
    const facts = [b.language, b.files ? count(b.files, 'code file') : null, b.users ? `used by ${count(b.users, 'part')} here` : null].filter(Boolean).join(' · ')
    const step = (map.way || []).indexOf(b.id) + 1
    const why = [step ? `Step ${step} of the main path.` : '', b.kind === 'part' && b.by && b.role !== 'library' ? `Shown as ${labelOf(b)} because ${/^its (?:name|own words)$/.test(b.by.words) ? 'of ' : ''}${b.by.words}.` : ''].filter(Boolean).join(' ')
    boxes[b.id] = { t: plain(b.name), k: labelOf(b), n: facts, r: plain(why), a: plain(b.about?.text || b.words || (b.kind === 'more' ? b.names.join(', ') : '')), u: boxUrl(map, b), d: plain(b.dir || ''), e: evidence(map, b.at) }
  }
  const lines = layout.lines.map((l) => ({ t: plain(`${names.get(l.from)} ${VERB[l.kind]} ${names.get(l.to)}${l.both ? ', and the other way' : ''}`), k: 'Connection', n: l.kind === 'uses' ? count(l.places || l.at.length || 1, 'place') + ' in the code' : '', e: evidence(map, [...(l.at || []), ...(l.back?.at || (Array.isArray(l.back) ? l.back : []))]) }))
  return { boxes, lines }
}
// JSON inside the page: no tag, comment or line separator of it can end the element it is in
export const inlineJson = (value) => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)

function stage({ map, layouts }) {
  const look = { theme: 'auto', draw: true, pickable: true }
  const kinds = [...new Set(layouts.wide.lines.map((l) => (l.way ? 'way' : l.kind)))].sort((a, b) => (b === 'way') - (a === 'way'))
  const zoom = '<div class="zoom" role="group" aria-label="Zoom"><button type="button" data-zoom="in" aria-label="Zoom in">+</button><button type="button" data-zoom="out" aria-label="Zoom out">&minus;</button><button type="button" data-zoom="fit" aria-label="Fit the whole map">Fit</button></div>'
  const legend = kinds.length ? `<ul class="legend" aria-label="What the lines mean">${kinds.map((k) => `<li><i class="k-${k}"></i>${LEGEND[k]}</li>`).join('')}</ul>` : ''
  return `<section class="stage" id="stage" aria-label="The map. Press a box or a line to see the code behind it.">`
    + `<div class="view wide" data-facts="wide">${mapSvg(map, layouts.wide, look)}</div><div class="view tall" data-facts="tall">${mapSvg(map, layouts.tall, look)}</div>`
    + `${zoom}${legend}<aside class="card" id="card" hidden aria-live="polite"><div class="card-top"><p class="kind"></p><button type="button" class="x" data-close aria-label="Close">${X}</button></div><h2></h2><p class="facts"></p><p class="words"></p><p class="why"></p><p class="seen">Seen in</p><ul class="proof"></ul><a class="open" target="_blank" rel="noopener nofollow">Open on GitHub</a></aside>`
    + `<script type="application/json" id="facts">${inlineJson({ wide: factsOf(map, layouts.wide), tall: { lines: factsOf(map, layouts.tall).lines } })}</script></section>`
}

const left = (map) => {
  const l = map.left || {}
  const parts = [l.tests && 'tests', l.generated && 'generated files', l.tooling && 'build tools', l.examples && 'examples', l.vendored && 'copied-in code', l.docs && 'docs'].filter(Boolean)
  return parts.length ? `Left out: ${parts.join(', ')}.` : ''
}
export const badgeMarkdown = (origin, repo) => `[![Architecture map · Slatebox](${origin}${mapPath(repo)}/badge.svg)](${origin}${mapPath(repo)})`
export const embedCode = (origin, repo) => `<iframe src="${origin}${mapPath(repo)}/embed" title="Architecture map of ${repo}" width="960" height="600" style="border:0;max-width:100%" loading="lazy" allowfullscreen></iframe>`

/** How little was found, said plainly, or ''. */
function thin(map) {
  if (map.truncated) return 'This repository is larger than Slatebox reads in one go, so some of it is missing from this map.'
  const parts = map.boxes.filter((b) => b.kind === 'part').length
  if (parts >= 3) return ''
  return parts ? `Slatebox found only ${count(parts, 'part')} here: ${count(map.files.code, 'code file')} in ${map.languages.map((l) => l.name).slice(0, 3).join(', ') || 'languages it does not read yet'}. This is all it could show from the source.` : ''
}

export function summaryOf(map) {
  const parts = map.boxes.filter((b) => b.kind === 'part' || b.kind === 'more').length
  const around = map.boxes.length - parts
  return `${count(parts, 'part')}${around ? `, ${count(around, 'store or service', 'stores and services')}` : ''} and ${count(map.lines.length, 'connection')}, each linked to the code that shows it.`
}

const dayOf = (at) => new Date(at || 0).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
const removal = (contact) => (contact ? `Is this your repository, and you would rather it had no map? <a href="${esc(contact)}" rel="noopener">Ask for its removal</a>.` : 'Is this your repository, and you would rather it had no map? Ask whoever runs this server.')

/** The map's page. value: { map, layouts, madeAt }. */
export function mapPage(value, { origin, contact = CONTACT } = {}) {
  const { map, layouts } = value
  const [owner, name] = map.repo.split('/')
  if (!layouts || !map.boxes.length) return nothingPage(map, { origin, contact })
  const path = mapPath(map.repo)
  const description = `${map.about?.text ? `${String(map.about.text).replace(/[.\s]+$/, '')}. ` : ''}${summaryOf(map)}`
  const image = { url: `${origin}${path}/og.png?v=${short(map.sha)}`, alt: `Architecture map of ${map.repo}` }
  const note = thin(map)
  const chips = [...map.languages.slice(0, 3).map((l) => `<li>${esc(l.name)}</li>`), `<li>${count(map.files.read, 'file')} read</li>`, `<li><a href="https://github.com/${esc(map.repo)}/commit/${esc(map.sha)}" rel="noopener nofollow">${esc(map.branch)} @ ${esc(short(map.sha))}</a></li>`].join('')
  const list = map.boxes.map((b) => `<li><a href="${esc(boxUrl(map, b))}" rel="noopener nofollow">${esc(b.name)}</a> <span>${esc(labelOf(b))}${b.about?.text ? `: ${esc(b.about.text)}` : ''}</span></li>`).join('')
  const copyBox = (id, label, text) => `<div class="code"><code id="${id}">${esc(text)}</code><button type="button" data-copy="${id}">${label}</button></div>`
  const body = bar(`<code id="link" hidden>${esc(origin + path)}</code><button type="button" class="second" data-copy="link">Copy link</button><a class="primary" href="${esc(path)}/copy" rel="nofollow">Edit a copy</a>`, form())
    + `<main><div class="intro"><div><h1><a href="https://github.com/${esc(owner)}" rel="noopener nofollow">${esc(owner)}</a><span>/</span><wbr><a href="https://github.com/${esc(map.repo)}" rel="noopener nofollow">${esc(name)}</a></h1><p class="about">${esc(map.about?.text || 'How this repository is put together.')}</p><p class="by">Drawn by Slatebox from public source, not by the repository's owners. <a href="#about-map">About this map and its removal</a></p></div><ul class="chips">${chips}</ul></div>`
    + (note ? `<p class="note">${esc(note)}</p>` : '')
    + stage(value)
    + `<section class="cards" aria-label="Share this map">`
    + `<div class="panel"><h2>Put it in the README</h2><p>A badge that opens this map. <img src="${esc(path)}/badge.svg" width="196" height="20" alt="Architecture map · Slatebox" loading="lazy"></p>${copyBox('md', 'Copy Markdown', badgeMarkdown(origin, map.repo))}</div>`
    + `<div class="panel"><h2>Embed it</h2><p>A live map in your docs or wiki. It follows the default branch.</p>${copyBox('frame', 'Copy code', embedCode(origin, map.repo))}</div>`
    + `<div class="panel"><h2>Make it yours</h2><p>Open a copy as a slate: move things, add notes, draw on it and share it with your team. No account needed.</p><a class="primary" href="${esc(path)}/copy" rel="nofollow">Edit a copy</a></div></section>`
    + `<section class="plain" id="about-map"><h2>About this map</h2><p>${esc(`${summaryOf(map)} Drawn by rules from ${count(map.files.read, 'file')} of public source, with no model. What a part is said to be is quoted from the repository; its kind is worked out from names and imports, so it can be wrong. ${map.way?.length ? 'The numbered main path goes from where the program starts, by its strongest uses, to its database. ' : ''}${left(map)}`)}</p><p>It is generated from public source. It is not made or endorsed by the owners of ${esc(map.repo)}. ${removal(contact)}</p><p>Read from GitHub on ${esc(dayOf(value.madeAt))}. <a href="${esc(path)}?check=1" rel="nofollow">Check for a newer commit</a></p><details><summary>Everything on it, as a list</summary><ul class="list">${list}</ul></details></section></main>${foot}`
  return doc(head({ title: `${map.repo} architecture map`, description, origin, path, image, index: !note }), body)
}
export const isWhole = (value) => Boolean(value.layouts && value.map.boxes.length && !thin(value.map))

/** The map alone, for a frame on another page. theme: 'light', 'dark' or the reader's own. */
export function embedPage(value, { origin, theme = null } = {}) {
  const { map, layouts } = value
  const path = mapPath(map.repo)
  const link = `<a class="made" href="${esc(origin + path)}" target="_blank" rel="noopener"><b>${esc(map.repo)}</b><span>Architecture map, not made by its owners</span>${LOGO}<span>Slatebox</span></a>`
  const h = head({ title: `${map.repo} architecture map`, description: summaryOf(map), origin, path })
  return doc(h, layouts ? `${stage(value)}${link}` : `<main class="say"><h1>${esc(map.repo)}</h1><p>Nothing to draw yet.</p></main>${link}`, { theme, cls: 'embed' })
}

const SKETCH = `<svg class="sketch" viewBox="0 0 640 260" aria-hidden="true">${[[150, 92], [320, 92], [490, 92]].map(([x, y], i) => `<path style="--i:${i + 2}" d="M320 66V79H${x}V${y}" pathLength="1"/>`).join('')}${[[260, 20, 0], [90, 94, 2], [260, 94, 3], [430, 94, 4], [175, 188, 6], [345, 188, 7]].map(([x, y, i]) => `<rect style="--i:${i}" x="${x}" y="${y}" width="120" height="46" rx="12"/>`).join('')}</svg>`

/** While the repository is read: the page asks again by itself and shows the map when it is ready. */
export function workingPage(at, { origin, embed = false, theme = null, wait = 0 } = {}) {
  const path = mapPath(at.repo)
  const main = `<main class="say" data-wait="${esc(path)}/state"><h1>Mapping ${esc(at.repo)}</h1><p id="wait" role="status">${wait ? `Slatebox reads only so many new repositories an hour, so it does not crowd GitHub. Yours has a place in the line: ${waitWords(wait)}.` : 'Reading its public source from GitHub. This takes a few seconds.'}</p>${wait ? '<p>Keep this page open and the map will appear, or come back then. Maps already made open at once.</p>' : ''}${SKETCH}</main>`
  return doc(head({ title: `${at.repo} architecture map`, description: `An architecture map of github.com/${at.repo}, drawn from its public source.`, origin, path, refresh: Math.min(60, Math.max(4, wait)) }), embed ? main : bar('', form()) + main + foot, { theme, cls: embed ? 'embed' : '' })
}

const PROBLEMS = {
  not_found: [404, 'No public repository there', 'GitHub has no public repository at that address. It may be private, renamed or spelled another way.'],
  blocked: [404, 'No map for this repository', 'Its owner asked for it not to be mapped here.'],
  closed: [404, 'GitHub does not show this repository', 'GitHub says this repository is not open to the public right now.'],
  empty: [200, 'This repository is empty', 'There is nothing in it to draw yet. Push some code and come back.'],
  too_large: [200, 'Too large to map', 'Reading this repository takes more than Slatebox spends on one map.'],
  busy: [503, 'GitHub is busy', 'GitHub is not taking our requests right now, so no new maps are made for a while. Maps already made still open.'],
  full: [503, 'Many maps are being made', 'Slatebox reads only so many new repositories an hour, so it does not crowd GitHub, and the line is full. Maps already made still open.'],
  no_room: [503, 'Slatebox is busy', 'This server has no room to read a new repository right now. Maps already made still open.'],
  many: [429, 'That is a lot of maps', 'You have made many new maps in a short time. Maps already made still open.'],
  offline: [503, 'GitHub cannot be reached', 'This server cannot reach github.com right now, so it cannot read the repository.'],
  off: [404, 'Maps are turned off', 'Maps of GitHub repositories are turned off on this server.'],
  failed: [503, 'That did not work', 'Something went wrong while the repository was read. Try again in a few minutes.'],
}
export const problemWords = (code, wait = 0) => `${(PROBLEMS[code] || PROBLEMS.failed)[2]}${wait ? ` Try again in ${waitWords(wait)}.` : ''}`
/** → { status, html } */
export function problemPage(code, { at = null, origin, embed = false, theme = null, wait = 0 } = {}) {
  const [status, title] = PROBLEMS[code] || PROBLEMS.failed
  const words = problemWords(code, wait)
  const off = code === 'off'
  const again = ['busy', 'full', 'no_room', 'many', 'offline', 'failed'].includes(code) && at
  const main = `<main class="say"><h1>${esc(title)}</h1>${at ? `<p class="which">${esc(at.repo)}</p>` : ''}<p>${esc(words)}</p>${again ? `<a class="primary" href="${esc(mapPath(at.repo))}">Try again</a>` : ''}${off || embed ? '' : form({ big: true })}</main>`
  return { status, html: doc(head({ title, description: words, origin }), embed ? main : bar() + main + (off ? footOf() : foot), { theme, cls: embed ? 'embed' : '' }) }
}
function nothingPage(map, { origin, contact }) {
  const found = map.files.all ? `It has ${count(map.files.all, 'file')}, and ${map.files.code ? `${count(map.files.code, 'code file')}, too little to draw` : 'none is code Slatebox reads'}.` : ''
  return doc(head({ title: `${map.repo} architecture map`, description: 'Nothing to draw yet.', origin }), `${bar()}<main class="say"><h1>Nothing to draw yet</h1><p class="which">${esc(map.repo)}</p><p>${esc(`Slatebox found no parts in this repository. ${found}`)}</p><p>${removal(contact)}</p>${form({ big: true })}</main>${foot}`)
}

/** /map: the box to paste into, and examples. shown: repositories whose picture is ready. */
export function indexPage({ origin, wrong = null, examples = EXAMPLES, shown = new Map() } = {}) {
  const cards = examples.map((repo) => {
    const sha = shown.get(repo)
    const picture = sha ? `<img src="${esc(mapPath(repo))}/og.png?v=${esc(short(sha))}" width="1200" height="630" alt="" loading="lazy">` : SKETCH
    return `<li><a href="${esc(mapPath(repo))}"><span class="shot">${picture}</span><b>${esc(repo)}</b></a></li>`
  }).join('')
  const body = `${bar()}<main class="home"><h1>See how any repo fits together</h1><p class="lead">Paste a public GitHub repo. Get its architecture as a map you can explore, edit and share. No account, and every line links to the code that shows it.</p>${form({ big: true, value: wrong || '' })}${wrong !== null ? '<p class="wrong" role="alert">That is not a GitHub repository address. Try one like github.com/owner/repo.</p>' : ''}<section aria-label="Examples"><h2>Or open one of these</h2><ul class="shots">${cards}</ul></section><section class="plain"><h2>How it works</h2><p>Slatebox reads the repository's public source, finds its parts, and follows the imports, databases and services in the code. Rules do the drawing, so nothing on a map is made up: press any box or line to see the file and line behind it.</p><p>Tip: the address is the same as on GitHub. Put <code>${esc(origin.replace(/^https?:\/\//, ''))}/map/</code> before any <code>owner/repo</code>.</p></section></main>${foot}`
  return doc(head({ title: 'Map any GitHub repo · Slatebox', description: 'Paste a public GitHub repo and get its architecture as a map you can explore, edit and share. No account needed.', origin, path: '/map', index: wrong === null }), body)
}

/** The README badge: the same for every map, so it costs nothing to send and caches well. */
export const BADGE = '<svg xmlns="http://www.w3.org/2000/svg" width="196" height="20" role="img" aria-label="Architecture map · Slatebox"><title>Architecture map · Slatebox</title><clipPath id="r"><rect width="196" height="20" rx="3"/></clipPath><g clip-path="url(#r)"><path fill="#33443b" d="M0 0h122v20H0z"/><path fill="#fbcc88" d="M122 0h74v20h-74z"/></g><g fill="#fbcc88" transform="translate(13 10.2) scale(.23)"><path d="M16.5 15.4H1.6v7.4h14.9ZM-1.6-18h-14.9v7.4h14.9ZM16.5-2.6H1.6v14.9h14.9ZM-1.6-7.4H-25v21.3h23.4ZM25-22.8H1.6v17H25Z"/></g><g font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="24" y="14" fill="#fff" textLength="91" lengthAdjust="spacingAndGlyphs">Architecture map</text><text x="131" y="14" fill="#22332b" font-weight="700" textLength="56" lengthAdjust="spacingAndGlyphs">Slatebox</text></g></svg>'

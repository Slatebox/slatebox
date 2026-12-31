// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The pages of a shared link (/s/<id>): whole HTML documents the server sends, with none of the app, as /map's are
// (server/repo-map/page.mjs). The drawing comes first and nothing lies over it; one bar under it holds its name, Present,
// Download and a copy of one's own. pageOf() is what a page may know of a link, and nothing in it names the slate's
// address, its owner or who shared it. Every word from the slate goes through esc(); the one script (page-script.mjs) is
// allowed by its hash; a drawing is only ever shown in an <img>, where an SVG runs nothing.
//
// The drawing shown is always the PNG. An SVG in an <img> can load no font, so a slate whose words are text in it would
// read differently in each browser; the PNG was drawn once and is the same everywhere. Pure.
import { createHash } from 'node:crypto'
import { VIEWER_COPY_REF, VIEWER_COPY_WORDS, viewerStartHref } from '../../imports/api/common/viewer-copy.mjs'
import { plainColor } from '../../imports/api/common/svg-values.mjs'
import { esc } from '../../imports/api/common/repo-map/svg.mjs'
import { inOrder } from './core.mjs'
import { LATE_FORMS, tooLargeIn } from './files.mjs'
import { sharedUrl } from './handover.mjs'
import { SCRIPT } from './page-script.mjs'
import { FONT, STYLE } from './page-style.mjs'

const surfaceOf = (link) => (link.agentMade ? 'agentlink' : 'link')
const FILES = ['png', 'svg', 'pdf', 'pptx']

/**
 * What a page shows of an open link. link: core.open's; version: core.pageVersionOf's; copy: whether people may copy it.
 * start: whether this server offers its visitors a slate of their own (Slatebox Cloud). report: where to report the page.
 * → { id, name, forms, copy, in3d, agentMade, endsAt, size, background, words, steps, urls }
 */
export function pageOf({ link, version, copy = false, start = false, report = null, origin }) {
  const forms = inOrder(link.forms)
  const url = (form, options) => sharedUrl(origin, link._id, form, options)
  const png = version.files?.png
  const never = tooLargeIn(version)
  return {
    id: link._id,
    name: version.name,
    forms,
    copy,
    in3d: link.in3d === true,
    agentMade: link.agentMade === true,
    endsAt: link.endsAt ? new Date(link.endsAt).toISOString() : null,
    size: png?.width && png?.height ? { width: png.width, height: png.height } : null,
    background: plainColor(version.background),
    words: version.page.words,
    steps: forms.includes('present') ? version.page.steps : [],
    urls: {
      page: url('view'),
      picture: `${url('png')}?v=${link.version}`,
      card: `${url('card')}?v=${link.version}`,
      presentCard: `${url('card')}?v=${link.version}&of=present`,
      present: forms.includes('present') ? url('present') : null,
      // which kind of link brought somebody to their own copy is counted, never which link (viewer-copy.mjs)
      copy: copy ? `${url('copy')}?ref=${VIEWER_COPY_REF}&from=${surfaceOf(link)}` : null,
      start: !copy && start ? viewerStartHref(surfaceOf(link)) : null,
      report,
      files: forms.filter((form) => FILES.includes(form) && !never.includes(form)).map((form) => ({ form, url: url(form, { save: true }) })),
    },
  }
}

const HASH = createHash('sha256').update(SCRIPT).digest('base64')

export const pageHeaders = () => ({
  'Content-Type': 'text/html; charset=utf-8',
  // no-transform: a proxy in front must not rewrite the page's script (its hash would no longer match)
  'Cache-Control': 'private, no-store, no-transform',
  'CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; script-src 'sha256-${HASH}'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`,
})

const shell = ({ title, head = '', body, open = null }) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="robots" content="noindex">${head}<link rel="icon" href="/images/yellow_favicon.png"><link rel="preload" href="${FONT}" as="font" type="font/woff2" crossorigin><style>${STYLE}</style></head><body${open ? ` data-open="${esc(open)}"` : ''}>${body}<script data-cfasync="false">${SCRIPT}</script></body></html>`

const FILE_WORDS = { png: ['PNG', 'A picture'], svg: ['SVG', 'Sharp at any size'], pdf: ['PDF', 'To print'], pptx: ['PowerPoint', 'The slides'] }
const day = (iso) => new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
const pathOf = (url) => { const { pathname, search } = new URL(url); return pathname + search }
/** What a pasted link shows: the drawing's name and small picture. The page of the presentation says it too (startup.js). */
export const cardHead = (page, card = page.urls.card) => `<meta name="description" content="A diagram shared with Slatebox."><meta property="og:type" content="website"><meta property="og:site_name" content="Slatebox"><meta property="og:title" content="${esc(page.name)}"><meta property="og:url" content="${esc(page.urls.page)}"><meta property="og:image" content="${esc(card)}"><meta property="og:image:alt" content="${esc(page.name)}"><meta name="twitter:card" content="summary_large_image">`
/** The same on the page of its presentation. */
export const presentCardHead = (page) => cardHead(page, page.urls.presentCard)

function stage(page) {
  // the drawing's own ground, so its edge is not seen; a slate with no color of its own is drawn on white
  const size = page.size ? ` width="${page.size.width}" height="${page.size.height}"` : ''
  return `<section class="stage" id="stage" tabindex="0" aria-label="The drawing. Press + and - to zoom, and the arrow keys to move." style="background:${esc(page.background || '#fff')}"><img src="${esc(pathOf(page.urls.picture))}" alt="${esc(page.name)}"${size} draggable="false" fetchpriority="high"><p class="told" role="status" hidden></p></section>`
}
const fileLink = ({ form, url }, cls, inside) => `<a${cls ? ` class="${cls}"` : ''} href="${esc(pathOf(url))}" rel="nofollow" data-file="${form}"${LATE_FORMS.includes(form) ? ' data-late="1"' : ''}>${inside}</a>`
function download(files) {
  if (!files.length) return ''
  if (files.length === 1) return fileLink(files[0], 'do', `Download ${FILE_WORDS[files[0].form][0]}`)
  return `<details class="files"><summary class="do">Download</summary><ul class="menu">${files.map((file) => `<li>${fileLink(file, '', `${FILE_WORDS[file.form][0]}<small>${FILE_WORDS[file.form][1]}</small>`)}</li>`).join('')}</ul></details>`
}
function bar(page) {
  const { present, copy, start, files } = page.urls
  const own = copy ? `<a class="do first" href="${esc(pathOf(copy))}" rel="nofollow">${VIEWER_COPY_WORDS.copy}</a>` : start ? `<a class="do first" href="${esc(start)}" rel="nofollow">${VIEWER_COPY_WORDS.start}</a>` : ''
  const actions = [present ? `<a class="do${own ? '' : ' first'}" href="${esc(pathOf(present))}">Present</a>` : '', download(files), own].join('')
  const zoom = '<div class="zoom" role="group" aria-label="Zoom" hidden><button type="button" data-zoom="in" aria-label="Zoom in">+</button><button type="button" data-zoom="out" aria-label="Zoom out">&minus;</button><button type="button" data-zoom="fit" aria-label="Fit the whole drawing">Fit</button></div>'
  return `<div class="bar"><h1>${esc(page.name)}</h1>${zoom}${actions ? `<nav aria-label="This diagram">${actions}</nav>` : ''}</div>`
}
function foot(page) {
  const list = (words) => words.map((text) => `<li>${esc(text)}</li>`).join('')
  const steps = page.steps.map((step) => [step.kicker, step.caption].filter(Boolean).join(': ')).filter(Boolean)
  const said = [
    page.words.length ? `<ul class="list">${list(page.words)}</ul>` : '',
    steps.length ? `<p>The presentation</p><ol class="list">${list(steps)}</ol>` : '',
  ].join('')
  return `<footer class="foot"><span>Made with <a href="https://slatebox.com/" rel="noopener">Slatebox</a></span>`
    + (page.endsAt ? `<span>This link works until ${esc(day(page.endsAt))}</span>` : '')
    + (page.urls.report ? `<a href="${esc(page.urls.report)}" rel="noopener nofollow">Report</a>` : '')
    + (said ? `<details><summary>The words, as a list</summary>${said}</details>` : '') + '</footer>'
}

/** The page of a link: the drawing first, one bar, then a small foot with its words. */
export const sharedPage = (page) => shell({ title: page.name, head: cardHead(page), open: `/s/${page.id}/open`, body: `<main>${stage(page)}${bar(page)}</main>${foot(page)}` })

/** One plain sentence: a link that is off, one that isn't there, a file being made (refresh: look again in so many seconds). */
export const sayPage = (title, words = '', { refresh = null } = {}) => shell({ title, head: refresh ? `<meta http-equiv="refresh" content="${refresh}">` : '', body: `<div class="say" role="${refresh ? 'status' : 'main'}"><h1>${esc(title)}</h1>${words ? `<p>${esc(words)}</p>` : ''}</div>` })

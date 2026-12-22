// Courses from the person's own resources (owner 2026-12-05: "turn my post into a course", in conversation with
// Slatebox): reading what they share. A link to their post or doc page, text they paste, a text or captions file they
// attach, or one of their slates. Each becomes one stored resource the course is drafted from and cites
// (public-builder.mjs, mode 'resources'); the web research only supports it.
//
// Reading a link goes through safe-fetch.mjs only (https, public addresses only, every redirect checked, bytes and
// time capped), to that page's own site (allowHosts: the host, with and without www, and the same site's own
// subdomains or parent, as slatebox.com/blog moving to blog.slatebox.com; never a sibling on a shared host such as
// one blog to another on the same platform), and only when each host's robots.txt lets Slatebox read that path. A page behind a paywall or a login is never read: the person pastes or
// attaches the text instead (and says it is theirs to use). Nothing here calls a model.
//
// A page and an attached file are read by the page worker (common/page-pool.mjs, resource-text.mjs), apart from the
// app's own thread. Pure apart from the injected fetch; tested against local TLS servers (scripts/learn-course-resources.test.mjs).
//   createResourceReader({ fetch, ca? }) → { readUrl(url), fromText({ text, title }), fromUpload({ name, contentType, base64 }), fromSlate({ title, nodes }) }
//   (readUrl and fromUpload answer with a promise)
//   each → { ok: true, resource } | { ok: false, reason, message }
import { notePos } from 'slateboxjs/operations'
import { FetchRefused, checkUrl, safeFetch } from '../common/safe-fetch.mjs'
import { readApart } from '../common/page-pool.mjs'
import { RESOURCE_LIMITS, RESOURCE_USER_AGENT, UPLOAD_EXTENSIONS, finish, markdownText, refused, sameSite } from './resource-text.mjs'
import { withoutNoteAddresses } from './slate-source.mjs'

export { urlsIn } from '../../imports/api/common/learn/course-builder-ui.mjs'
export {
  RESOURCE_KINDS, RESOURCE_LIMITS, RESOURCE_USER_AGENT, RESOURCE_WORDS, UPLOAD_EXTENSIONS, articleText, captionsText, checkPhraseOf, creditOf,
  loginWalled, markdownText, paywalled, sameSite, sha256, siteOf, wordsIn,
} from './resource-text.mjs'

const VIDEO_HOSTS = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/i

/** A slate's notes as reading text, top to bottom and left to right (a row is notes within 40 px of each other). */
export function slateText(nodes) {
  const notes = (Array.isArray(nodes) ? nodes : [])
    .map((n) => ({ text: String(n?.options?.text ?? n?.text ?? '').replace(/\s+/g, ' ').trim(), ...notePos({ ...n, ...n?.options }, 0) }))
    .filter((n) => n.text)
  notes.sort((a, b) => (Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x))
  return notes.map((n) => n.text).join('\n')
}

// ---- the reader ----------------------------------------------------------------------------------------------------

export function createResourceReader({ fetch: fetchPage = safeFetch, ca = undefined, readApart: read = readApart } = {}) {
  const get = (url, { allowHosts, contentTypes, maxBytes = RESOURCE_LIMITS.pageBytes, timeoutMs = RESOURCE_LIMITS.pageMs }) => fetchPage(url, {
    allowHosts, userAgent: RESOURCE_USER_AGENT, accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1', maxBytes, timeoutMs, contentTypes, ...(ca && { ca }),
  })
  const reasonOf = (error) => {
    const status = Number(error?.status)
    if (status === 401 || status === 407) return 'login'
    if (status === 402) return 'paywalled'
    if (status === 403 || status === 429) return 'blocked'
    const message = String(error?.message || '')
    if (/not public|credentials|not a web address|Only https/i.test(message)) return 'private_address'
    if (/too large/i.test(message)) return 'too_large'
    if (/file type/i.test(message)) return 'not_text'
    if (/not one this fetch may reach/i.test(message)) return 'off_site'
    return 'unreadable'
  }

  /** A web page the person shared: that page only, on its own site, when robots.txt allows it. */
  async function readUrl(raw) {
    let url
    try { url = checkUrl(String(raw ?? '').trim()) } catch (error) { return refused(/not a web address|Only https/i.test(String(error?.message)) ? 'invalid' : 'private_address') }
    url.hash = ''
    const host = url.hostname.toLowerCase()
    if (VIDEO_HOSTS.test(host)) return refused('video')
    const bare = host.replace(/^www\./, '')
    const allowHosts = (name) => sameSite(name, bare)
    // robots.txt for this exact path: a missing one (or one that will not answer) lets Slatebox read; a Disallow does not
    const robotsLet = async (onHost, path) => {
      let robots
      try { robots = (await get(`https://${onHost}/robots.txt`, { allowHosts: [onHost], contentTypes: ['text/plain', 'text/html'], maxBytes: 256 * 1024 })).bytes } catch { return true }
      return (await read('robots', { bytes: robots, paths: [path] }))[0]
    }
    try {
      if (!await robotsLet(host, `${url.pathname}${url.search}`)) return refused('robots')
      const page = await get(url.href, { allowHosts, contentTypes: ['text/html', 'application/xhtml+xml', 'text/plain', 'text/markdown'] })
      // moved to another host of the same site: that host's robots.txt is asked too
      const landed = new URL(page.url || url.href)
      if (landed.hostname.toLowerCase() !== host && !await robotsLet(landed.hostname.toLowerCase(), `${landed.pathname}${landed.search}`)) return refused('robots')
      return await read('resource', { bytes: page.bytes, contentType: page.contentType, url: page.url || url.href, site: bare })
    } catch (error) {
      return refused(error instanceof FetchRefused || error?.status ? reasonOf(error) : 'unreadable')
    }
  }

  /** Text the person pasted (a title optional: else its first line). */
  function fromText({ text = '', title = '' } = {}) {
    const raw = String(text ?? '')
    if (raw.length > RESOURCE_LIMITS.pasteChars) return refused('too_large')
    return finish('text', { title: String(title || '').replace(/\s+/g, ' ').trim().slice(0, RESOURCE_LIMITS.titleChars) }, markdownText(raw))
  }

  /** A file the person attached: text, Markdown, HTML or a captions file (.vtt, .srt), 2 MB at most. */
  async function fromUpload({ name = '', base64 = '' } = {}) {
    const ext = (/\.[a-z0-9]+$/i.exec(String(name || ''))?.[0] || '').toLowerCase()
    if (!UPLOAD_EXTENSIONS.includes(ext)) return refused('file_type')
    const b64 = String(base64 || '')
    if (!/^[A-Za-z0-9+/=\s]*$/.test(b64)) return refused('unreadable')
    if (Math.floor(b64.replace(/\s+/g, '').length * 3 / 4) > RESOURCE_LIMITS.uploadBytes) return refused('too_large')
    const bytes = Buffer.from(b64, 'base64')
    if (bytes.length > RESOURCE_LIMITS.uploadBytes) return refused('too_large')
    const title = String(name).replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, RESOURCE_LIMITS.titleChars)
    return read('file', { bytes, ext, title }).catch(() => refused('unreadable'))
  }

  /**
   * One of the person's slates (the caller checked they may read it): its notes in reading order; or, with source
   * (slate-source.mjs slateCourseSource), its modules, notes with their addresses, lines and linked child slates. The
   * source keeps each note's id, address and module, so a course's facts can point back at the real notes.
   */
  function fromSlate({ slateId = '', title = '', nodes = [], author = '', source = null } = {}) {
    const base = { title: String(title || '').trim().slice(0, RESOURCE_LIMITS.titleChars), author, slateId }
    if (source?.ok && source.text) {
      const notes = source.notes.map(({ id, shareId, module }) => ({ id, shareId, module }))
      return finish('slate', { ...base, shareId: source.shareId, notes, modules: source.modules.map(({ title: t, shareId, noteIds }) => ({ title: t, shareId, noteIds })), children: source.children }, source.text, { minWords: 120, plainOf: withoutNoteAddresses })
    }
    return finish('slate', base, slateText(nodes), { minWords: 120 })
  }

  return Object.freeze({ readUrl, fromText, fromUpload, fromSlate })
}

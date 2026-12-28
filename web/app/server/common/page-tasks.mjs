// What the page worker does (page-worker.mjs), by name: bytes that were fetched or attached in, words out. The same
// functions read in this thread where a server cannot start a worker (page-pool.mjs).
import { ROBOTS_LIMITS, decodePage, extractText, navLinks, pickLinks, robotsAllow } from './page-text.mjs'
import { probeSummary } from './site-guess.mjs'
import { fileResource, pageResource } from '../learn/resource-text.mjs'
import { readFileWords } from '../chat-files/words.mjs'

const isHtml = (contentType) => contentType === 'text/html' || contentType === 'application/xhtml+xml'

export const PAGE_TASKS = Object.freeze({
  /** Whether robots.txt lets Slatebox read each of `paths`. → [boolean] */
  robots({ bytes, paths }) {
    const robots = decodePage(bytes.subarray(0, ROBOTS_LIMITS.bytes))
    return paths.map((path) => robotsAllow(robots, path))
  },
  /** A site's homepage (site-reader.mjs): its first `max` characters and the pages of its own worth reading. → { title, text, links } */
  home({ bytes, contentType, host, max, links }) {
    const html = decodePage(bytes)
    const { title, text } = isHtml(contentType) ? extractText(html) : { title: '', text: html.replace(/\s+/g, ' ').trim() }
    const plain = contentType === 'text/plain' || contentType === 'text/markdown'
    return { title: title.slice(0, 500), text: text.slice(0, max), links: plain ? [] : pickLinks(navLinks(html), `https://${host}/`, host, links) }
  },
  /** Another page of the site, or its llms.txt. → its first `max` characters */
  page({ bytes, contentType, max }) {
    const body = decodePage(bytes)
    return (isHtml(contentType) ? extractText(body).text : body.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()).slice(0, max)
  },
  /** A likely homepage's title and description, or null (site-guess.mjs). */
  probe: ({ bytes }) => probeSummary(decodePage(bytes)),
  /** A page at an address someone gave, for an infographic. → { title, text } */
  words({ bytes, contentType }) {
    const text = decodePage(bytes)
    return /html/.test(contentType || '') ? extractText(text) : { title: '', text }
  },
  /** A page, or an attached file, as what a course is drafted from (learn/resource-text.mjs). */
  resource: pageResource,
  file: fileResource,
  /** A file attached to a message: its words and tables (chat-files/words.mjs). */
  attachment: readFileWords,
})

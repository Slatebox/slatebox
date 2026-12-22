// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A documentation page (Markdown, MDX): its title (the front matter's title or name, else its first
// heading, at most 80 characters) and the other pages it links to (relative links and links from the
// site's root, at most 20, without the address or anchor). Names and paths only, never the page's
// prose. A repository that is a docs site, or a plugin made of skills and commands, has no code to
// draw: its pages are what Living architecture draws instead (rules.mjs contentParts).
import { headingOf } from '../../mermaid/text-scan.mjs'
import { dirname, joinPath } from './paths.mjs'

export const match = (path) => /\.mdx?$/i.test(path) && !/(?:^|\/)node_modules\//.test(path)
export const PAGE_LIMITS = Object.freeze({ title: 80, links: 20 })

const clean = (s) => String(s || '').slice(0, 4000).replace(/[*_`]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, PAGE_LIMITS.title)

export function extract(path, text) {
  const body = String(text || '')
  let title = null
  const front = body.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (front) {
    // (the words up to the line's end, or up to one closing quote. A space before that quote is no part of them)
    const field = (k) => front[1].match(new RegExp(`^${k}:\\s*(?=\\S)["']?([^"'\\n]*[^"'\\s])(?:[^\\S\\n]*["'])?\\s*$`, 'm'))?.[1]
    title = clean(field('title') || field('name') || '') || null
  }
  if (!title) {
    const rest = body.replace(/```[\s\S]*?```/g, '')
    const h = headingOf(rest.match(/^#{1,3}\s+(?=\S).+$/m)?.[0] || '')
    title = h ? clean(h) || null : null
  }
  const links = new Set()
  for (const m of body.matchAll(/\]\(\s*<?([^)\s>#?]+)/g)) {
    const target = m[1]
    if (/^[a-z][\w+.-]*:/i.test(target) || target.startsWith('//')) continue
    // ./x.md, ../y/, /Installation/self-hosting/ (from the site's root)
    const resolved = target.startsWith('/') ? joinPath(target) : joinPath(dirname(path), target)
    if (resolved && /(\.mdx?|\/|^[^.]*)$/i.test(target)) links.add(resolved.replace(/\.mdx?$/i, '').replace(/\/$/, ''))
    if (links.size >= PAGE_LIMITS.links) break
  }
  return { page: { ...(title && { title }), ...(links.size && { links: [...links].sort() }) } }
}

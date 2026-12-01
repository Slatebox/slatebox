// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What a folder says it is for, from its README: the first heading and the first paragraph of prose,
// at most 1,500 characters, with code blocks, links' addresses and images left out. Read only when the
// recipe's readDocs setting is on (model.mjs wantedPath); never code.

export const match = (path) => /(?:^|\/)README(?:\.md|\.markdown|\.txt)?$/i.test(path)
export const MAX_EXCERPT = 1500

export function extract(path, text) {
  const body = String(text)
    .replace(/```[\s\S]*?```/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  const lines = body.split(/\r?\n/)
  // the first top heading, else the first heading of any level up to three
  const heading = (level) => lines.map((l) => l.match(new RegExp(`^#{1,${level}}\\s+(.+?)\\s*#*\\s*$`))?.[1]?.trim()).find(Boolean)
  const title = heading(1) || heading(3) || null
  const paragraphs = body.split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter((p) => p && !/^(#|\||[-*] |\d+\. |>|\[!|=+$|-+$|<|`)/.test(p) && /[a-z]/.test(p) && p.split(/\s+/).length >= 5)
  const excerpt = (paragraphs[0] || '').replace(/\s+/g, ' ').replace(/[*_`]/g, '').slice(0, MAX_EXCERPT)
  if (!title && !excerpt) return {}
  return { readme: { ...(title && { title: title.replace(/[*_`]/g, '').slice(0, 120) }), ...(excerpt && { excerpt }) } }
}

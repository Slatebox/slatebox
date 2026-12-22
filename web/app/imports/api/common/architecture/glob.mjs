// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
// Moved out of enterprise/ and relicensed to MIT by Slatebox LLC on 2026-11-30, so the
// architecture GitHub Action (Slatebox/architecture-action) can use it.
//
// Path globs as people write them in config and CODEOWNERS: * (within a folder), ** (any folders),
// ?, {a,b}, a leading / (from the repository root) and a trailing / (a folder and all under it).
// A pattern with no slash matches a name at any depth (CODEOWNERS and .gitignore read it so).

// A plain pattern is read as one expression. One with more wildcards is matched piece by piece: which places in the
// path can be reached after each piece, so its time is the pattern's length times the path's. A pattern or a path past
// these lengths matches nothing.
const MAX_PATTERN = 300
export const MAX_PATH = 1000
const LINE_END = /[\n\r\u2028\u2029]/

function toRegex(pattern) {
  let p = `${pattern}`.trim()
  const anchored = p.startsWith('/') || p.slice(0, -1).includes('/')
  p = p.replace(/^\//, '')
  if (p.endsWith('/')) p += '**'
  let out = ''
  for (let i = 0; i < p.length; i += 1) {
    const ch = p[i]
    if (ch === '*') {
      if (p[i + 1] === '*') {
        const slash = p[i + 2] === '/'
        out += slash ? '(?:.*/)?' : '.*'
        i += slash ? 2 : 1
      } else out += '[^/]*'
    } else if (ch === '?') out += '[^/]'
    else if (ch === '{') {
      const end = p.indexOf('}', i)
      if (end < 0) out += '\\{'
      else {
        out += `(?:${p.slice(i + 1, end).split(',').map((s) => s.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')).join('|')})`
        i = end
      }
    } else out += ch.replace(/[.+^$()|[\]\\]/g, '\\$&')
  }
  // A folder pattern also matches what is under it.
  return new RegExp(`${anchored ? '^' : '(?:^|/)'}${out}(?:/.*)?$`)
}

/** pieces: { is: 'text' | 'one' | 'star' | 'deep' | 'folders' | 'either', … }. braces: {a,b} is a choice. folders: a "**" before a slash may stand for no folder at all. */
function piecesOf(p, { braces = true, folders = true } = {}) {
  const out = []
  for (let i = 0; i < p.length; i += 1) {
    const ch = p[i]
    if (ch === '*' && p[i + 1] === '*') {
      const slash = folders && p[i + 2] === '/'
      out.push({ is: slash ? 'folders' : 'deep' })
      i += slash ? 2 : 1
    } else if (ch === '*') out.push({ is: 'star' })
    else if (ch === '?') out.push({ is: 'one' })
    else if (ch === '{' && braces && p.indexOf('}', i) > 0) {
      const end = p.indexOf('}', i)
      out.push({ is: 'either', of: p.slice(i + 1, end).split(',').map((s) => s.split('').map((c) => (c === '*' ? { is: 'star' } : c === '?' ? { is: 'one' } : { is: 'text', c }))) })
      i = end
    } else out.push({ is: 'text', c: ch })
  }
  return out
}

function step(piece, at, path) {
  const next = new Uint8Array(at.length)
  if (piece.is === 'either') {
    for (const choice of piece.of) {
      const got = choice.reduce((places, one) => step(one, places, path), at)
      for (let i = 0; i < next.length; i += 1) next[i] |= got[i]
    }
    return next
  }
  let open = 0 // a "**/" begun at or before here
  for (let i = 0; i < next.length; i += 1) {
    const before = path[i - 1]
    if (piece.is === 'text') next[i] = i && at[i - 1] && before === piece.c ? 1 : 0
    else if (piece.is === 'one') next[i] = i && at[i - 1] && before !== '/' ? 1 : 0
    else if (piece.is === 'star') next[i] = at[i] || (i && next[i - 1] && before !== '/') ? 1 : 0
    else if (piece.is === 'deep') next[i] = at[i] || (i && next[i - 1] && !LINE_END.test(before)) ? 1 : 0
    else {
      next[i] = at[i] || (open && before === '/') ? 1 : 0
      open = at[i] || (open && !LINE_END.test(before)) ? 1 : 0
    }
  }
  return next
}

/** anchored: from the path's start, else from any folder. under: a match also covers what is under it. */
function reaches(pieces, path, { anchored, under }) {
  let at = new Uint8Array(path.length + 1)
  at[0] = 1
  if (!anchored) for (let i = 0; i < path.length; i += 1) if (path[i] === '/') at[i + 1] = 1
  for (const piece of pieces) {
    at = step(piece, at, path)
    if (!at.includes(1)) return false
  }
  if (at[path.length]) return true
  if (under) for (let i = 0; i < path.length; i += 1) if (at[i] && path[i] === '/') return true
  return false
}

const cache = new Map()

function readGlob(pattern) {
  let p = `${pattern}`.trim()
  const anchored = p.startsWith('/') || p.slice(0, -1).includes('/')
  p = p.replace(/^\//, '')
  if (p.endsWith('/')) p += '**'
  if (p.length > MAX_PATTERN) return () => false
  const pieces = piecesOf(p)
  const byPieces = (path) => reaches(pieces, path, { anchored, under: true })
  const wildcards = (p.match(/\*+/g) || []).length + (!anchored && p.includes('**') ? 1 : 0)
  const braces = p.split('{').length - 1
  if (wildcards <= 2 && braces <= 1 && !p.includes('***') && !(braces && /\?|\{[^}]*\*\*/.test(p))) {
    const plain = toRegex(pattern)
    return (path) => (LINE_END.test(path) ? byPieces(path) : plain.test(path))
  }
  return byPieces
}

/** Whether a repository path matches a glob. */
export function matchGlob(pattern, path) {
  if (!cache.has(pattern)) {
    if (cache.size > 2000) cache.clear()
    cache.set(pattern, readGlob(pattern))
  }
  return `${path}`.length <= MAX_PATH && cache.get(pattern)(`${path}`)
}

/** Whether a path matches any of the globs. */
export const matchAny = (patterns, path) => (patterns || []).some((pattern) => matchGlob(pattern, path))

/** Whether a path is one a permission's scope names: the whole path, with no {a,b}. */
export function scopeGlob(glob, path) {
  const p = `${glob}`
  return p.length <= MAX_PATTERN && `${path}`.length <= MAX_PATH && reaches(piecesOf(p, { braces: false, folders: false }), `${path}`, { anchored: true, under: false })
}

// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What one file of code says about the others, with the line it says it on: the names it imports, the name it goes by
// (a package, a namespace, a module) and its own first words about itself. Read a line at a time with short patterns and
// lines capped in length, so no file, however it was written, can keep the reader busy. Pure.
import { languageOf } from './select.mjs'

export const LINE_CHARS = 600
export const FILE_LINES = 40000
export const FILE_IMPORTS = 4000

const FAMILY = {
  JavaScript: 'js', TypeScript: 'js', Vue: 'js', Svelte: 'js', Astro: 'js', Python: 'python', Go: 'go', Rust: 'rust', Java: 'jvm', Kotlin: 'jvm', Scala: 'jvm', Groovy: 'jvm',
  Ruby: 'ruby', PHP: 'php', 'C#': 'dotnet', 'F#': 'dotnet', C: 'c', 'C++': 'c', 'Objective-C': 'c', Swift: 'swift', Dart: 'dart', Elixir: 'elixir', Zig: 'zig', Lua: 'lua', Solidity: 'sol',
}
/** The family a file's names are read and found by, or null for code whose imports are not read (it still counts as files). */
export const familyOf = (path) => FAMILY[languageOf(path)] || null

const READERS = {
  js(line, n, s) {
    if (/^\s*(?:\/\/|\*)/.test(line)) return
    if (/^\s*(?:import|export)\b/.test(line)) s.open = true
    let m = s.open && line.match(/\bfrom\s*['"]([^'"]+)['"]/)
    if (!m) m = line.match(/^\s*import\s*['"]([^'"]+)['"]/)
    if (m) {
      s.add(m[1], n)
      s.open = false
    } else if (s.open && /;\s*$|[=(]/.test(line)) s.open = false
    if (line.includes('require') || line.includes('import(')) for (const r of line.matchAll(/\b(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)/g)) s.add(r[1], n)
  },
  python(line, n, s) {
    const marks = line.split(/"""|'''/).length - 1
    const inside = s.doc
    if (marks % 2) s.doc = !s.doc
    if (inside || (marks && s.doc)) return
    let m = line.match(/^\s*from\s+(\.*[\w.]*)\s+import\s+(.*)$/)
    if (m) {
      s.add(m[1], n)
      for (const part of m[2].replace(/[()#].*$/, '').replace(/^\(/, '').split(',')) {
        const name = part.trim().split(/\s+/)[0]
        if (/^\w+$/.test(name)) s.add(`${m[1]}${m[1].endsWith('.') ? '' : '.'}${name}`, n, true)
      }
      return
    }
    m = line.match(/^\s*import\s+([\w.]+(?:\s+as\s+\w+)?(?:\s*,\s*[\w.]+(?:\s+as\s+\w+)?)*)\s*(?:#.*)?$/)
    if (m) for (const part of m[1].split(',')) s.add(part.trim().split(/\s+/)[0], n)
  },
  go(line, n, s) {
    if (s.ended) return
    let m = line.match(/^import\s+(?:[\w.]+\s+)?"([^"]+)"/)
    if (m) return s.add(m[1], n)
    if (/^import\s*\(/.test(line)) s.open = true
    else if (s.open && /^\s*\)/.test(line)) s.open = false
    else if (s.open) {
      m = line.match(/^\s*(?:[\w.]+\s+)?"([^"]+)"/)
      if (m) s.add(m[1], n)
    } else if (/^(?:func|type|var|const)\b/.test(line)) s.ended = true
  },
  rust(line, n, s) {
    let m = line.match(/^\s*(?:pub(?:\([\w ]+\))?\s+)?use\s+(?:::)?([\w:]+)/)
    if (m) s.add(m[1].replace(/::$/, ''), n)
    m = line.match(/^\s*(?:pub(?:\([\w ]+\))?\s+)?mod\s+(\w+)\s*;/)
    if (m) s.add(`mod:${m[1]}`, n)
  },
  jvm(line, n, s) {
    let m = !s.name && line.match(/^\s*package\s+([\w.]+)/)
    if (m) s.name = m[1]
    m = line.match(/^\s*import\s+(?:static\s+)?([\w.]+)/)
    if (m) s.add(m[1].replace(/\.$/, ''), n)
  },
  ruby(line, n, s) {
    if (/^\s*#/.test(line)) return
    const m = line.match(/^\s*require(_relative)?\s*\(?\s*['"]([^'"]+)['"]/)
    if (m) return s.add(m[1] ? `./${m[2]}` : m[2], n)
    // a Rails app names no file: a constant is the file that holds it (Zeitwerk), so the names are what it uses
    if (/[A-Z]/.test(line)) for (const c of line.replace(/(['"])(?:(?!\1).)*\1/g, '').matchAll(/(?<![\w:.@$])([A-Z]\w*(?:::[A-Z]\w*)*)/g)) s.add(`::${c[1]}`, n)
  },
  php(line, n, s) {
    let m = !s.name && line.match(/^\s*(?:<\?php\s+)?namespace\s+([\w\\]+)/)
    if (m) s.name = m[1]
    m = line.match(/^use\s+(?:function\s+|const\s+)?\\?([\w\\]+)/)
    if (m) s.add(m[1], n)
    m = line.match(/\b(?:require|include)(?:_once)?\s*\(?\s*(?:__DIR__\s*\.\s*)?['"]([^'"$]+\.php)['"]/)
    if (m) s.add(`./${m[1].replace(/^\.?\//, '')}`, n)
  },
  dotnet(line, n, s) {
    let m = !s.name && line.match(/^\s*namespace\s+([\w.]+)/)
    if (m) s.name = m[1]
    m = line.match(/^\s*(?:global\s+)?using\s+(?:static\s+)?(?:\w+\s*=\s*)?([A-Z][\w.]+)\s*;/) || line.match(/^\s*open\s+([A-Z][\w.]+)/)
    if (m) s.add(m[1], n)
  },
  c(line, n, s) {
    const m = line.match(/^\s*#\s*(?:include|import)\s*([<"])([^>"]+)[>"]/)
    // <name.h> is the system's own unless it names a folder
    if (m && (m[1] === '"' || m[2].includes('/'))) s.add((m[1] === '"' ? './' : '') + m[2], n)
  },
  swift(line, n, s) {
    const m = line.match(/^\s*(?:@\w+(?:\([^)]*\))?\s+)*(?:public\s+|internal\s+)?import\s+(?:class\s+|struct\s+|func\s+|enum\s+)?(\w+)/)
    if (m) s.add(m[1], n)
  },
  dart(line, n, s) {
    const m = line.match(/^\s*(?:import|export|part)\s+['"]([^'"]+)['"]/)
    if (m) s.add(m[1], n)
  },
  elixir(line, n, s) {
    if (/^\s*#/.test(line)) return
    let m = line.match(/^\s*defmodule\s+([\w.]+)/)
    if (m && (s.names ||= []).length < 1000) s.names.push(m[1])
    m = line.match(/^\s*(?:alias|import|use|require)\s+([A-Z][\w.]*?)(?:\.\{([^}]*)\}?|\s*(?:,|$))/)
    if (!m) return
    if (m[2] === undefined) return s.add(m[1], n)
    for (const part of m[2].split(',')) if (/^\s*[A-Z][\w.]*\s*$/.test(part)) s.add(`${m[1]}.${part.trim()}`, n)
  },
  zig(line, n, s) {
    for (const m of line.matchAll(/@import\(\s*"([^"]+)"\s*\)/g)) s.add(m[1], n)
  },
  lua(line, n, s) {
    const m = line.match(/\brequire\s*\(?\s*['"]([\w./-]+)['"]/)
    if (m) s.add(m[1], n)
  },
  sol(line, n, s) {
    const m = line.match(/^\s*import\s+(?:[^'"]*\s+from\s+)?['"]([^'"]+)['"]/)
    if (m) s.add(m[1], n)
  },
}

/** One file's say: { family, name, names, imports: [{ spec, line, times, maybe }] } (each spec once, at its first line; times: the lines that say it; at most `most` of them, and FILE_IMPORTS; full: there are more). */
export function readCode(path, text, { most = Infinity } = {}) {
  const family = familyOf(path)
  const state = { name: null, names: null, seen: new Map(), add(spec, line, maybe = false) {
    const was = state.seen.get(spec)
    // ("from web import http" may name a module; "from web.http import x" does)
    if (was?.maybe && !maybe) Object.assign(was, { line, last: line, times: 1, maybe })
    else if (was && was.last !== line) Object.assign(was, { times: was.times + 1, last: line })
    if (was || !spec || spec.length >= 300) return
    if (state.seen.size < most && state.seen.size < FILE_IMPORTS) state.seen.set(spec, { spec, line, last: line, times: 1, maybe })
    else state.full = true
  } }
  const read = READERS[family]
  if (read) {
    let n = 0
    for (let at = 0; at <= text.length && n < FILE_LINES;) {
      let end = text.indexOf('\n', at)
      if (end < 0) end = text.length
      n += 1
      if (end - at <= LINE_CHARS) read(text.slice(at, end).replace(/\r$/, ''), n, state)
      at = end + 1
    }
  }
  return { family, name: state.name, names: state.names, ...(state.full && { full: true }), imports: [...state.seen.values()].map(({ spec, line, times, maybe }) => ({ spec, line, times, maybe })) }
}

/**
 * JSON as people write it in a setting (lines of comments, a comma before a closing bracket), or null. A line at a time:
 * a pattern that may cross lines takes hours on a file of a million blank ones.
 */
export function looseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    try {
      return JSON.parse(text.slice(0, 400000).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n').replace(/,(\s*[}\]])/g, '$1'))
    } catch {
      return null
    }
  }
}

/** Where a text first says something: its line number, or null. */
export function lineOf(text, needle, from = 0) {
  if (!text) return null
  const at = typeof needle === 'string' ? text.indexOf(needle, from) : text.slice(from).search(needle) + from
  if (at < from) return null
  let n = 1
  for (let i = text.indexOf('\n'); i >= 0 && i < at; i = text.indexOf('\n', i + 1)) n += 1
  return n
}

// ─── A folder's own words ────────────────────────────────────────────────────────────────────────
const MARKUP = /<[^>]{0,300}>|!\[[^\]]{0,200}\]\([^)]{0,400}\)|\[!\[[^\n]{0,600}/g
/** Words as a person reads them: no markup, one line, the first sentence, at most `max` characters, cut at a word. */
export function firstWords(text, max = 170) {
  const plain = String(text || '').slice(0, 2000).replace(MARKUP, ' ').replace(/\[([^\]]{0,200})\]\([^)]{0,400}\)/g, '$1').replace(/\[([^\]]{0,200})\](?:\[[^\]]{0,80}\])?/g, '$1')
    .replace(/:(?:py:)?(?:meth|class|func|mod|attr|data|exc|ref|doc|term|obj):(?=`)/g, '').replace(/[`*]{1,3}(?=\S)|(?<!\w)_{1,3}(?=\S)|(?<=[^\s_])_{1,3}(?!\w)|(?<=\S)[`*]{1,3}/g, '').replace(/\\(?=[A-Z]|[^\s\w])/g, '').replace(/&(?:nbsp|amp);/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim()
  const one = plain.match(/^.{12,}?(?<!\b(?:e\.g|i\.e|etc|vs|Inc|approx|[A-Z]))[.!?](?=\s+[A-Z]|$)/)?.[0] || plain
  const tidy = one.replace(/[\s:;,-]+$/, '')
  if (tidy.length <= max) return tidy.replace(/\.$/, '')
  const cut = tidy.slice(0, max - 1)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.6)).replace(/[\s,;:.-]+$/, '')}…`
}

/**
 * A README's first sentence of prose: { text, line } or null (titles, badges, menus, notices and lists are passed over).
 * strict: only the first paragraph of prose may speak (a folder's README: what follows a notice there is about something else).
 */
export function readmeWords(text, { strict = false } = {}) {
  const whole = String(text || '').slice(0, 20000)
  // markup may run over lines: blanked in place, so every line keeps its number
  const blank = (x) => x.replace(/[^\n]/g, ' ')
  const lines = whole.replace(/<!--[\s\S]{0,4000}?-->/g, blank).replace(/<[a-z/][^<>]*>/gi, blank).split('\n').slice(0, 200)
  let fence = false
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].slice(0, 1200)
    if (/^\s*(?:```|~~~)/.test(raw)) fence = !fence
    if (fence || /^\s*(?:#|>|\||[-*+]\s|\d+\.\s|[=~^-]{3,}\s*$|\.\.|:\w+:|\[[^\]]+\]:)/.test(raw) || !raw.trim()) continue
    let para = raw
    let j = i + 1
    for (; j < lines.length && lines[j].trim() && !/^\s*(?:#|>|[-*+]\s|[=~^-]{3,}\s*$|```)/.test(lines[j]) && para.length < 600; j++) para += ` ${lines[j]}`
    // a title underlined on the next line (reStructuredText, setext) is a title
    if (j < lines.length && j === i + 1 && /^\s*[=~^-]{3,}\s*$/.test(lines[j])) continue
    // (a sentence that a list goes on with stops before it: "a Go backend that includes")
    const words = firstWords(para).replace(/[\s,]+(?:(?:that|which|and)\s+)?(?:includes?|including|with|such as|provides?|offers?)$/i, '')
    // a row of links is a menu: words joined by dots, bars or nothing but names
    const menu = (words.match(/[·|•»→]/g) || []).length >= 2
    if (!menu && words.length >= 18 && !/\s--\w/.test(words) && /\b[a-z]{2,}\s+[a-z]{2,}/.test(words) && !NOTICE.test(words)) return { text: words.replace(/^./, (c) => c.toUpperCase()), line: i + 1 }
    if (strict && !menu && words.length >= 18) return null
    i = j - 1
  }
  return null
}
const NOTICE = /^(?:\W*we(?:'re|’re| are) (?:launching|live|hiring)\b|this (?:project|repo|repository|package) uses \w+, so\b|we(?:'re| are) (?:excited|happy|proud|pleased|thrilled)\b|\/\/|https?:|note\b|important\b|warning\b|notice\b|tip\b|please\b|see\b|click\b|run\b|to (?:run|install|build|get|use)\b|if you\b|for (?:more|the|full|docs)\b|read\b|check\b|join\b|visit\b|table of contents|documentation\b|licen[sc]e|copyright|this (?:document|readme|file|page|guide)\b|in this (?:document|readme)|we(?:'re| are) hiring|english\b)|\b(?:20\d\d\b|Q[1-4]\b|the proposal\b|track issues|(?:install|import) the package|^view changelog|^with (?:npm|pnpm|yarn)\b|pull requests?\b|occurred\b|deprecated|has (?:been )?moved|no longer maintained|automatically published|requires?\b|for future\b|staged repository|read-only mirror)\b/i

/** A Python module's own docstring: the first thing in it but comments and blank lines. A line at a time (see looseJson). */
function docstring(head) {
  let at = 0
  while (at < head.length) {
    const end = head.indexOf('\n', at) < 0 ? head.length : head.indexOf('\n', at)
    if (!/^\s*(?:#|$)/.test(head.slice(at, end))) break
    at = end + 1
  }
  const open = head.slice(at).match(/^[ \t]*[rRuU]?("""|''')/)
  if (!open) return null
  const from = at + open[0].length
  const to = head.indexOf(open[1], from)
  return to < 0 ? null : head.slice(from, to)
}

/**
 * A Python file with no words at its top is known by its class: the one that goes by the file's name (config.py's Config),
 * or the only one others may use. Its docstring's first sentence, as { text, line }, or null.
 */
export function classWords(path, text) {
  if (familyOf(path) !== 'python') return null
  const lines = String(text || '').slice(0, 400000).split('\n', FILE_LINES).map((l) => l.slice(0, LINE_CHARS))
  const flat = (w) => w.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '')
  const all = []
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^class\s+([A-Z]\w*)/)
    if (m) all.push([m[1], i])
  }
  const file = flat(path.split('/').pop().replace(/\.\w+$/, ''))
  const own = all.find(([n]) => flat(n) === file) || (all.length === 1 ? all[0] : null)
  if (!own) return null
  let i = own[1]
  while (i < own[1] + 30 && i < lines.length && !/:\s*(?:#.*)?$/.test(lines[i])) i += 1
  for (i += 1; i < lines.length && !lines[i].trim();) i += 1
  const open = lines[i]?.match(/^\s+[rRuU]?("""|''')(.*)$/)
  if (!open) return null
  const at = open[2].trim() ? i : i + 1
  let said = ''
  for (let j = i; j < Math.min(lines.length, i + 12); j++) {
    const line = j === i ? open[2] : lines[j]
    if (j > at && !line.trim()) break
    const end = line.indexOf(open[1])
    said += ` ${end < 0 ? line : line.slice(0, end)}`
    if (end >= 0) break
  }
  const words = firstWords(said)
  return words.length < 12 ? null : { text: words.replace(/^./, (c) => c.toUpperCase()), line: at + 1 }
}

/** What a file says of itself at its top (a Go package comment, a Rust //! line, a Python docstring): { text, line } or null. */
export function docWords(path, text) {
  const family = familyOf(path)
  const head = String(text || '').slice(0, 12000)
  let m
  let words = null
  let at = 0
  if (family === 'go' && (m = head.match(/(?:^|\n)((?:\/\/[^\n]*\n)+)package \w+/))) {
    const body = m[1].split('\n').map((l) => l.replace(/^\/\/ ?/, ''))
    const from = body.findIndex((l) => /^Package \w+/.test(l))
    if (from >= 0) {
      const said = body.slice(from).join('\n').split('\n\n')[0]
      // "Package scheduler runs pods": the folder's name is on the box already
      words = said.replace(/^Package \w+\s+(?:(?:is|contains|provides|implements|has|defines|holds)\b)?/, (x) => (/\s(?:implements|provides|defines|contains|holds)$/.test(x) ? x.split(' ').pop() : ''))
      at = head.indexOf(body[from])
    }
  } else if (family === 'rust' && (m = head.match(/(?:^|\n)(\/\/![^\n]*(?:\n\/\/![^\n]*)*)/))) {
    const body = m[1].split('\n').map((l) => l.replace(/^\/\/! ?/, ''))
    words = body.join('\n').split('\n\n').find((p) => !/^\s*(?:#|!?\[|<)/.test(p) && p.trim().length > 12) || null
    at = words ? head.indexOf(words.split('\n')[0]) : 0
  } else if (family === 'python' && (m = docstring(head))) {
    words = m.trim().split(/\n[ \t]*\n/)[0]
    at = head.indexOf(words.split('\n')[0])
  } else if (family === 'c' || family === 'jvm' || family === 'php' || family === 'js' || family === 'dotnet') {
    // the comment right above what the file declares, or in C the one above everything; never a license
    const declared = family === 'c' ? head.search(/^[ \t]*#[ \t]*(?:include|import|define|if)/m) : head.search(/^[ \t]*(?:(?:public|export|default|abstract|final|sealed|static|internal|open|data|partial)\s+)*(?:class|interface|enum|record|trait|object|function|struct)\b/m)
    const blocks = [...head.slice(0, declared < 0 ? 0 : declared).matchAll(/\/\*[*!]?([\s\S]{0,3000}?)\*\//g)].reverse()
    for (const c of family === 'c' ? blocks.reverse() : blocks.slice(0, 1)) {
      const body = c[1].split('\n').map((l) => l.replace(/^\s*\*? ?/, '').replace(/^[-=*\s]+$/, '')).join('\n').trim()
      if (!body || /copyright|licen[sc]e|^@|eslint|module dependencies|@(?:private|api)\b/i.test(body)) continue
      words = body.split(/\n\s*\n|\n\s*@/)[0].replace(/\{@\w+\s+([^}]{0,80})\}/g, '$1')
      at = c.index + c[0].indexOf(body.split('\n')[0].slice(0, 40))
      // above a function, past the imports, it is the function it speaks of; a class is what its file is
      if (family === 'js' && (/\S/.test(head.slice(0, c.index).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*(?:\/\/|['"]use |#!)[^\n]*$/gm, '')) || !/^\s*\n\s*\n|^\s*\n\s*(?:import|export \*|'use|"use)/.test(head.slice(c.index + c[0].length)))) words = null
      break
    }
  } else if (family === 'ruby' && (m = head.match(/^((?:[ \t]*#[^\n]*\n|[ \t]*\n|[ \t]*(?:require\b|autoload\b|module\b)[^\n]*\n)*)[ \t]*(?:module|class)\s+[A-Z]/))) {
    // the comment right above the first thing it declares ("# = Active Record" is a title)
    const body = m[1].split('\n').map((l) => l.trim())
    const last = body.findLastIndex((l) => /^#/.test(l))
    let from = last
    while (from > 0 && /^#/.test(body[from - 1])) from--
    const said = last < 0 ? '' : body.slice(from, last + 1).map((l) => l.replace(/^#+ ?/, '')).filter((l) => !/^(?:=|--|\+\+|:)|frozen_string_literal|rubocop|coding:|:nodoc:/.test(l.trim())).join('\n').trim()
    words = said.split(/\n\s*\n/)[0] || null
    at = words ? head.indexOf(words.split('\n')[0]) : 0
  } else if (/(?:^|\/)package-info\.java$/.test(path)) {
    const from = head.slice(0, Math.max(0, head.search(/^package\s/m))).lastIndexOf('/**')
    const body = from < 0 ? '' : head.slice(from + 3, head.indexOf('*/', from))
    words = body.split('\n').map((l) => l.replace(/^\s*\*? ?/, '')).join('\n').trim().split(/\n\s*\n|\n\s*@|<p>/)[0].replace(/\{@\w+\s+([^}]{0,80})\}/g, '$1') || null
    at = words ? head.indexOf(words.split('\n')[0]) : 0
  } else if (family === 'elixir' && (m = head.match(/@moduledoc\s+"""\s*\n([\s\S]*?)"""/))) {
    words = m[1].trim().split(/\n\s*\n/)[0]
    at = head.indexOf(words.split('\n')[0])
  }
  if (!words) return null
  const said = firstWords(words.replace(/^\s*\S+\.(?:c|h|cc|cpp|hpp)\s*(?:--?|:|–)?\s+/, ''))
  if (said.length < 12 || /^(?:\/\/|#)|[{};]\s*$|copyright|licen[sc]e|^todo|autogenerated|auto-generated/i.test(said)) return null
  return { text: said.replace(/^./, (c) => c.toUpperCase()), line: lineOf(head, head.slice(at, at + 40)) }
}

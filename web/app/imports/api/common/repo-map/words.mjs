// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What each part of a repository is, in the repository's own words: its manifest's description, a kernel's menu or list
// of maintainers, a package comment, the line about it in the repository's guide, its README's first sentence, or its
// page in the reference. Each comes with the file and line it was read from. Nothing is written here and nothing is
// guessed: words that only repeat the name are no words, and a part nobody described gets none. Pure.
import { dirname, joinPath } from '../architecture/extract/paths.mjs'
import { isGuide, isReference, languageOf } from './select.mjs'
import { classWords, docWords, firstWords, lineOf, readmeWords } from './read-code.mjs'

const base = (p) => p.split('/').pop()
export const WORDS_MAX = 170

// words that say nothing about one part that they would not say about another
const EMPTY = new Set(('a an the of for and or to in on at by as is are be it its this that these with from into used use uses using which all any your you our we can '
  + 'package packages module modules library libraries crate folder directory directories code source sources file files contains contain provides provide implements implement includes holds defines define '
  + 'app apps application demo example microservice service services project main related various common shared general misc miscellaneous new support functionality stuff things component components framework enable options subsystem general setup').split(' '))
const stem = (w) => w.replace(/(?:ies)$/, 'y').replace(/(?:es|s)$/, '')
const squashed = (s) => tokens(s).join('')
const tokens = (s) => String(s || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
/** Whether a sentence says more than the names do. names: what is on the box or the page already. */
export function tells(text, names = [], least = 2) {
  const known = new Set(names.flatMap(tokens).map(stem))
  const glued = names.map((n) => tokens(n).join('')).join(' ')
  return new Set(tokens(text).filter((w) => w.length > 2 && !EMPTY.has(w) && !known.has(stem(w)) && !(w.length > 3 && glued.includes(w))).map(stem)).size >= least
}
// an instruction, a notice, a status or an address is not what a part is
const NOT_WORDS = /^(?:(?:run|runs the following|install|usage|use|used by|see|add|adding|note|todo|fixme|warning|important|copy|create a|click|download|visit|check|make sure|don'?t|do not|never|always|subclass|inherit|when|if|you|we|i|our|please|before|after|first|then|to|for more|all rights|written by|author|maintained by|this (?:readme|document|file|page|section|guide)|internal use|work in progress|wip|deprecated|not|no|why|how|what|here|there|license|table of|contents|eslint|copyright|changelog|view (?:the |our |full )?(?:changelog|docs|documentation|demo|source|on|it))\b(?!-))|https?:|www\.|[{}<>]|\$\(|=>|%\w+%|\|\||::=|^\W*$/i
const sound = (text) => Boolean(text) && text.length >= 8 && !/\b(?:of|the|a|an|and|or|to|with|for|under|section|that|which|includes?|including|such as)$/i.test(text) && !NOT_WORDS.test(text) && !/\b(?:deprecated|no longer maintained|moved to|has moved|not (?:for|meant|intended)|do not use)\b/i.test(text)
const INSTRUCTS = /^\W*(?:(?:un)?comment|change|set|enable|disable|remove|replace|edit|configure|adjust|update|increase|decrease|specify|choose|pick|select|put|ensure|make|keep|start|stop|turn|switch|define|provide|expose|mount|bump|pin|required?|optional(?:ly)?|temporar(?:y|ily)|old|legacy|former(?:ly)?|previous(?:ly)?|hack|workaround|these|those|below|above|same|(?:[\w-]+ ){0,3}(?:services|containers))\b|\b(?:todo|fixme|uncomment|below|above|replaced by|used to|no longer|password|passwd|secrets?|credentials?)\b/i
/** What a comment says of the thing it stands over, or null: held to the same as every other word on the map. */
export function commentWords(comment, names) {
  // (a heading over several services, a note to whoever edits the file and what used to be there are not about the
  // service: only a whole sentence that is none of these speaks for it)
  if (!/[a-z)`"'][.!](?:\s|$)/i.test(comment) || INSTRUCTS.test(comment)) return null
  const said = firstWords(comment, WORDS_MAX)
  return sound(said) && tells(said, names) ? lead(aside(said)) : null
}
const lead = (text) => text.replace(/^The (?:package|module|crate|library|folder) that contains (?:the )?/i, '').replace(/^It (?=(?:provides|implements|contains|handles|defines|is|manages)\b)/, '').replace(/^(?:this|the) (?:package|module|crate|library|folder|directory|app|application|service|component|project) (?:is|contains|provides|implements|holds|defines|includes)(?: (?:a|an|the|all))? (?=\w)/i, '').replace(/^(?!(?:npx|npm|pnpm|yarn|pip|cargo|docker|kubectl) )./, (c) => c.toUpperCase())
// "Knowledge base — Astro — has its own AGENTS.md (see below)": what points elsewhere in the guide is not about the part
const aside = (text) => text.replace(/\s*\((?:see|port|cf\.)[^)]*\)/gi, '').split(/(?<=\w\)?)\s*(?:\s[—–-]+\s|;\s)/).filter((part, i) => !i || !/\.mdx?\b|\bsee (?:below|above|also)\b/i.test(part)).join(' — ')
const tidy = (said, file, line) => ({ text: lead(aside(said)), file, line: line || 1 })

// ─── The repository's guide: "- `packages/core`: the engine", a table of folders, a drawn tree ─────────────────────
const TREE = /^([\s│├└─┬╰╭|`+*-]*)([\w@.[\]-][\w@.[\]/-]*)\s*(.*)$/
const SAID = /^(?:#|\/\/|--|-|–|—|:|←|<-|=|→)\s*(\S.*)$/

/** Where a guide says what a folder is. dirs: every folder there is. → Map<dir, { text, file, line }>, the first said. */
export function readGuide(file, text, dirs, byName) {
  const out = new Map()
  const here = dirname(file)
  const resolve = (token, parents, sure) => {
    let t = String(token || '').trim().replace(/^\.?\//, '').replace(/[/*]+$/, '')
    if (!t || t.length > 160 || /\s|:\/\/|^\.+$/.test(t)) return null
    if (t.startsWith('../')) t = joinPath(here, t)
    for (const up of parents) if (up && dirs.has(`${up}/${t}`)) return `${up}/${t}`
    if (dirs.has(t)) return t
    if (here && dirs.has(`${here}/${t}`)) return `${here}/${t}`
    // a name said alone is a folder only where one folder has it
    const all = byName.get(base(t)) || []
    const fits = t.includes('/') ? all.filter((d) => d.endsWith(`/${t}`)) : sure ? all : []
    return fits.length === 1 ? fits[0] : null
  }
  const say = (dir, words, line) => {
    if (!dir || out.has(dir)) return
    let said = firstWords(words.replace(/^\*\*\s*/, ''), WORDS_MAX)
    // ("shop-cli, the command line for ...": the name is on the box already)
    if (said.toLowerCase().startsWith(`${base(dir).toLowerCase()}, `)) said = said.slice(base(dir).length + 2)
    if (sound(said) && tells(said, [dir.split('/').slice(-2).join(' ')])) out.set(dir, tidy(said, file, line))
  }
  const lines = String(text || '').slice(0, 200000).split('\n', 4000)
  let fence = false
  let stack = []
  let list = []
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].slice(0, 700)
    if (/^\s*(?:```|~~~)/.test(raw)) {
      fence = !fence
      stack = []
      continue
    }
    if (fence || /^[\s│]*[├└╰]/.test(raw)) {
      const m = raw.match(TREE)
      if (!m || /^\s*[$>]/.test(raw)) continue
      const at = m[1].length
      stack = stack.filter((s) => s.at < at)
      const token = m[2].replace(/\/+$/, '')
      const full = [...stack.map((s) => s.name), token].join('/')
      // (the tree's own first line is often the repository)
      const short = [...stack.slice(1).map((s) => s.name), token].join('/')
      const dir = dirs.has(full) ? full : dirs.has(short) ? short : /[├└╰]/.test(raw) || m[2].includes('/') ? resolve(full, [], false) : null
      const said = m[3].match(SAID)?.[1] || (/\S\s{2,}\S/.test(raw) && dir && /^[A-Z]/.test(m[3]) ? m[3] : null)
      if (dir && said) say(dir, said, i + 1)
      stack.push({ at, name: token })
      continue
    }
    if (/^\s*\|/.test(raw)) {
      const cells = raw.split('|').map((c) => c.trim()).filter(Boolean)
      const token = cells[0]?.match(/^(?:\*\*)?(?:\[?`?)([\w@./-]+)`?(?:\]\(([^)\s]+)\))?(?:\*\*)?$/)
      const said = cells.slice(1).sort((a, b) => b.length - a.length)[0]
      if (token && said && /\w+\s+\w+/.test(said)) say((token[2] && !/^https?:/.test(token[2]) && resolve(token[2], [], false)) || resolve(token[1], [], true), said, i + 1)
      continue
    }
    const item = raw.match(/^(\s*)(?:[-*+]|\d+\.)\s+(.*)$/)
    if (item) {
      const at = item[1].length
      list = list.filter((s) => s.at < at)
      const m = item[2].match(/^(?:\*\*)?(?:`([^`]+)`|\[`?([^\]`]+)`?\]\(([^)\s]+)\)|\*\*([\w@./-]+))(?:\*\*)?\/?\s*(?:\([^)]{0,90}\)\s*)?(?::(?:\*\*)?|--?|–|—|=|→|(?=\b(?:is|are|contains|provides|holds|implements)\b))\s*(\S.*)$/)
      const token = m ? m[1] || (m[3] && !/^https?:/.test(m[3]) ? m[3] : m[2]) || m[4] : item[2].match(/^(?:\*\*)?`([^`]+)`/)?.[1]
      const dir = token ? resolve(token, list.map((s) => s.dir).reverse(), Boolean(m?.[1] || m?.[3])) : null
      if (m && dir) say(dir, m[5].replace(/^(?:is|are|contains|provides|holds|implements)\s+/, ''), i + 1)
      if (dir) list.push({ at, dir })
      continue
    }
    if (raw.trim()) list = list.length && /^\s/.test(raw) ? list : []
    // a heading that names a folder, then its first sentence
    const head = raw.match(/^#{2,5}\s+(?:\d+[.)]\s*)?`?([\w@.-]+(?:\/[\w@.-]+)*)\/?`?\s*(?:\(`?([\w@./-]+)`?\))?\s*$/)
    const dir = head ? (head[2] && resolve(head[2], [], true)) || resolve(head[1], [], head[1].includes('/')) : null
    if (dir) {
      let j = i + 1
      while (j < lines.length && !lines[j].trim()) j++
      if (j < lines.length && /^[A-Z]/.test(lines[j]) && !/:\s*$/.test(lines[j])) say(dir, `${lines[j]} ${/[.!?]\s*$/.test(lines[j]) ? '' : lines[j + 1] || ''}`.slice(0, 700), j + 1)
    }
  }
  return out
}

// ─── A kernel's own words: a menu's title, a subsystem's title ───────────────────────────────────────────────────────
const sentence = (title) => (/[a-z]/.test(title) ? title : title.toLowerCase().replace(/^./, (c) => c.toUpperCase()))
export function readKconfig(text) {
  const lines = String(text || '').slice(0, 60000).split('\n', 400)
  for (let i = 0; i < lines.length; i++) {
    let m = lines[i].match(/^(?:main)?menu\s+"([^"]{4,90})"/)
    if (!m && /^menuconfig\s+\w+/.test(lines[i])) for (let j = i + 1; j < Math.min(lines.length, i + 6) && !m; j++) m = lines[j].match(/^\s+(?:bool|tristate|prompt)\s+"([^"]{4,90})"/)
    if (m) return { text: m[1].replace(/^Enable (?:the )?/i, '').replace(/^./, (c) => c.toUpperCase()), line: i + 1 }
  }
  return null
}
/** MAINTAINERS: the title over the files a subsystem keeps ("F: mm/"). → Map<dir, { text, line }> */
export function readMaintainers(text) {
  const out = new Map()
  let title = null
  let at = 0
  let files = []
  const close = () => {
    if (title) for (const f of files) {
      const was = out.get(f)
      if (!was || files.length < was.files) out.set(f, { text: sentence(title), line: at, files: files.length })
    }
    title = null
    files = []
  }
  const lines = String(text || '').slice(0, 1200000).split('\n', 60000)
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].slice(0, 200)
    const f = l.match(/^F:\s*([\w./-]+?)\/\*?\s*$/)
    if (f) files.push(f[1])
    else if (!l.trim()) close()
    else if (!/^[A-Z]:/.test(l) && /^[A-Z0-9]/.test(l) && !title) {
      title = l.trim()
      at = i + 1
    }
  }
  close()
  return out
}
/** Sphinx: `.. module:: django.forms` and its `:synopsis:`. → [{ module, text, line }] */
export function readSynopses(text) {
  const out = []
  const lines = String(text || '').slice(0, 300000).split('\n', 8000)
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\.\. module:: ([\w.]+)\s*$/)
    if (!m) continue
    for (let j = i + 1; j < Math.min(i + 5, lines.length); j++) {
      const s = lines[j].match(/^\s+:synopsis:\s*(\S.*)$/)
      if (!s) continue
      let said = s[1]
      for (let k = j + 1; k < lines.length && /^\s{8,}\S/.test(lines[k]) && said.length < 300; k++) said += ` ${lines[k].trim()}`
      out.push({ module: m[1], text: said, line: j + 1 })
      break
    }
  }
  return out
}

/**
 * A repository's reader of words. paths: every path; texts: what was read; manifests; name: the repository's.
 * → wordsOf({ dir, files, kind, lead }, { own, label }) → { text, file, line } or null
 */
export function makeWords({ paths, texts, name, holds = () => true }) {
  const dirs = new Set()
  for (const p of paths) for (let d = dirname(p); d && !dirs.has(d); d = dirname(d)) dirs.add(d)
  const byName = new Map()
  for (const d of dirs) (byName.get(base(d)) || byName.set(base(d), []).get(base(d))).push(d)
  const guide = new Map()
  const guides = [...texts.keys()].filter(isGuide).sort((a, b) => a.split('/').length - b.split('/').length || (a < b ? -1 : 1))
  for (const f of guides) for (const [dir, said] of readGuide(f, texts.get(f), dirs, byName)) if (!guide.has(dir)) guide.set(dir, said)
  const kept = texts.has('MAINTAINERS') ? readMaintainers(texts.get('MAINTAINERS')) : new Map()
  const synopses = new Map()
  for (const [f, text] of texts) if (isReference(f)) for (const s of readSynopses(text)) if (!synopses.has(s.module)) synopses.set(s.module, { ...s, file: f })
  const about = (m) => {
    if (!m?.about) return null
    const key = m.about.text.match(/^%([\w.-]+)%$/)?.[1]
    if (!key) return { ...m.about, file: m.file }
    // an editor extension's words are kept beside its manifest, by key
    const file = joinPath(m.dir, 'package.nls.json')
    let said = null
    try {
      const all = JSON.parse(texts.get(file) || '{}')
      said = Object.entries(all).find(([k]) => k.toLowerCase() === key.toLowerCase())?.[1]
    } catch { /* words that do not parse are no words */ }
    return typeof (said?.message ?? said) === 'string' ? { text: firstWords(said.message ?? said, WORDS_MAX), file, line: lineOf(texts.get(file), `"${key}"`) || 1 } : null
  }
  const ok = (said, names, least) => Boolean(said && sound(said.text) && tells(said.text, names, least))
  const rank = (f) => (/(?:^|\/)(?:doc\.go|__init__\.py|(?:lib|mod|main)\.rs|package-info\.java)$/.test(f) ? 0 : 1)

  const wordsOf = function wordsOf(part, { own = null, label = '' } = {}) {
    const { dir, files, kind, lead: only } = part
    // the folder around a "src" speaks for it only when the rest of it is not another part
    const around = /\/(?:src|lib|app)$/.test(dir || '') && dirname(dir) && holds(part, dirname(dir)) ? dirname(dir) : null
    const names = [label, kind === 'file' ? base(only).replace(/\.\w+$/, '') : base(dir || ''), name]
    const give = (said) => ({ text: lead(said.text), file: said.file, line: said.line || 1 })
    if (kind === 'file') {
      const said = texts.has(only) ? docWords(only, texts.get(only)) || classWords(only, texts.get(only)) : null
      return ok(said, names) ? give({ ...said, file: only }) : null
    }
    if (kind === 'files' && files.length > 1) return null
    const tries = [
      () => {
        // "Shop is a store for ..." on one of Shop's packages is about the whole: it tells no part from another
        const said = about(own)
        const whole = said && squashed(label) !== squashed(name) && new RegExp(`^${name.replace(/\W/g, '.')} is `, 'i').test(said.text)
        return whole ? null : said
      },
      () => (texts.has(`${dir}/Kconfig`) ? [{ ...readKconfig(texts.get(`${dir}/Kconfig`)), file: `${dir}/Kconfig` }, 1] : null),
      () => (kept.has(dir) ? [{ ...kept.get(dir), file: 'MAINTAINERS' }, 1] : null),
      () => {
        // one file among many speaks for the folder only where the language says it does
        const near = files.filter((f) => dirname(f) === dir || dirname(f) === `${dir}/src`)
        const info = `${dir}/package-info.java`
        const speak = [...near.filter((f) => files.length === 1 || /(?:^|\/)(?:__init__\.py|(?:lib|main|mod)\.rs|[^/]+\.go)$/.test(f)), ...(texts.has(info) ? [info] : [])]
        for (const f of speak.sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1)).slice(0, 80)) {
          const said = texts.has(f) ? docWords(f, texts.get(f)) : null
          if (ok(said, names)) return { ...said, file: f }
        }
        return null
      },
      () => guide.get(dir) || (around && guide.get(around)) || null,
      () => {
        const at = around ? [dir, around] : [dir]
        const f = at.flatMap((d) => ['README.md', 'readme.md', 'README.rst', 'README.mdx', 'README.txt', 'README'].map((r) => joinPath(d, r))).find((p) => dir && texts.has(p))
        const said = f ? readmeWords(texts.get(f), { strict: true }) : null
        if (!said) return null
        // a page titled for one matter of the part ("Managed human command checkpoints" in app-server) is not about the part
        const title = texts.get(f).slice(0, 20000).split('\n', said.line - 1).map((l) => l.slice(0, 300).match(/^#\s+(\S.*)$/)?.[1]).find(Boolean)
        // (the repository's own name is on every page of it, and tells no part from another)
        const all = tokens([label, own?.name || '', base(around || dir)].join(' '))
        const called = all.some((w) => !tokens(name).includes(w)) ? all.filter((w) => !tokens(name).includes(w)) : all
        const about = (s) => { const glued = tokens(s).join(''); return called.some((w) => tokens(s).some((x) => stem(x) === stem(w)) || (w.length > 2 && glued.includes(w))) }
        return title && !about(title) && !about(said.text) ? null : { ...said, file: f }
      },
      () => {
        // the module that goes by the folder's name beside it (runtime.rs for runtime)
        const f = ['.rs', '.rb'].map((e) => `${dir}${e}`).find((p) => texts.has(p))
        const said = f ? docWords(f, texts.get(f)) : null
        return said ? { ...said, file: f } : null
      },
      () => {
        if (!files.some((f) => languageOf(f) === 'Python')) return null
        const dotted = dir.split('/')
        for (let k = 0; k < dotted.length; k++) {
          const s = synopses.get(dotted.slice(k).join('.'))
          if (s) return { text: firstWords(s.text, WORDS_MAX), file: s.file, line: s.line }
        }
        return null
      },
    ]
    for (const next of tries) {
      const got = next()
      const [said, least] = Array.isArray(got) ? got : [got, 2]
      if (said?.text && ok(said, names, least)) return give(said)
    }
    return null
  }
  /** Whether the repository's guide says what a folder is. */
  wordsOf.told = (dir) => guide.has(dir)
  return wordsOf
}

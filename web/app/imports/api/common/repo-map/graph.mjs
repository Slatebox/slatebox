// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Who uses whom in a repository, file by file, in every language the reader knows, each use with the file and line that
// shows it. A name that fits no file here is an outside package (outside.mjs looks for the ones worth drawing); a name
// that fits several files is left out rather than guessed. Pure.
import { dirname, joinPath, normalize } from '../architecture/extract/paths.mjs'
import { familyOf, readCode } from './read-code.mjs'

const JS_EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.vue', '.svelte', '.astro', '/index.ts', '/index.tsx', '/index.js', '/index.jsx', '/index.mjs', '/index.vue']
const baseName = (p) => p.split('/').pop()
const stem = (p) => baseName(p).replace(/\.[^.]+$/, '')
const put = (map, key, value) => (map.get(key) || map.set(key, []).get(key)).push(value)
const camel = (s) => s.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('')
// Ruby's inflections that matter for a constant's name are an app's own (API, URL...): compared without case
const constKey = (name) => name.toLowerCase()

// What one reading may do, whatever a repository says. Each is several times what the largest of 53 repositories
// needs (460,000 steps, 55,000 imports, 6,000 names, 30,000 mentions). At a limit the map claims less and says that some of the repository is missing (full): it never guesses.
// steps: names looked up to find what is imported; imports: kept of all files together
export const GRAPH_LIMITS = Object.freeze({ steps: 4000000, imports: 300000, names: 100000, mentions: 1500000, projects: 300, places: 32 })

/**
 * The finder of names. code: every path of drawn code (read or not); said: Map<path, readCode()>; manifests; tsPaths:
 * [{ dir, base, paths }]. → find(spec, from) → { path } | { dir } | { pkg } | null; find.full(): it ran out of steps
 */
export function makeFinder({ code, said, manifests, tsPaths = [] }) {
  const files = new Set(code)
  const dirs = new Set()
  // every loop below pays for its turns
  let left = GRAPH_LIMITS.steps
  const spend = (n) => { left -= n }
  for (const p of code) for (let d = dirname(p); d && !dirs.has(d); d = dirname(d)) dirs.add(d)
  const npm = new Map()
  const crates = new Map()
  const gomods = new Map()
  const psr4 = new Map()
  const pyRoots = new Set(['', 'src', 'lib', 'python'])
  const pyDirs = new Set(code.filter((p) => familyOf(p) === 'python').map(dirname))
  const dart = new Map()
  for (const m of manifests) {
    if (m.kind === 'npm' && m.name && !npm.has(m.name)) npm.set(m.name, m.dir)
    if (m.kind === 'cargo' && m.name) crates.set(m.name.replace(/-/g, '_'), m.dir)
    if (m.kind === 'go' && !gomods.has(m.module)) gomods.set(m.module, m)
    if (m.kind === 'dart' && m.name) dart.set(m.name, m.dir)
    if (m.kind === 'python' || m.kind === 'python-deps') {
      pyRoots.add(m.dir)
      pyRoots.add(joinPath(m.dir, 'src'))
      if (m.root) pyRoots.add(m.root)
    }
    for (const { ns, dir } of m.psr4 || []) put(psr4, ns, dir)
  }
  const crateDirs = [...crates.values()].sort((a, b) => b.length - a.length)

  // names that files go by: JVM and .NET packages, PHP classes, Elixir modules, Ruby constants, C headers, Swift modules
  const packages = new Map()
  const classes = new Map()
  const modules = new Map()
  const constants = new Map()
  const bySuffix = new Map()
  const swift = new Map()
  for (const p of code) {
    const family = familyOf(p)
    const own = said.get(p)
    if (family === 'jvm') {
      const jvm = own?.name || dirname(p).match(/(?:^|\/)(?:java|kotlin|scala|groovy)\/(.+)$/)?.[1]?.replace(/\//g, '.')
      if (jvm) {
        put(packages, jvm, p)
        classes.set(`${jvm}.${stem(p)}`, p)
      }
    } else if (family === 'dotnet' && own?.name) put(packages, own.name, p)
    else if (family === 'php' && own?.name) classes.set(`${own.name}\\${stem(p)}`, p)
    else if (family === 'elixir') for (const n of own?.names || []) modules.set(n, p)
    else if (family === 'ruby') {
      const m = p.match(/(?:^|\/)(?:app\/[^/]+|lib|packs\/[^/]+\/app\/[^/]+)\/(?:concerns\/)?(.+)\.rb$/)
      if (m) {
        const key = constKey(m[1].split('/').map(camel).join('::'))
        constants.set(key, constants.has(key) && constants.get(key) !== p ? null : p)
      }
    } else if (family === 'c') put(bySuffix, baseName(p), p)
    else if (family === 'lua') put(bySuffix, stem(p), p)
    else if (family === 'swift') {
      const m = p.match(/^(.*?(?:^|\/)Sources\/([^/]+))\//)
      if (m) swift.set(m[2], m[1])
    }
  }

  const js = (base) => {
    spend(12)
    const at = normalize(base)
    if (files.has(at)) return at
    for (const ext of JS_EXT) if (files.has(at + ext)) return at + ext
    // TypeScript names the file it will become: './x.js' is x.ts
    const bare = at.replace(/\.[cm]?jsx?$/, '')
    if (bare !== at) for (const ext of JS_EXT) if (files.has(bare + ext)) return bare + ext
    return null
  }
  const here = (from, dir) => !dir || from.startsWith(`${dir}/`)
  // of a list of folders, those around a file: the same for every file of a folder
  const around = (list, keep) => {
    const known = new Map()
    return (from) => {
      const dir = dirname(from)
      if (!known.has(dir)) {
        spend(list.length / 8)
        known.set(dir, keep(list, from))
      }
      return known.get(dir)
    }
  }
  /** A name and what is before each `mark` in it, the longest first: "a/b/c", "a/b", "a". */
  const heads = function* (name, mark) {
    for (let at = name; at; at = at.includes(mark) ? at.slice(0, at.lastIndexOf(mark)) : '') {
      spend(1)
      yield at
    }
  }
  const aliasesOf = around(tsPaths, (list, from) => list.filter((t) => here(from, t.dir)))
  const pyList = [...pyRoots]
  const pyAround = around(pyList, (list, from) => list.filter((root) => here(from, root)))
  const pyElsewhere = new Map()
  const crateOf = around(crateDirs, (list, from) => list.find((d) => here(from, d)) ?? '')
  const suffixes = new Map()
  /** The files whose path ends in a name. */
  const endingIn = (tail, last, fits) => {
    if (!suffixes.has(tail)) {
      const list = bySuffix.get(last) || []
      spend(list.length / 4)
      suffixes.set(tail, list.filter(fits))
    }
    return suffixes.get(tail)
  }

  const FIND = {
    js(spec, from) {
      if (spec.startsWith('node:')) return null
      if (/^\.{0,2}\//.test(spec) || spec === '.' || spec === '..') {
        const at = joinPath(spec.startsWith('/') ? '' : dirname(from), spec.split('?')[0])
        const path = js(at)
        return path ? { path } : null
      }
      for (const t of aliasesOf(from)) {
        spend(t.paths.length / 4)
        for (const [alias, targets] of t.paths) {
          const star = alias.endsWith('*')
          const head = star ? alias.slice(0, -1) : alias
          if (star ? !spec.startsWith(head) : spec !== alias) continue
          for (const target of targets) {
            const path = js(joinPath(t.base, star ? target.replace('*', spec.slice(head.length)) : target))
            if (path) return { path }
          }
        }
      }
      const parts = spec.split('/')
      const name = spec.startsWith('@') || parts[0] === 'meteor' ? parts.slice(0, 2).join('/') : parts[0]
      if (npm.has(name)) {
        const dir = npm.get(name)
        const rest = spec.slice(name.length + 1)
        const path = rest ? js(joinPath(dir, rest)) || js(joinPath(dir, 'src', rest)) : js(joinPath(dir, 'src/index')) || js(joinPath(dir, 'index'))
        return path ? { path } : { dir }
      }
      // the usual aliases of a bundler, where the folder is there to prove them
      const alias = spec.match(/^(?:@|~|src|app|#)\/(.+)$/)
      if (alias) {
        // (a folder that is not there holds no file: asked first, it saves the thirty endings a file may have)
        const top = alias[1].includes('/') && !/(?:^|\/)\.\.?(?:\/|$)/.test(alias[1]) ? alias[1].slice(0, alias[1].indexOf('/')) : ''
        for (let d = dirname(from); ; d = dirname(d)) {
          for (const root of spec.startsWith('src/') ? ['src'] : spec.startsWith('app/') ? ['app', 'javascript'] : ['src', '', 'app']) {
            spend(1)
            const at = joinPath(d, root, top)
            if (at && !dirs.has(at)) continue
            const path = js(joinPath(d, root, alias[1]))
            if (path) return { path }
          }
          if (!d) break
        }
        return null
      }
      return /^[a-z@]/i.test(name) ? { pkg: name } : null
    },
    python(spec, from) {
      let rest = spec
      let roots = null
      if (spec.startsWith('.')) {
        const ups = spec.match(/^\.+/)[0].length
        let base = dirname(from)
        for (let k = 1; k < ups; k++) base = dirname(base)
        rest = spec.slice(ups)
        roots = [base]
      }
      const rel = rest.replace(/\./g, '/')
      const at = (root) => spend(2) || (rel ? [`${rel}.py`, `${rel}/__init__.py`] : ['__init__.py']).map((c) => (root ? `${root}/${c}` : c)).find((p) => files.has(p))
      if (spec.startsWith('.')) {
        const path = at(roots[0])
        return path ? { path } : null
      }
      // an app's own folder is a root (backend/app/main.py says "from app.models import ..."), the nearest first; a
      // package is not one: in django/db/backends/sqlite3, "import sqlite3" is Python's
      for (let d = dirname(from); ; d = dirname(d)) {
        const path = d && files.has(`${d}/__init__.py`) ? null : at(d) || at(d ? `${d}/src` : 'src')
        if (path) return { path }
        if (!d) break
      }
      // another package of the repository, by its folder; a loose file of the same name elsewhere (two services' logger.py)
      // is not it
      if (!pyElsewhere.has(rel)) {
        let found = null
        for (const root of pyList) {
          const path = at(root)
          if (path && (path !== joinPath(root, `${rel}.py`) || rel.includes('/'))) found = path
          if (found || left <= 0) break
        }
        pyElsewhere.set(rel, found)
      }
      if (pyElsewhere.get(rel)) return { path: pyElsewhere.get(rel) }
      // (a folder with no Python of its own is no module: with a src/time beside it, "import time" is still Python's)
      for (const root of pyAround(from)) if (spend(1) || (rel.includes('/') ? dirs : pyDirs).has(joinPath(root, rel))) return { dir: joinPath(root, rel) }
      return { pkg: spec }
    },
    go(spec) {
      for (const head of heads(spec, '/')) if (gomods.has(head)) {
        const dir = joinPath(gomods.get(head).dir, spec.slice(head.length + 1))
        return !dir || dirs.has(dir) ? { dir } : null
      }
      return spec.split('/')[0].includes('.') ? { pkg: spec } : null
    },
    rust(spec, from) {
      const root = crateOf(from)
      const src = joinPath(root, 'src')
      const inside = (base, parts) => {
        for (let k = parts.length; k > 0; k--) for (const tail of ['.rs', '/mod.rs']) {
          spend(1)
          const path = joinPath(base, parts.slice(0, k).join('/')) + tail
          if (files.has(path)) return path
        }
        return null
      }
      const own = /(?:^|\/)(?:mod|lib|main)\.rs$/.test(from) ? dirname(from) : from.replace(/\.rs$/, '')
      if (spec.startsWith('mod:')) {
        const path = inside(own, [spec.slice(4)])
        return path ? { path } : null
      }
      const parts = spec.split('::').filter(Boolean)
      if (parts[0] === 'crate') {
        const path = inside(src, parts.slice(1))
        return path ? { path } : null
      }
      if (parts[0] === 'self' || parts[0] === 'super') {
        let base = own
        let k = 0
        while (parts[k] === 'self' || parts[k] === 'super') {
          if (parts[k] === 'super') base = dirname(base)
          k++
        }
        const path = inside(base, parts.slice(k))
        return path ? { path } : null
      }
      if (['std', 'core', 'alloc'].includes(parts[0])) return null
      if (crates.has(parts[0])) {
        const dir = crates.get(parts[0])
        const path = inside(joinPath(dir, 'src'), parts.slice(1))
        return path ? { path } : { dir }
      }
      return /^[a-z]/.test(parts[0] || '') ? { pkg: parts[0] } : null
    },
    jvm(spec) {
      if (classes.has(spec)) return { path: classes.get(spec) }
      for (const head of heads(spec, '.')) {
        if (head === spec) continue
        if (classes.has(head)) return { path: classes.get(head) }
        if (packages.has(head)) return { path: packages.get(head)[0] }
      }
      if (packages.has(spec)) return { path: packages.get(spec)[0] }
      return /^(?:java|javax|kotlin|kotlinx|scala|android)\b/.test(spec) ? null : { pkg: spec }
    },
    dotnet(spec) {
      // a namespace spread over folders names no one place (the types used say which: mentions)
      const list = packages.get(spec)
      if (list) return new Set(list.map(dirname)).size === 1 ? { path: list[0] } : null
      return /^System\b/.test(spec) ? null : { pkg: spec }
    },
    php(spec, from) {
      if (spec.startsWith('./')) {
        const path = joinPath(dirname(from), spec)
        return files.has(path) ? { path } : null
      }
      if (classes.has(spec)) return { path: classes.get(spec) }
      for (const ns of heads(spec, '\\')) for (const dir of psr4.get(ns) || []) {
        spend(1)
        const path = joinPath(dir, `${spec.slice(ns.length + 1).replace(/\\/g, '/')}.php`)
        if (files.has(path)) return { path }
      }
      return { pkg: spec }
    },
    ruby(spec, from) {
      if (spec.startsWith('::')) {
        const parts = spec.slice(2).split('::')
        for (let k = parts.length; k > 0; k--) {
          spend(1)
          const path = constants.get(constKey(parts.slice(0, k).join('::')))
          if (path) return path === from ? null : { path }
        }
        return null
      }
      const tail = spec.endsWith('.rb') ? '' : '.rb'
      if (spec.startsWith('./')) {
        const path = joinPath(dirname(from), spec) + tail
        return files.has(path) ? { path } : null
      }
      for (let d = dirname(from); ; d = dirname(d)) {
        spend(3)
        for (const root of ['', 'lib', 'app']) if (files.has(joinPath(d, root, spec + tail))) return { path: joinPath(d, root, spec + tail) }
        if (!d) break
      }
      return { pkg: spec }
    },
    c(spec, from) {
      const rel = spec.replace(/^\.\//, '')
      if (spec.startsWith('./')) {
        const path = joinPath(dirname(from), rel)
        if (files.has(path)) return { path }
      }
      const tail = normalize(rel)
      const fits = endingIn(tail, baseName(tail), (p) => p === tail || p.endsWith(`/${tail}`))
      if (fits.length === 1) return { path: fits[0] }
      if (fits.length > 1) {
        // the include folder shown on the command line is not known: the nearest one to the file, when one is nearest
        spend(fits.length)
        const near = (p) => {
          let n = 0
          for (let i = 0; i < p.length && p[i] === from[i]; i++) if (p[i] === '/') n += 1
          return n
        }
        let best = null
        let next = null
        for (const p of fits) {
          const one = { p, near: near(p) }
          const before = (a, b) => !b || a.near > b.near || (a.near === b.near && a.p.length < b.p.length)
          if (before(one, best)) [best, next] = [one, best]
          else if (before(one, next)) next = one
        }
        return best.near > next.near || best.p.length < next.p.length ? { path: best.p } : null
      }
      return { pkg: rel }
    },
    swift: (spec) => (swift.has(spec) ? { dir: swift.get(spec) } : { pkg: spec }),
    dart(spec, from) {
      if (spec.startsWith('dart:')) return null
      const m = spec.match(/^package:([\w]+)\/(.+)$/)
      if (m && !dart.has(m[1])) return { pkg: m[1] }
      const path = m ? joinPath(dart.get(m[1]), 'lib', m[2]) : joinPath(dirname(from), spec)
      return files.has(path) ? { path } : m ? { dir: dart.get(m[1]) } : null
    },
    elixir(spec) {
      const parts = spec.split('.')
      for (let k = parts.length; k > 1 || (k === 1 && parts.length === 1); k--) {
        spend(1)
        const path = modules.get(parts.slice(0, k).join('.'))
        if (path) return { path }
        if (k === 1) break
      }
      return { pkg: spec }
    },
    zig(spec, from) {
      const path = joinPath(dirname(from), spec)
      return files.has(path) ? { path } : null
    },
    lua(spec) {
      const tail = spec.replace(/\./g, '/')
      const fits = endingIn(tail, tail.split('/').pop(), (p) => p.replace(/\.lua$/, '').endsWith(tail))
      return fits.length === 1 ? { path: fits[0] } : null
    },
    sol(spec, from) {
      const path = joinPath(dirname(from), spec)
      return files.has(path) ? { path } : { pkg: spec }
    },
  }
  const find = (spec, from) => {
    if (left <= 0) return null
    spend(1)
    return FIND[familyOf(from)]?.(spec, from) ?? null
  }
  find.full = () => left <= 0
  return find
}

/**
 * The uses of a repository's code. full: a limit was met, and some are missing. → { said, full, uses: [{ from, path?|dir?, line }], outside: Map<package, [{ file, line }]> }
 * texts: Map<path, text> of the files read; code: every drawn path.
 */
export function readGraph({ code, texts, manifests, tsPaths }) {
  const said = new Map()
  let room = GRAPH_LIMITS.imports
  let cut = false
  for (const p of code) if (texts.has(p)) {
    const file = readCode(p, texts.get(p), { most: room })
    room -= file.imports.length
    if (file.full) cut = true
    said.set(p, file)
  }
  const find = makeFinder({ code, said, manifests, tsPaths })
  const uses = []
  const outside = new Map()
  for (const [from, { imports }] of said) {
    for (const { spec, line, times, maybe } of imports) {
      const to = find(spec, from)
      if (!to) continue
      if (to.pkg) {
        if (!maybe) put(outside, to.pkg, { file: from, line, times })
      } else if (to.path !== from) uses.push({ from, path: to.path ?? null, dir: to.dir ?? null, line, times })
    }
  }
  const named = mentions(code, texts, said, manifests)
  for (const list of [named, exported(code, texts)]) for (const u of list) uses.push(u)
  return { said, uses, outside, full: cut || room <= 0 || find.full() || Boolean(named.full) }
}

// ─── Names used with no import ───────────────────────────────────────────────────────────────────
// Files of one Java package, one Go folder or one Swift module use each other's types with no import, and a C# file
// names a whole namespace: there the type's own name is the proof. Only a name declared once in its reach counts.
const DECLARES = {
  jvm: /^\s*(?:(?:public|private|protected|internal|abstract|final|sealed|static|open|data|case|non-sealed|inline|value|annotation|enum)\s+)*(?:class|interface|enum|record|object|trait)\s+([A-Z]\w{2,})/,
  dotnet: /^\s*(?:(?:public|private|protected|internal|abstract|sealed|static|partial|readonly|ref|file)\s+)*(?:class|interface|enum|record(?:\s+(?:class|struct))?|struct)\s+([A-Z]\w{2,})/,
  swift: /^\s*(?:@\w+(?:\([^)]*\))?\s+)*(?:(?:public|private|fileprivate|internal|open|final|indirect)\s+)*(?:class|struct|enum|protocol|actor)\s+([A-Z]\w{2,})/,
  go: /^(?:type\s+([A-Za-z]\w{2,})\b|func\s+([A-Za-z]\w{2,})\s*[([])/,
}
export const MENTION_FILES = 3000

/**
 * A C# file names only what its own project holds and what that project refers to (<ProjectReference>, theirs too): a
 * page's own "string OrderStatus" is not another project's enum of that name. at(file) → its project's folder or null;
 * sees(project) → Set<project folder>, only itself where not every reference is known (one left out could hold a second
 * type of the same name). null where the repository says no reference at all.
 */
function projectsOf(manifests) {
  const refs = new Map()
  const cut = new Set()
  const all = manifests.filter((m) => m.kind === 'dotnet')
  const dirs = new Set(all.map((m) => m.dir))
  for (const m of all) {
    refs.set(m.dir, [...new Set(m.refs.map((r) => r.dir))].filter((d) => dirs.has(d)))
    if (m.cut) cut.add(m.dir)
  }
  if (![...refs.values()].some((r) => r.length)) return null
  const seen = new Map()
  const at = (p) => {
    for (let d = dirname(p); ; d = dirname(d)) {
      if (refs.has(d)) return d
      if (!d) return null
    }
  }
  const sees = (project) => {
    if (seen.has(project)) return seen.get(project)
    let near = new Set([project])
    for (const d of near) {
      for (const r of refs.get(d)) near.add(r)
      if (cut.has(d) || near.size > GRAPH_LIMITS.projects) {
        near = new Set([project])
        reader.full = true
        break
      }
    }
    seen.set(project, near)
    return near
  }
  const reader = { at, sees, full: false }
  return reader
}

// C# calls properties and parameters as it calls types ("string Buyer,"), so a word counts only where a type stands.
const BEFORE_TYPE = /(?:^|[^\w.])(?:new|is|as|not|or|and|out|ref|in|params|public|private|protected|internal|static|readonly|abstract|virtual|override|sealed|async|const|event|required|partial|extern|volatile|unsafe|scoped|this|using|await|return|throw|case|else|do|foreach|stackalloc)\s+$/
const A_NAME = /(?:\w|\w\?|[\w>?\]]>|[\w>?]\[[,\s]*\]\??|\w>\??)\s+$/
/** Whether the word at from..to of a line of C# is a type there: { type } or, as a member or a parameter called so, { name }. */
export function csharpUse(line, from, to) {
  const said = line.slice(Math.max(0, from - 160), from)
  const after = line.slice(to, to + 80)
  // (a type may be said with its namespace, "Models.Orders.Order order"; what else follows a point is a member)
  const before = said.replace(/(?<![\w.])(?:[A-Z]\w*\.)+$/, '')
  if (/\.\s*$/.test(before)) return {}
  const keyword = BEFORE_TYPE.test(before)
  // "string Buyer", "List<Order> Buyer", "class Buyer"
  if (!keyword && A_NAME.test(before)) return { name: true }
  // "Buyer = x", "Buyer: x"
  if (/^\s*(?:=(?![=>])|:(?!:))/.test(after)) return {}
  // "Buyer buyer", "Buyer? buyer", "Buyer[] all", "Buyer<T> one"
  if (/^(?:<[\w\s,.<>?[\]]*>)?\??(?:\[[,\s]*\])*\??\s+(?!(?:is|as|in|and|or|not|when|switch|with|where|on|equals|into|by|ascending|descending)\b)[A-Za-z_@]/.test(after) || /(?:^|[^\w.])(?:new|is|as|not|stackalloc)\s+$/.test(before)) return { type: true }
  // "IHandler<Buyer>" at the end of a line or in a list of what a class is ("Handle<Buyer>()" is a method)
  if (/^<[\w\s,.<>?[\]]*>\s*(?:[,{]|$)/.test(after)) return { type: true }
  // "List<Buyer>", "IHandler<Order, Buyer>", "(Buyer)x", "typeof(Buyer)", "class Order : Entity, Buyer", "[Buyer]"
  if (/<[\w\s,.?[\]<>]*$/.test(before) && /^[\w\s,.?[\]<]*>/.test(after)) return { type: true }
  if (/\(\s*$/.test(before) && (/^\??\)\s*[\w("@]/.test(after) || (/\b(?:typeof|nameof|default|sizeof|catch)\s*\(\s*$/.test(before) && /^\s*(?:<[,\s]*>)?\s*\)/.test(after)))) return { type: true }
  if (/(?:\b(?:class|record|struct|interface)\s+\w[^:]*|\bwhere\s+\w+\s*):[^:;={]*$/.test(before) || (/(?:^|\))\s*:\s+[^:;={?(]*$/.test(before) && /^\s*(?:[,{]|$)/.test(after))) return { type: true }
  // "OrderStatus.Paid"; a property of the same name in this file may be meant (maybe)
  return before === said && /^\s*\./.test(after) ? { maybe: true } : {}
}

export function mentions(code, texts, said, manifests = []) {
  const module = (p) => p.match(/^(?:.*\/)?(?:Sources|Tests)\/[^/]+(?=\/)/)?.[0] || ''
  const reach = (p, family) => (family === 'jvm' ? `jvm:${said.get(p)?.name || dirname(p)}` : family === 'go' ? `go:${dirname(p)}` : family === 'swift' ? `swift:${module(p)}` : family)
  const projects = projectsOf(manifests)
  const project = new Map()
  const files = code.filter((p) => DECLARES[familyOf(p)] && texts.has(p))
  if (!files.length || files.length > MENTION_FILES) return []
  const declared = new Map()
  const keyOf = (of) => (of === null ? 'dotnet' : `dotnet:${of}`)
  const declare = (key, name, p) => {
    const names = declared.get(key) || declared.set(key, new Map()).get(key)
    const was = names.get(name)
    if (was === undefined) room -= 1
    names.set(name, was === undefined || was === p ? p : null)
  }
  // C#, by project: what each declares is in `declared`, and here is which projects declare a name (null: a great many)
  const places = new Map()
  let room = GRAPH_LIMITS.names
  for (const p of files) {
    const family = familyOf(p)
    const of = family === 'dotnet' && projects ? projects.at(p) : undefined
    if (of !== undefined) project.set(p, of)
    const key = of === undefined ? reach(p, family) : keyOf(of)
    for (const line of texts.get(p).split('\n', 20000)) {
      if (line.length > 400) continue
      const m = line.match(DECLARES[family])
      const name = m && (m[1] || m[2])
      if (!name || (family === 'go' && /^(?:main|init|Test\w*)$/.test(name))) continue
      declare(key, name, p)
      if (of === undefined) continue
      const at = places.get(name)
      if (at === undefined) places.set(name, [of])
      else if (at && !at.includes(of)) at.length < GRAPH_LIMITS.places ? at.push(of) : places.set(name, null)
    }
    // (with some names unknown, one that is left could look like the only one of its kind: then none is used)
    if (room <= 0) return Object.assign([], { full: true })
  }
  let left = GRAPH_LIMITS.mentions
  // a C# name is its own project's, else the one that the projects it refers to declare
  const seenFrom = (home) => {
    const own = declared.get(keyOf(home))
    const sees = home === null ? null : projects.sees(home)
    return (w) => {
      const at = places.get(w)
      if (at === undefined) return null
      const mine = own?.get(w)
      if (mine !== undefined) return mine
      if (!at || !sees) return null
      left -= at.length / 8
      const fits = at.filter((of) => sees.has(of))
      return fits.length === 1 ? declared.get(keyOf(fits[0])).get(w) : null
    }
  }
  const out = []
  for (const p of files) {
    const sharp = /\.cs$/.test(p)
    const names = project.has(p) ? places : declared.get(reach(p, familyOf(p)))
    if (!names || names.size < 2) continue
    const find = project.has(p) ? seenFrom(project.get(p)) : (w) => names.get(w)
    const seen = new Set([p])
    // (C#: what is used by its own members, "Buyer.Name", until the file shows a property or parameter called Buyer)
    const maybe = new Map()
    const called = new Set()
    const lines = texts.get(p).split('\n', 20000)
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (line.length > 600 || /^\s*(?:\/\/|\/?\*|#|import\b|using\b|package\b|namespace\b)/.test(line)) continue
      const bare = line.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\/\/.*$/, '')
      for (const m of bare.matchAll(/[A-Za-z_]\w{2,}/g)) {
        const w = m[0]
        if (!names.has(w)) continue
        if ((left -= sharp ? 4 : 1) <= 0) return Object.assign(out, { full: true })
        const to = find(w)
        if (!to || seen.has(to)) continue
        const use = { from: p, path: to, dir: null, line: i + 1 }
        if (sharp) {
          const is = csharpUse(bare, m.index, m.index + w.length)
          if (is.name) called.add(to)
          if (is.maybe && !maybe.has(to)) maybe.set(to, use)
          if (!is.type) continue
        }
        seen.add(to)
        out.push(use)
      }
    }
    for (const [to, use] of maybe) if (!seen.has(to) && !called.has(to)) out.push(use)
  }
  return projects?.full ? Object.assign(out, { full: true }) : out
}

// A kernel's parts reach each other through shared headers, so its includes all point at one folder. The names a file
// hands out (EXPORT_SYMBOL) say who really calls whom: one use for each file that calls into another, at its line.
export const EXPORTED = Object.freeze({ least: 50, chars: 24 * 1024 * 1024, perFile: 40000 })
export function exported(code, texts) {
  const files = code.filter((p) => familyOf(p) === 'c' && /\.c$/.test(p) && texts.has(p))
  const names = new Map()
  for (const p of files) {
    const text = texts.get(p)
    if (!text.includes('EXPORT_SYMBOL')) continue
    for (const m of text.matchAll(/^EXPORT_SYMBOL\w*\((\w{4,80})/gm)) names.set(m[1], names.has(m[1]) && names.get(m[1]) !== p ? null : p)
  }
  if (names.size < EXPORTED.least) return []
  const out = []
  let left = EXPORTED.chars
  for (const p of files) {
    const text = texts.get(p).slice(0, EXPORTED.perFile)
    if ((left -= text.length) < 0) break
    const seen = new Set([p])
    let line = 1
    let from = 0
    for (const m of text.matchAll(/\b[a-z_]\w{3,79}(?=\()/g)) {
      const to = names.get(m[0])
      if (!to || seen.has(to)) continue
      seen.add(to)
      for (let i = text.indexOf('\n', from); i >= 0 && i < m.index; i = text.indexOf('\n', i + 1)) line += 1
      from = m.index
      out.push({ from: p, path: to, dir: null, line })
    }
  }
  return out
}

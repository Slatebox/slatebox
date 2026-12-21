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

/**
 * The finder of names. code: every path of drawn code (read or not); said: Map<path, readCode()>; manifests; tsPaths:
 * [{ dir, base, paths }]. → find(spec, from) → { path } | { dir } | { pkg } | null
 */
export function makeFinder({ code, said, manifests, tsPaths = [] }) {
  const files = new Set(code)
  const dirs = new Set()
  for (const p of code) for (let d = dirname(p); d && !dirs.has(d); d = dirname(d)) dirs.add(d)
  const npm = new Map()
  const crates = new Map()
  const gomods = []
  const psr4 = []
  const pyRoots = new Set(['', 'src', 'lib', 'python'])
  const pyDirs = new Set(code.filter((p) => familyOf(p) === 'python').map(dirname))
  const dart = new Map()
  for (const m of manifests) {
    if (m.kind === 'npm' && m.name && !npm.has(m.name)) npm.set(m.name, m.dir)
    if (m.kind === 'cargo' && m.name) crates.set(m.name.replace(/-/g, '_'), m.dir)
    if (m.kind === 'go') gomods.push(m)
    if (m.kind === 'dart' && m.name) dart.set(m.name, m.dir)
    if (m.kind === 'python' || m.kind === 'python-deps') {
      pyRoots.add(m.dir)
      pyRoots.add(joinPath(m.dir, 'src'))
      if (m.root) pyRoots.add(m.root)
    }
    if (m.psr4) psr4.push(...m.psr4)
  }
  gomods.sort((a, b) => b.module.length - a.module.length)
  psr4.sort((a, b) => b.ns.length - a.ns.length)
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
    const at = normalize(base)
    if (files.has(at)) return at
    for (const ext of JS_EXT) if (files.has(at + ext)) return at + ext
    // TypeScript names the file it will become: './x.js' is x.ts
    const bare = at.replace(/\.[cm]?jsx?$/, '')
    if (bare !== at) for (const ext of JS_EXT) if (files.has(bare + ext)) return bare + ext
    return null
  }
  const here = (from, dir) => !dir || from.startsWith(`${dir}/`)

  const FIND = {
    js(spec, from) {
      if (spec.startsWith('node:')) return null
      if (/^\.{0,2}\//.test(spec) || spec === '.' || spec === '..') {
        const at = joinPath(spec.startsWith('/') ? '' : dirname(from), spec.split('?')[0])
        const path = js(at)
        return path ? { path } : null
      }
      for (const t of tsPaths) {
        if (!here(from, t.dir)) continue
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
        for (let d = dirname(from); ; d = dirname(d)) {
          for (const root of spec.startsWith('src/') ? ['src'] : spec.startsWith('app/') ? ['app', 'javascript'] : ['src', '', 'app']) {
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
      let roots = pyRoots
      if (spec.startsWith('.')) {
        const ups = spec.match(/^\.+/)[0].length
        let base = dirname(from)
        for (let k = 1; k < ups; k++) base = dirname(base)
        rest = spec.slice(ups)
        roots = [base]
      }
      const rel = rest.replace(/\./g, '/')
      const at = (root) => (rel ? [`${rel}.py`, `${rel}/__init__.py`] : ['__init__.py']).map((c) => (root ? `${root}/${c}` : c)).find((p) => files.has(p))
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
      for (const root of roots) {
        const path = at(root)
        if (path && path !== joinPath(root, `${rel}.py`)) return { path }
        if (path && rel.includes('/')) return { path }
      }
      // (a folder with no Python of its own is no module: with a src/time beside it, "import time" is still Python's)
      for (const root of roots) if (here(from, root) && (rel.includes('/') ? dirs : pyDirs).has(joinPath(root, rel))) return { dir: joinPath(root, rel) }
      return { pkg: spec }
    },
    go(spec) {
      for (const m of gomods) if (spec === m.module || spec.startsWith(`${m.module}/`)) {
        const dir = joinPath(m.dir, spec.slice(m.module.length + 1))
        return !dir || dirs.has(dir) ? { dir } : null
      }
      return spec.split('/')[0].includes('.') ? { pkg: spec } : null
    },
    rust(spec, from) {
      const root = crateDirs.find((d) => here(from, d)) ?? ''
      const src = joinPath(root, 'src')
      const inside = (base, parts) => {
        for (let k = parts.length; k > 0; k--) for (const tail of ['.rs', '/mod.rs']) {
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
      const parts = spec.split('.')
      for (let k = parts.length - 1; k > 0; k--) {
        const head = parts.slice(0, k).join('.')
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
      for (const { ns, dir } of psr4) if (spec === ns || spec.startsWith(`${ns}\\`)) {
        const path = joinPath(dir, `${spec.slice(ns.length + 1).replace(/\\/g, '/')}.php`)
        if (files.has(path)) return { path }
      }
      return { pkg: spec }
    },
    ruby(spec, from) {
      if (spec.startsWith('::')) {
        const parts = spec.slice(2).split('::')
        for (let k = parts.length; k > 0; k--) {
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
      const fits = (bySuffix.get(baseName(tail)) || []).filter((p) => p === tail || p.endsWith(`/${tail}`))
      if (fits.length === 1) return { path: fits[0] }
      if (fits.length > 1) {
        // the include folder shown on the command line is not known: the nearest one to the file, when one is nearest
        const near = (p) => { const a = p.split('/'), b = from.split('/'); let i = 0; while (a[i] === b[i] && i < a.length) i++; return i }
        const sorted = fits.sort((a, b) => near(b) - near(a) || a.length - b.length)
        if (near(sorted[0]) > near(sorted[1]) || sorted[0].length < sorted[1].length) return { path: sorted[0] }
        return null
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
      const fits = (bySuffix.get(spec.split(/[./]/).pop()) || []).filter((p) => p.replace(/\.lua$/, '').endsWith(spec.replace(/\./g, '/')))
      return fits.length === 1 ? { path: fits[0] } : null
    },
    sol(spec, from) {
      const path = joinPath(dirname(from), spec)
      return files.has(path) ? { path } : { pkg: spec }
    },
  }
  return (spec, from) => {
    const find = FIND[familyOf(from)]
    return find ? find(spec, from) : null
  }
}

/**
 * The uses of a repository's code. → { said, uses: [{ from, path?|dir?, line }], outside: Map<package, [{ file, line }]> }
 * texts: Map<path, text> of the files read; code: every drawn path.
 */
export function readGraph({ code, texts, manifests, tsPaths }) {
  const said = new Map()
  for (const p of code) if (texts.has(p)) said.set(p, readCode(p, texts.get(p)))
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
  uses.push(...mentions(code, texts, said, manifests), ...exported(code, texts))
  return { said, uses, outside }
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
 * page's own "string OrderStatus" is not another project's enum of that name. → (file) → project folder or null, and
 * (project) → Set<project folder>; null where the repository says no reference at all.
 */
function projectsOf(manifests) {
  const refs = new Map(manifests.filter((m) => m.kind === 'dotnet').map((m) => [m.dir, m.refs.map((r) => r.dir)]))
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
    const all = new Set([project])
    for (const d of all) for (const r of refs.get(d) || []) all.add(r)
    seen.set(project, all)
    return all
  }
  return { at, sees }
}

export function mentions(code, texts, said, manifests = []) {
  const module = (p) => p.match(/^(?:.*\/)?(?:Sources|Tests)\/[^/]+(?=\/)/)?.[0] || ''
  const reach = (p, family) => (family === 'jvm' ? `jvm:${said.get(p)?.name || dirname(p)}` : family === 'go' ? `go:${dirname(p)}` : family === 'swift' ? `swift:${module(p)}` : family)
  const projects = projectsOf(manifests)
  const project = new Map()
  const files = code.filter((p) => DECLARES[familyOf(p)] && texts.has(p))
  if (!files.length || files.length > MENTION_FILES) return []
  const declared = new Map()
  for (const p of files) {
    const family = familyOf(p)
    if (family === 'dotnet' && projects) project.set(p, projects.at(p))
    const key = reach(p, family)
    const names = declared.get(key) || declared.set(key, new Map()).get(key)
    for (const line of texts.get(p).split('\n', 20000)) {
      if (line.length > 400) continue
      const m = line.match(DECLARES[family])
      const name = m && (m[1] || m[2])
      if (name && !(family === 'go' && /^(?:main|init|Test\w*)$/.test(name))) {
        // (a C# name is looked for among the projects a file can see: every place that declares it is kept, to a limit)
        if (family === 'dotnet' && projects) put(names, name, p)
        else names.set(name, names.has(name) && names.get(name) !== p ? null : p)
      }
    }
  }
  const known = new Map()
  const seenFrom = (names, home) => (w) => {
    const list = names.get(w)
    if (!list) return null
    const key = `${home}>${w}`
    if (!known.has(key)) {
      const sees = home === null ? null : projects.sees(home)
      const own = list.filter((q) => project.get(q) === home)
      const fits = new Set(own.length ? own : sees ? list.filter((q) => sees.has(project.get(q))) : [])
      known.set(key, fits.size === 1 ? [...fits][0] : null)
    }
    return known.get(key)
  }
  const out = []
  for (const p of files) {
    const names = declared.get(reach(p, familyOf(p)))
    if (!names || names.size < 2) continue
    const find = project.has(p) ? seenFrom(names, project.get(p)) : (w) => names.get(w)
    const seen = new Set([p])
    const lines = texts.get(p).split('\n', 20000)
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (line.length > 600 || /^\s*(?:\/\/|\/?\*|#|import\b|using\b|package\b|namespace\b)/.test(line)) continue
      for (const w of line.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\/\/.*$/, '').match(/[A-Za-z_]\w{2,}/g) || []) {
        const to = find(w)
        if (!to || seen.has(to)) continue
        seen.add(to)
        out.push({ from: p, path: to, dir: null, line: i + 1 })
      }
    }
  }
  return out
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

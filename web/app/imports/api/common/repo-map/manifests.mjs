// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The manifests of a repository, in every ecosystem the map reads: a folder's own name, what it says it is, what it
// depends on at run time and what it starts, each with the line that says it. Names only. Pure.
import { dirname, joinPath } from '../architecture/extract/paths.mjs'
import { lineOf, firstWords, looseJson as json } from './read-code.mjs'

const str = (v) => (typeof v === 'string' ? v : null)
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : typeof v === 'string' ? [v] : [])
const keysOf = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v) : [])
const quoted = (s) => `"${s}"`
// kept of one manifest: needs in a JSON file (each is looked for in its text to find its line), needs in one read line by
// line, and other projects it refers to; and needs kept of all manifests together
export const MANIFEST_LIMITS = Object.freeze({ deps: 400, lines: 2000, refs: 200, all: 300000 })

/** A TOML or INI file's lines by section: [{ section, key, value, line, raw }] (one line at a time; enough for names). */
function sections(text) {
  const out = []
  let section = ''
  const lines = text.slice(0, 400000).split('\n')
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].slice(0, 600)
    const head = raw.match(/^\s*\[+\s*([^\]]+?)\s*\]+\s*(?:#.*)?$/)
    if (head) {
      section = head[1].replace(/["']/g, '')
      out.push({ section, key: null, value: null, line: i + 1, raw })
      continue
    }
    const pair = raw.match(/^\s*["']?([\w.@/-]+)["']?\s*=\s*(.*)$/)
    out.push({ section, key: pair ? pair[1] : null, value: pair ? pair[2] : null, line: i + 1, raw })
  }
  return out
}
const unquote = (v) => str(String(v || '').match(/^["']([^"']*)["']/)?.[1] ?? null)

/**
 * One manifest. → { kind, dir, file, name, nameLine, about: { text, line }, deps: [{ name, line }], bins: [{ name, path, line }],
 *   server, app, refs: [{ dir, line }] (folders of this repository it builds on), cut (more deps or refs than are kept), module, root, psr4, workspace } or null
 */
export function readManifest(path, text, { most = Infinity } = {}) {
  const dir = dirname(path)
  const base = path.split('/').pop()
  const out = { kind: null, dir, file: path, name: null, about: null, deps: [], bins: [], refs: [] }
  const about = (said, needle) => {
    if (/^%[\w.-]+%$/.test(said)) out.about = { text: said, line: lineOf(text, needle ?? said) || 1 }
    const words = firstWords(said)
    if (!out.about && words.length >= 8 && !/^(?:todo|description|add your description|my |a new )/i.test(words)) out.about = { text: words.replace(/^./, (c) => c.toUpperCase()), line: lineOf(text, needle ?? said.slice(0, 60)) }
  }
  const dep = (name, line) => {
    if (out.deps.length >= Math.min(MANIFEST_LIMITS.lines, most)) out.cut = true
    else if (name && name.length < 200) out.deps.push({ name, line })
  }
  const ref = (at) => { if (out.refs.length < MANIFEST_LIMITS.refs) out.refs.push(at); else out.cut = true }

  if (base === 'package.json') {
    const pkg = json(text)
    if (!pkg || typeof pkg !== 'object') return null
    out.kind = 'npm'
    out.name = str(pkg.name)
    if (str(pkg.description)) about(pkg.description, '"description"')
    const from = Math.max(0, text.indexOf('"dependencies"'))
    for (const name of keysOf(pkg.dependencies).slice(0, MANIFEST_LIMITS.deps)) dep(name, lineOf(text, quoted(name), from) || lineOf(text, quoted(name)))
    if (keysOf(pkg.dependencies).length > MANIFEST_LIMITS.deps) out.cut = true
    const needs = new Set(keysOf(pkg.dependencies))
    const peers = keysOf(pkg.peerDependencies).filter((name) => !needs.has(name)).slice(0, MANIFEST_LIMITS.deps)
    if (peers.length) out.peers = peers
    const bins = typeof pkg.bin === 'string' ? { [String(pkg.name || 'command').split('/').pop()]: pkg.bin } : pkg.bin
    for (const name of keysOf(bins).slice(0, MANIFEST_LIMITS.deps)) out.bins.push({ name, path: joinPath(dir, String(bins[name])), line: lineOf(text, '"bin"') })
    const start = [pkg.scripts?.start, pkg.scripts?.dev, pkg.scripts?.serve].filter((s) => typeof s === 'string').join(' ')
    out.start = start ? { text: start.slice(0, 200), line: lineOf(text, pkg.scripts?.start ? '"start"' : pkg.scripts?.dev ? '"dev"' : '"serve"') } : null
    out.workspaces = [...list(pkg.workspaces), ...list(pkg.workspaces?.packages)]
    out.private = pkg.private === true
    out.published = Boolean(!pkg.private && (pkg.main || pkg.module || pkg.exports || pkg.types))
    const entry = str(pkg.source) || str(pkg.main) || str(pkg.module)
    if (entry) out.entry = joinPath(dir, entry)
    // where a Meteor app starts, in the browser and on the server
    const main = pkg.meteor?.mainModule
    if (main && typeof main === 'object') out.meteor = { client: str(main.client) && joinPath(dir, main.client), server: str(main.server) && joinPath(dir, main.server), line: lineOf(text, '"server"', Math.max(0, text.indexOf('"mainModule"'))) || 1 }
    return out
  }
  if (base === 'go.mod') {
    out.kind = 'go'
    const m = text.match(/^[^\S\n\r\u2028\u2029]*module\s+"?([^\s"]+)/m)
    if (!m) return null
    out.module = m[1]
    out.name = m[1].replace(/\/v\d+$/, '').split('/').pop()
    text.slice(0, 400000).split('\n').forEach((l, i) => {
      const r = l.slice(0, 400).match(/^\s*(?:require\s+)?([\w.-]+\.[\w-]+\/[^\s]+)\s+v[\w.+-]+\s*(\/\/\s*indirect)?/)
      if (r && !r[2]) dep(r[1], i + 1)
    })
    return out
  }
  if (base === 'Cargo.toml') {
    out.kind = 'cargo'
    let workspace = false
    for (const s of sections(text)) {
      if (/^workspace/.test(s.section)) workspace = true
      if (s.section === 'package' && s.key === 'name') out.name = unquote(s.value)
      if (s.section === 'package' && s.key === 'description' && unquote(s.value)) {
        about(unquote(s.value))
        if (out.about) out.about.line = s.line
      }
      if (/(?:^|\.)dependencies$/.test(s.section) && !/dev-|build-/.test(s.section) && s.key) dep(s.key.replace(/\.(?:workspace|version|path)$/, ''), s.line)
      const tabled = s.key === null && s.section.match(/(?:^|\.)dependencies\.([\w-]+)$/)
      if (tabled && !/dev-|build-/.test(s.section)) dep(tabled[1], s.line)
      if (s.section === 'bin' && s.key === 'name') out.bins.push({ name: unquote(s.value), line: s.line })
    }
    out.workspace = workspace
    return out.name || workspace ? out : null
  }
  if (base === 'pyproject.toml' || base === 'setup.cfg') {
    out.kind = 'python'
    let inDeps = false
    for (const s of sections(text)) {
      if (s.key) inDeps = false
      if (/^(?:project|tool\.poetry|metadata)$/.test(s.section)) {
        if (s.key === 'name') out.name = unquote(s.value) || (base === 'setup.cfg' ? s.value.trim() : null)
        if (s.key === 'description') {
          const said = unquote(s.value) || (base === 'setup.cfg' ? s.value.trim() : '')
          if (said) about(said)
          if (out.about) out.about.line = s.line
        }
      }
      if ((s.section === 'project' && s.key === 'dependencies') || (s.section === 'options' && s.key === 'install_requires')) inDeps = true
      if (inDeps) for (const d of s.raw.replace(/^\s*(?:dependencies|install_requires)\s*=/, '').matchAll(/(?:^|["'\s[])([A-Za-z][\w.-]+)\s*(?:\[[^\]]*\])?\s*(?:[<>=~!;,"']|$)/g)) dep(d[1].toLowerCase(), s.line)
      if (inDeps && /^\s*\]/.test(s.raw)) inDeps = false
      if (s.section === 'tool.poetry.dependencies' && s.key && s.key !== 'python') dep(s.key.toLowerCase(), s.line)
      if (/^(?:project\.scripts|tool\.poetry\.scripts)$/.test(s.section) && s.key) out.bins.push({ name: s.key, line: s.line })
      if (/packages\.find$/.test(s.section) && s.key === 'where') out.root = joinPath(dir, s.value.match(/["']([^"']+)["']/)?.[1] || '')
    }
    return out
  }
  if (/^requirements[\w.-]*\.txt$/.test(base) || base === 'Pipfile') {
    if (/dev|test|lint|docs/i.test(base)) return null
    out.kind = 'python-deps'
    text.slice(0, 200000).split('\n').forEach((l, i) => {
      const m = l.slice(0, 300).match(/^\s*["']?([A-Za-z][\w.-]*)["']?\s*(?:\[[^\]]*\])?\s*(?:[=<>~!;#@]|$)/)
      if (m) dep(m[1].toLowerCase(), i + 1)
    })
    return out
  }
  if (base === 'setup.py') {
    out.kind = 'python'
    out.name = text.match(/\bname\s*=\s*["']([\w.-]+)["']/)?.[1] || null
    // (what setup() is told, not a command's own words above it)
    const said = text.slice(Math.max(0, text.search(/^[ \t]*(?:setuptools\.)?setup[ \t]*\(/m))).match(/\bdescription\s*=\s*["']([^"'\n]{8,300})["']/)?.[1]
    if (said) about(said)
    return out
  }
  if (base === 'Gemfile' || base.endsWith('.gemspec')) {
    out.kind = base === 'Gemfile' ? 'bundler' : 'gem'
    let group = false
    text.slice(0, 200000).split('\n').forEach((l, i) => {
      const line = l.slice(0, 400)
      if (/^\s*group\b.*\b(?:test|development)\b.*\bdo\b/.test(line)) group = true
      else if (group && /^end\b/.test(line)) group = false
      const m = line.match(/^\s*(?:gem|\w+\.add_(?:runtime_)?dependency)\s*\(?\s*['"]([\w-]+)['"]/)
      if (m && !group && !/group:.*(?:test|development)/.test(line)) dep(m[1], i + 1)
      const n = line.match(/\.name\s*=\s*['"]([\w-]+)['"]/)
      if (n) out.name = n[1]
      const s = line.match(/\.(?:summary|description)\s*=\s*['"]([^'"]{8,300})['"]/)
      if (s && !out.about) {
        about(s[1])
        if (out.about) out.about.line = i + 1
      }
    })
    return out
  }
  if (base === 'composer.json') {
    const pkg = json(text)
    if (!pkg || typeof pkg !== 'object') return null
    out.kind = 'composer'
    out.name = str(pkg.name)
    if (str(pkg.description)) about(pkg.description, '"description"')
    if (keysOf(pkg.require).length > MANIFEST_LIMITS.deps) out.cut = true
    for (const name of keysOf(pkg.require).slice(0, MANIFEST_LIMITS.deps)) if (name.includes('/')) dep(name, lineOf(text, quoted(name)))
    out.psr4 = Object.entries(pkg.autoload?.['psr-4'] || {}).flatMap(([ns, at]) => list(at).map((a) => ({ ns: ns.replace(/\\$/, ''), dir: joinPath(dir, a).replace(/\/$/, '') })))
    return out
  }
  if (base === 'pom.xml') {
    out.kind = 'maven'
    const own = text.slice(0, 400000).replace(/<parent>[\s\S]*?<\/parent>/, (x) => x.replace(/[^\n]/g, ' ')).replace(/<(?:dependencies|dependencyManagement|build|profiles|plugins)>[\s\S]*/, '')
    out.name = own.match(/<artifactId>\s*([^<\s]+)\s*</)?.[1] || null
    const said = own.match(/<description>\s*([^<]{8,400}?)\s*</)?.[1]
    if (said) about(said)
    let inManaged = false
    let artifact = null
    text.slice(0, 400000).split('\n').forEach((l, i) => {
      const line = l.slice(0, 400)
      if (line.includes('<dependencyManagement>') || line.includes('<plugins>') || line.includes('<exclusions>')) inManaged = true
      if (line.includes('</dependencyManagement>') || line.includes('</plugins>') || line.includes('</exclusions>')) inManaged = false
      if (line.includes('<dependency>')) artifact = null
      const m = line.match(/<artifactId>\s*([^<\s]+)\s*</)
      if (m && !inManaged) artifact = { name: m[1], line: i + 1 }
      if (/<scope>\s*test/.test(line)) artifact = null
      if (line.includes('</dependency>') && artifact && !inManaged) dep(artifact.name, artifact.line)
    })
    return out
  }
  if (/^build\.gradle(?:\.kts)?$/.test(base)) {
    out.kind = 'gradle'
    text.slice(0, 400000).split('\n').forEach((l, i) => {
      const m = l.slice(0, 400).match(/^\s*(?:implementation|api|compile|runtimeOnly|compileOnlyApi)\s*\(?\s*["']([\w.-]+:[\w.-]+)/)
      if (m) dep(m[1], i + 1)
      const p = l.slice(0, 400).match(/^\s*(?:implementation|api|compile)\s*\(?\s*project\(\s*(?:path:\s*)?["']:?([\w:.-]+)["']/)
      if (p) ref({ dir: p[1].replace(/:/g, '/'), line: i + 1, fromRoot: true })
    })
    return out
  }
  if (base.endsWith('.csproj')) {
    out.kind = 'dotnet'
    out.name = base.replace(/\.csproj$/, '')
    const said = text.match(/<Description>\s*([^<]{8,400}?)\s*</)?.[1]
    if (said) about(said)
    out.web = /Sdk="Microsoft\.NET\.Sdk\.(?:Web|BlazorWebAssembly)"/.test(text)
    text.slice(0, 200000).split('\n').forEach((l, i) => {
      const m = l.slice(0, 400).match(/<PackageReference\s+Include="([^"]+)"/)
      if (m) dep(m[1], i + 1)
      const p = l.slice(0, 400).match(/<ProjectReference\s+Include="([^"]+)"/)
      if (p) ref({ dir: dirname(joinPath(dir, p[1].replace(/\\/g, '/'))), line: i + 1 })
    })
    return out
  }
  if (base === 'mix.exs') {
    out.kind = 'mix'
    out.name = text.match(/\bapp:\s*:(\w+)/)?.[1] || null
    const told = text.match(/\bdescription:\s*"([^"\n]{8,300})"/)?.[1]
    if (told) about(told)
    text.slice(0, 200000).split('\n').forEach((l, i) => {
      const m = l.slice(0, 400).match(/^\s*\{:(\w+),/)
      if (m && !/only:\s*(?:\[[^\]]*)?:(?:dev|test)/.test(l)) dep(m[1], i + 1)
    })
    return out
  }
  if (base === 'pubspec.yaml') {
    out.kind = 'dart'
    let inDeps = false
    text.slice(0, 200000).split('\n').forEach((l, i) => {
      const line = l.slice(0, 300)
      const top = line.match(/^(\w+):\s*(.*)$/)
      if (top) {
        inDeps = top[1] === 'dependencies'
        if (top[1] === 'name') out.name = top[2].trim()
        if (top[1] === 'description' && top[2].length > 8) about(top[2].replace(/^["']|["']$/g, ''))
      } else if (inDeps && /^ {2}[\w]+:/.test(line)) dep(line.trim().split(':')[0], i + 1)
    })
    return out
  }
  if (base === 'Package.swift') {
    out.kind = 'swift'
    out.name = text.match(/Package\(\s*name:\s*"([^"]+)"/)?.[1] || null
    return out
  }
  return null
}

/** The folders a manifest makes a part of its own (a workspace's own root is not one: its members are). */
export const ownsFolder = (m) => ['npm', 'go', 'cargo', 'python', 'gem', 'composer', 'maven', 'gradle', 'dotnet', 'mix', 'dart', 'swift'].includes(m.kind)

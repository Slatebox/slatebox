// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
// Moved out of enterprise/ and relicensed to MIT by Slatebox LLC on 2026-11-30, so the
// architecture GitHub Action (Slatebox/architecture-action) can use it.
//
// A repository as an architecture model, with no model call: which paths to read (wantedPath),
// what each file says (extractFacts: imports, services, endpoints; paths and names only, never
// the code), and the model built from every file's facts (buildModel): modules and their import
// edges, services and their connections, the API surface, owners, cycles and hotspots. Facts
// are kept between runs (the ledger), so a push re-reads only the files it changed.
//
// Keys (the outside keys a recipe's note ids come from):
//   svc:<repo>:<compose|k8s|tf|helm|serverless>:<name>   mod:<repo>:<path>   api:<repo>:<METHOD> <path>
//   ext:<repo>:<package>
import { MAX_PATH, matchAny } from './glob.mjs'
import { roleOf } from './roles.mjs'
import { contextPath, readContext } from './context.mjs'
import { moduleOwner } from './extract/codeowners.mjs'
import { findCycles, hotspots } from './extract/cycles.mjs'
import { dirname, joinPath, normalize } from './extract/paths.mjs'
import * as js from './extract/js.mjs'
import * as python from './extract/python.mjs'
import * as go from './extract/go.mjs'
import * as java from './extract/java.mjs'
import * as rust from './extract/rust.mjs'
import * as ruby from './extract/ruby.mjs'
import * as compose from './extract/compose.mjs'
import * as k8s from './extract/k8s.mjs'
import * as helm from './extract/helm.mjs'
import * as terraform from './extract/terraform.mjs'
import * as serverless from './extract/serverless.mjs'
import * as openapi from './extract/openapi.mjs'
import * as graphql from './extract/graphql.mjs'
import * as proto from './extract/proto.mjs'
import * as routes from './extract/routes.mjs'
import * as dockerfile from './extract/dockerfile.mjs'
import * as entrypoints from './extract/entrypoints.mjs'
import * as meteor from './extract/meteor.mjs'
import * as envkeys from './extract/envkeys.mjs'
import * as readme from './extract/readme.mjs'
import * as pages from './extract/pages.mjs'
import * as manifests from './extract/manifests.mjs'
import { collectEvidence } from './evidence.mjs'

export const LANGUAGES = { js, python, go, java, rust, ruby }
const FILE_EXTRACTORS = [js, python, go, java, rust, ruby, compose, k8s, helm, terraform, serverless, openapi, graphql, proto, routes, dockerfile, entrypoints, meteor, envkeys, readme, pages, manifests]
// READMEs are read only when the config says so (readDocs: what a folder says it is for, never code)
// (a README's title is a docs page's too: read only with readDocs, as its first words are)
const extractorsFor = (path, config = {}) => FILE_EXTRACTORS.filter((x) => x.match(path) && ((x !== readme && !(x === pages && readme.match(path))) || config.readDocs))

export const DEFAULT_EXCLUDES = Object.freeze([
  '**/node_modules/**', '**/vendor/**', '**/dist/**', '**/build/**', '**/out/**', '**/.next/**', '**/coverage/**', '**/target/**',
  '**/test/**', '**/tests/**', '**/__tests__/**', '**/spec/**', '**/__mocks__/**', '**/fixtures/**', '**/testdata/**',
  '**/*.test.*', '**/*.spec.*', '**/*_test.go', '**/*_test.py', '**/test_*.py',
  '**/generated/**', '**/gen/**', '**/*.generated.*', '**/*.pb.go', '**/*.min.js', '**/*.d.ts',
])

export const MODEL_LIMITS = Object.freeze({ modules: 60, externals: 10, fileBytes: 1024 * 1024, splitFiles: 150 })

/** Whether a scan reads this path: a context file or a file some extractor reads, and the config does not exclude it. */
export function wantedPath(path, config = {}) {
  if (contextPath(path)) return !/(?:^|\/)node_modules\//.test(path) && !matchAny(config.exclude, path)
  if (path.length > MAX_PATH) return false
  if (matchAny([...DEFAULT_EXCLUDES, ...(config.exclude || [])], path)) return false
  if (config.include?.length && !matchAny(config.include, path)) return false
  return extractorsFor(path, config).length > 0
}

/** Whether some extractor reads this path (a context file may have facts too: a package.json's entry points). */
export const extractsFromPath = (path, config = {}) => extractorsFor(path, config).length > 0

/** What one file says. → facts (JSON, paths and names only). */
export function extractFacts(path, text, config = {}) {
  const facts = {}
  for (const x of extractorsFor(path, { readDocs: true, ...config })) {
    let got
    try {
      got = x.extract(path, text) || {}
    } catch {
      got = {}
    }
    for (const [key, value] of Object.entries(got)) {
      if (Array.isArray(value)) facts[key] = [...(facts[key] || []), ...value]
      else if (value && typeof value === 'object') facts[key] = { ...(facts[key] || {}), ...value }
      else if (facts[key] === undefined) facts[key] = value
    }
  }
  return facts
}

/**
 * A scan that takes a repository's files one at a time, keeping what they say and not their text: take(path, text) for
 * each, then finish(at) → { facts, context }. at: context.mjs readContext's.
 * facts: { [path]: facts } for every non-context wanted path; context: readContext of the context files.
 */
export function openScan(config = {}) {
  const contextFiles = new Map()
  const facts = {}
  return {
    take(path, text) {
      if (!wantedPath(path, config)) return
      if (contextPath(path)) contextFiles.set(path, text)
      if (!contextPath(path) || extractorsFor(path, config).length) {
        const f = extractFacts(path, text, config)
        if (Object.keys(f).length || Object.values(LANGUAGES).some((l) => l.match(path))) facts[path] = f
        else delete facts[path] // (a path listed twice: its last text counts)
      }
    },
    finish: (at) => ({ facts, context: readContext(contextFiles, at) }),
  }
}

/** Every wanted file of a repository read once (a tarball's files). → { facts, context } (openScan) */
export function scanFiles(files, config = {}) {
  const scan = openScan(config)
  for (const [path, text] of files) scan.take(path, text)
  return scan.finish()
}

const isPackageDir = (context, dir) => [...(context.packages || []), ...(context.crates || [])].some((p) => p.dir === dir)

/** The folders that are packages or crates: folder → the first one there. */
const packageDirs = (context) => {
  const dirs = new Map()
  for (const p of [...(context.packages || []), ...(context.crates || [])]) if (p.dir && !dirs.has(p.dir)) dirs.set(p.dir, p)
  return dirs
}

function moduleOf(path, packages, depth) {
  // the deepest package folder the path is in
  let pkg = null
  for (let at = path; at && !pkg; at = at.slice(0, Math.max(0, at.lastIndexOf('/')))) pkg = packages.get(at)
  if (pkg) return { path: pkg.dir, name: pkg.name }
  const dir = dirname(path)
  // A JVM source root (src/main/java/com/acme/billing): modules are packages, one level below the
  // organization's own prefix (com.acme), whatever the folders above the root.
  const jvm = dir.match(/^((?:.*\/)?src\/(?:main|test)\/(?:java|kotlin|scala))\/(.+)$/)
  if (jvm) {
    const kept = jvm[2].split('/').slice(0, depth + 1)
    return { path: `${jvm[1]}/${kept.join('/')}`, name: kept.join('.') }
  }
  const dirs = dir.split('/').filter(Boolean)
  if (!dirs.length) return { path: '', name: '(root)' }
  const kept = dirs.slice(0, depth)
  return { path: kept.join('/'), name: kept.slice(-1)[0] }
}

// the folders a build writes (never read: DEFAULT_EXCLUDES), at any depth
const BUILD_OUTPUT = /(?:^|\/)(?:dist|build|out)\//
const sortBy = (key) => (a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0)

/**
 * The architecture model. input: { repo, sha, facts, context, config: { groupingDepth, showExternal, colorByOwner } }
 */
export function buildModel({ repo, sha = null, facts, context, config = {} }) {
  const warnings = []
  const paths = Object.keys(facts).sort()
  const fileSet = new Set(paths)
  const dirSet = new Set(paths.map(dirname))
  const exists = (p) => fileSet.has(p)
  const javaPackages = new Map()
  for (const p of paths) if (facts[p].package) (javaPackages.get(facts[p].package) || javaPackages.set(facts[p].package, []).get(facts[p].package)).push(p)

  // Files into modules; past the cap, one folder level less.
  const codeFiles = paths.filter((p) => facts[p].lang)
  let depth = Math.max(1, Math.min(4, Number(config.groupingDepth) || 2))
  const packages = packageDirs(context)
  let assign
  for (;;) {
    assign = new Map(codeFiles.map((p) => [p, moduleOf(p, packages, depth)]))
    const count = new Set([...assign.values()].map((m) => m.path)).size
    if (count <= MODEL_LIMITS.modules || depth === 1) break
    depth -= 1
  }
  // One folder that holds most of the code (an app beside a few small packages) says nothing as a
  // single note: its files go one level deeper, while the graph stays within the cap.
  for (let pass = 0; pass < 2; pass++) {
    const sizes = new Map()
    for (const m of assign.values()) sizes.set(m.path, (sizes.get(m.path) || 0) + 1)
    const big = [...sizes].filter(([path, n]) => n >= MODEL_LIMITS.splitFiles && n > codeFiles.length * 0.4 && !isPackageDir(context, path))
    if (!big.length) break
    const next = new Map(assign)
    for (const [file, m] of assign) {
      if (!big.some(([path]) => path === m.path)) continue
      const level = (m.path ? m.path.split('/').length : 0) + 1
      if (level > 4) continue
      next.set(file, moduleOf(file, packages, level))
    }
    if (new Set([...next.values()].map((m) => m.path)).size > MODEL_LIMITS.modules) break
    assign = next
  }
  const modules = new Map()
  for (const [file, m] of assign) {
    const key = `mod:${repo}:${m.path || '(root)'}`
    if (!modules.has(key)) modules.set(key, { key, path: m.path, name: m.name, files: [] })
    modules.get(key).files.push(file)
  }
  // Two modules named alike (src/workshops and workshops) are told apart by their folders.
  const named = new Map()
  for (const m of modules.values()) named.set(m.name, (named.get(m.name) || 0) + 1)
  for (const m of modules.values()) if (named.get(m.name) > 1 && m.path) m.name = m.path
  if (modules.size > MODEL_LIMITS.modules) {
    const ranked = [...modules.values()].sort((a, b) => b.files.length - a.files.length || (a.key < b.key ? -1 : 1))
    const other = { key: `mod:${repo}:(other)`, path: '(other)', name: 'Other modules', files: [] }
    for (const m of ranked.slice(MODEL_LIMITS.modules - 1)) {
      other.files.push(...m.files)
      modules.delete(m.key)
      for (const f of m.files) assign.set(f, { path: '(other)', name: other.name })
    }
    modules.set(other.key, other)
    warnings.push(`${ranked.length - MODEL_LIMITS.modules + 1} small modules are shown together as Other modules.`)
  }
  const moduleKeyOfPath = (p) => {
    const m = assign.get(p)
    return m ? `mod:${repo}:${m.path || '(root)'}` : null
  }
  const moduleKeyOfDir = (dir) => {
    let best = null
    for (const m of modules.values()) if (m.path && (dir === m.path || dir.startsWith(`${m.path}/`)) && (!best || m.path.length > best.path.length)) best = m
    if (best) return best.key
    const f = codeFiles.find((p) => p.startsWith(`${dir}/`))
    return f ? moduleKeyOfPath(f) : null
  }

  // Import edges, file to file and module to module.
  const weights = new Map()
  const fileEdges = []
  const externals = new Map()
  // A file whose every import is the built output (boards/index.js re-exporting ../dist/boards.cjs): a
  // published package's subpath shim, not code of its own (rules.mjs counts it with the build files).
  const buildShims = []
  for (const file of codeFiles) {
    const lang = LANGUAGES[facts[file].lang]
    const from = moduleKeyOfPath(file)
    const imports = facts[file].imports || []
    if (imports.length && imports.every((spec) => /^\.\.?\//.test(spec) && BUILD_OUTPUT.test(joinPath(dirname(file), spec)))) buildShims.push(file)
    for (const spec of imports) {
      let target = null
      try {
        target = lang.resolve(spec, file, { exists, context, dirs: dirSet, packages: javaPackages })
      } catch {
        target = null
      }
      if (!target) continue
      if (target.pkg) {
        externals.set(target.pkg, (externals.get(target.pkg) || 0) + 1)
        continue
      }
      const to = target.path ? moduleKeyOfPath(target.path) : target.dir !== undefined ? moduleKeyOfDir(target.dir) : null
      if (target.path) fileEdges.push({ from: file, to: target.path })
      if (!to || to === from) continue
      const id = `${from}->${to}`
      weights.set(id, (weights.get(id) || 0) + 1)
    }
  }
  const moduleEdges = [...weights].map(([id, weight]) => {
    const [from, to] = id.split('->')
    return { from, to, weight }
  })
  const moduleKeys = [...modules.keys()].sort()
  const cycles = findCycles(moduleKeys, moduleEdges)
  const inCycle = new Set(cycles.flatMap((c) => c))
  const cycleOf = new Map()
  cycles.forEach((c, k) => c.forEach((m) => cycleOf.set(m, k)))
  for (const e of moduleEdges) e.cycle = inCycle.has(e.from) && cycleOf.get(e.from) === cycleOf.get(e.to)
  const owners = context.codeowners || []
  const moduleList = [...modules.values()].map((m) => ({
    key: m.key,
    path: m.path,
    name: m.name,
    files: m.files.sort(),
    owner: owners.length ? moduleOwner(owners, m.files) : null,
  })).sort(sortBy('key'))

  // Services from every infrastructure source.
  const raw = []
  for (const p of paths) for (const s of facts[p].services || []) raw.push({ ...s, file: p })
  raw.push(...k8s.joinK8s(paths.flatMap((p) => facts[p].k8s || [])).map((s) => ({ ...s, file: null })))
  raw.push(...terraform.joinTerraform(paths.flatMap((p) => facts[p].terraform || [])).map((s) => ({ ...s, file: null })))
  const services = new Map()
  for (const s of raw) {
    const key = `svc:${repo}:${s.source}:${s.name}`
    if (services.has(key)) continue
    // a compose build context is a path from the compose file's own folder
    const built = s.build ? (s.source === 'compose' && s.file ? joinPath(dirname(s.file), s.build) : normalize(s.build)) : null
    const mod = built !== null ? moduleKeyOfDir(built) : null
    const service = { key, name: s.name, label: s.label || s.name, kind: s.kind, source: s.source, image: s.image ?? null, provider: s.provider ?? null, module: mod, file: s.file, refs: s.refs, ...(s.workload && { workload: s.workload }), ...(s.oneOff && { oneOff: true }) }
    // what it is (roles.mjs), from what the scan knows and the frameworks of the package it is built from
    service.role = roleOf(service, { markers: built !== null ? (context.markers || {})[built] || [] : [] })
    services.set(key, service)
  }
  const serviceEdges = []
  for (const s of services.values())
    for (const r of s.refs || []) {
      const to = `svc:${repo}:${s.source}:${r.to}`
      if (services.has(to)) serviceEdges.push({ from: s.key, to, protocol: r.protocol ?? null })
    }
  for (const p of paths) for (const w of facts[p].warnings || []) warnings.push(w)

  // The API surface.
  const endpoints = new Map()
  for (const p of paths)
    for (const e of facts[p].endpoints || []) {
      const key = `api:${repo}:${e.method} ${e.path}`
      if (endpoints.has(key) && endpoints.get(key).source === 'openapi') continue
      endpoints.set(key, { key, method: e.method, path: e.path, group: e.group || 'root', file: e.file, line: e.line ?? null, source: e.source, module: moduleKeyOfPath(e.file) })
    }

  const topExternals = config.showExternal
    ? [...externals].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, MODEL_LIMITS.externals).map(([name, fanIn]) => ({ key: `ext:${repo}:${name}`, name, fanIn }))
    : []
  return {
    repo,
    sha,
    groupingDepth: depth,
    // every in-repo import, file to file (the spec's components are built from these), and what the
    // files say beyond imports (evidence.mjs): deploy units, entry points, Meteor names, env key
    // names, outside vendors
    ...(buildShims.length && { buildShims: buildShims.sort() }),
    fileEdges: [...new Map(fileEdges.map((e) => [`${e.from}\n${e.to}`, e])).values()].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : a.to > b.to ? 1 : 0)),
    evidence: collectEvidence(facts, context),
    modules: moduleList,
    moduleEdges: moduleEdges.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : 1)),
    externals: topExternals,
    services: [...services.values()].map(({ refs, ...s }) => s).sort(sortBy('key')),
    serviceEdges: serviceEdges.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : 1)),
    endpoints: [...endpoints.values()].sort(sortBy('key')),
    cycles,
    hotspots: hotspots(moduleKeys, moduleEdges),
    warnings: [...new Set(warnings)],
    files: paths.length,
  }
}

const edgeId = (e) => `${e.from}->${e.to}`

/**
 * What changed between two models of the same repository: added and removed modules, edges,
 * services, connections and endpoints; renamed modules (the same files, at least 70% of them, under
 * a new key); cycles that are new.
 */
export function diffModels(before, after) {
  const by = (list, id) => new Map((list || []).map((x) => [id(x), x]))
  const key = (x) => x.key
  const delta = { added: {}, removed: {}, renamed: [], newCycles: [] }
  const pairs = { modules: key, services: key, endpoints: key, moduleEdges: edgeId, serviceEdges: edgeId }
  for (const [field, id] of Object.entries(pairs)) {
    const a = by(before?.[field], id)
    const b = by(after?.[field], id)
    delta.added[field] = [...b.keys()].filter((k) => !a.has(k)).sort().map((k) => b.get(k))
    delta.removed[field] = [...a.keys()].filter((k) => !b.has(k)).sort().map((k) => a.get(k))
  }
  // Renames: a removed module and an added one with the same files (relative to each module's folder).
  const rel = (m) => new Set(m.files.map((f) => (m.path ? f.slice(m.path.length + 1) : f)))
  for (const gone of delta.removed.modules) {
    const was = rel(gone)
    let best = null
    for (const born of delta.added.modules) {
      const now = rel(born)
      const shared = [...was].filter((f) => now.has(f)).length
      const overlap = shared / Math.max(was.size, now.size, 1)
      if (overlap >= 0.7 && (!best || overlap > best.overlap)) best = { from: gone.key, to: born.key, overlap: Math.round(overlap * 100) / 100 }
    }
    if (best && !delta.renamed.some((r) => r.to === best.to)) delta.renamed.push(best)
  }
  const seen = new Set((before?.cycles || []).map((c) => c.join('|')))
  delta.newCycles = (after?.cycles || []).filter((c) => !seen.has(c.join('|')))
  delta.empty = Object.values(delta.added).every((l) => !l.length) && Object.values(delta.removed).every((l) => !l.length)
  return delta
}

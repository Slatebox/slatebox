// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Which files of a repository a map is made from, decided from the list of paths alone: the program's own code, the
// manifests that say how it is put together and what it needs, and the files that say how it runs. Tests, vendored code,
// generated code, examples and docs are counted and named on the map ("Not drawn"), never drawn. Pure.
import { dirname } from '../architecture/extract/paths.mjs'

export const MAP_READ = Object.freeze({ files: 6000, perFolder: 400 })

const EXT = {
  js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript', mts: 'TypeScript', cts: 'TypeScript',
  vue: 'Vue', svelte: 'Svelte', astro: 'Astro', py: 'Python', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin', kts: 'Kotlin', scala: 'Scala', groovy: 'Groovy',
  rb: 'Ruby', php: 'PHP', cs: 'C#', fs: 'F#', c: 'C', h: 'C', cc: 'C++', cpp: 'C++', cxx: 'C++', hpp: 'C++', hh: 'C++', m: 'Objective-C', mm: 'Objective-C',
  swift: 'Swift', dart: 'Dart', ex: 'Elixir', exs: 'Elixir', zig: 'Zig', lua: 'Lua', hs: 'Haskell', clj: 'Clojure', cljs: 'Clojure', erl: 'Erlang', jl: 'Julia', ml: 'OCaml', r: 'R', sol: 'Solidity',
}
const extOf = (path) => (path.match(/\.([A-Za-z0-9]+)$/)?.[1] || '').toLowerCase()
/** A file's language by its name, or null when it is no code. */
// (a file may be called x.constructor: only the table's own words are languages)
export const languageOf = (path) => (/\.d\.[cm]?ts$|(?:^|\/)(?:package|module)-info\.java$/.test(path) || !Object.hasOwn(EXT, extOf(path)) ? null : EXT[extOf(path)])

const seg = (words) => new RegExp(`(?:^|/)(?:${words})(?:/|$)`, 'i')
// What is left out, by the kind it is counted as, the first that fits. The kinds are the words the map says.
const LEFT_OUT = [
  ['vendored', seg('node_modules|vendor|vendors|vendored|third[_-]?party|thirdparty|bower_components|Pods|\\.yarn|external[_-]libs|deps|flow-typed')],
  ['generated', new RegExp(`${seg('dist|out|\\.next|coverage|generated|__generated__|compiled|precompiled|gen|_gen|zz_generated').source}|^(?:(?!src/)[^/]+/)*(?:build|target)/|\\.(?:min|bundle|generated|gen|pb|g)\\.[a-z]+$|_pb2?(?:_grpc)?\\.(?:py|js|ts)$|\\.pb\\.(?:go|cc|h)$|zz_generated|_generated\\.`, 'i')],
  ['migrations', /(?:^|\/)db\/(?:post_)?migrate\/|(?:^|\/)(?:migrations?|alembic\/versions)\/(?:[^/]+\/)*[^/]*\d{3,}[^/]*\.[a-z]+$/i],
  ['tests', new RegExp(`${seg('tests?|(?:resources|fuzz)/corpus|tests?[_-][\\w-]+|__tests__|testing|specs?|e2e|__mocks__|mocks?|fixtures?|testdata|test[_-]?(?:utils?|helpers?|support|data|fixtures|resources)|cypress|playwright|integration[_-]?tests?|[\\w.-]*[.-]tests?|[\\w.-]*[_-]spec|(?:unit|functional|api|ui|bench)[_-]?tests?|benchmarks?|bench(?:es)?|evals?|e2e[_-][\\w-]+|fuzz').source}|[._-](?:test|tests|spec|e2e|stories|bench|fixture|cy)\\.[a-z]+$|(?:^|/)test_[^/]*\\.py$|(?:^|/)(?:conftest\\.py|setup-?tests?\\.[a-z]+)$|[a-z0-9]Tests?\\.(?:java|kt|cs|swift|php|scala|groovy)$`, 'i')],
  ['examples', seg('examples?|samples?|demos?|playgrounds?|tutorials?|templates?/[^/]+-template|starters?|docs_src|boilerplates?')],
  ['docs', seg('docs?|documentation|website|www-docs|site-docs|dev-docs|docusaurus|changelogs?|\\.changeset|locales?|i18n|translations?')],
  ['tooling', new RegExp(`${seg('scripts?|tools?|hack|\\.github|\\.circleci|\\.husky|\\.vscode|\\.devcontainer|\\.storybook|ci|build-tools|buildSrc|devenv|\\.[a-z][\\w-]*').source}|(?:^|/)(?:\\.[\\w.-]+|[\\w.-]+\\.config|[\\w-]*\\.conf|gulpfile|gruntfile|jakefile|rakefile|setup|noxfile|tasks|fabfile|jest[\\w.-]*|babel[\\w.-]*|vitest[\\w.-]*|knip|rector|mockServiceWorker)\\.(?:[cm]?[jt]s|py|rb|php|exs)$|(?:^|/)build\\.(?:rs|zig)$|\\.gradle(?:\\.kts)?$`, 'i')],
]
// "tools" beside a program's own code is part of it (an agent's tools, a server's): build tools are kept at the top, or
// in a folder that holds no code of its own. At the top it is the program's when it is a good share of the code.
const TOOLS = /(?:^|(?<=\/))tools?\//gi
/** The "tools" folders that are the program's own. all: every path of code. */
export function ownTools(all) {
  if (!all.some((p) => /(?:^|\/)tools?\//i.test(p))) return new Set()
  // (folder by folder: a hundred thousand files may lie in one)
  const direct = new Map()
  for (const p of all) direct.set(dirname(p), (direct.get(dirname(p)) || 0) + 1)
  const seen = new Map()
  for (const [at, n] of direct) for (const m of `${at}/`.matchAll(TOOLS)) {
    const dir = at.slice(0, m.index + m[0].length - 1)
    seen.set(dir, (seen.get(dir) || 0) + n)
  }
  const others = all.filter((p) => !leftOut(p)).length
  return new Set([...seen].filter(([dir, n]) => (dir.includes('/') ? /(?:^|\/)src\//.test(dir) || direct.has(dirname(dir)) : n >= Math.max(10, others * 0.25))).map(([dir]) => dir))
}
/** A path without the "tools" that is its program's own, to be judged by the rest of it. */
// (each path asks for its own folders in the set: a repository may hold a hundred thousand folders called tools)
const passing = (own) => {
  const known = new Map()
  return (path) => {
    const dir = path.slice(0, path.lastIndexOf('/') + 1)
    if (!known.has(dir)) known.set(dir, past(dir, own))
    return known.get(dir) + path.slice(dir.length)
  }
}
const past = (path, own) => {
  let out = ''
  let from = 0
  for (const m of path.matchAll(TOOLS)) {
    const end = m.index + m[0].length
    if (!own.has(path.slice(0, end - 1))) continue
    out += path.slice(from, m.index + (m[0][0] === '/' ? 1 : 0))
    from = end
  }
  return out + path.slice(from)
}
// (a path is judged once for every kind, and asked about many times)
const NONE = Object.freeze([])
const kindsOf = (path) => {
  const kinds = LEFT_OUT.filter(([, re]) => re.test(path)).map(([kind]) => kind)
  return kinds.length ? kinds : NONE
}
/** Why a path is not drawn (vendored, generated, tests, examples, docs, tooling), or null for the program's own. */
export function leftOut(path, { keep = new Set() } = {}) {
  for (const [kind, re] of LEFT_OUT) if (!keep.has(kind) && re.test(path)) return kind
  return null
}

const MANIFEST = /(?:^|\/)(?:package\.json|pnpm-workspace\.ya?ml|tsconfig(?:\.base)?\.json|jsconfig\.json|go\.mod|Cargo\.toml|pyproject\.toml|setup\.cfg|setup\.py|requirements[\w.-]*\.txt|Pipfile|Gemfile|[\w.-]+\.gemspec|composer\.json|pom\.xml|build\.gradle(?:\.kts)?|settings\.gradle(?:\.kts)?|[\w.-]+\.csproj|mix\.exs|pubspec\.yaml|Package\.swift|deno\.json)$/
const RUNS = /(?:^|\/)(?:(?:docker-)?compose[\w.-]*\.ya?ml|Dockerfile[\w.-]*|Procfile|serverless\.ya?ml|database\.yml)$/i
const K8S = /(?:^|\/)(?:k8s|kubernetes|kube|manifests?|kubernetes-manifests|deploy|deployments?|infra|charts?|helm)\/(?:[^/]+\/){0,4}[^/]+\.ya?ml$/i
/** A framework's settings that name its data store (Rails, Prisma, Spring). */
export const isSetting = (path) => /(?:^|\/)(?:config\/database\.yml|schema\.prisma|application[\w-]*\.(?:ya?ml|properties))$/.test(path)
export const isManifest = (path) => MANIFEST.test(path)
export const isRuns = (path) => RUNS.test(path) || K8S.test(path)
// what a folder says it is for, in its own words
const README = /(?:^|\/)README(?:\.(?:md|mdx|rst|txt))?$/i

// where a repository says what its folders are: its guides for people and agents, a kernel's menus and its list of
// maintainers, a Java package's own comment, the words an editor extension keeps beside its manifest (words.mjs)
const GUIDE = /^(?:(?:\.github|docs?|\.claude|dev|contributing)\/)?(?:readme|contributing|architecture|agents|claude|develop(?:ment|ers|ing)?|hacking|structure|overview|codebase|project[_-]?structure|copilot-instructions)\.(?:md|mdx|rst|txt)$/i
const SAYS = /(?:^|\/)(?:Kconfig|package-info\.java|package\.nls\.json)$|^MAINTAINERS$/
export const isGuide = (path) => GUIDE.test(path)
export const isSaying = (path) => SAYS.test(path)
/** A page of reStructuredText that may describe a module by name (Sphinx's `.. module::` and `:synopsis:`). */
export const isReference = (path) => /^docs?\/.+\.(?:rst|txt)$/i.test(path)

const depth = (path) => {
  let n = 1
  for (let i = path.indexOf('/'); i >= 0; i = path.indexOf('/', i + 1)) n += 1
  return n
}

/**
 * What to read of a repository, most telling first. paths: every file's path.
 * → { code: [path] (drawn), read: [path] (at most `files`), left: { kind: count }, keep: Set (kinds drawn after all), codeTotal }
 *
 * A repository made mostly of examples, docs or tools (a collection of samples) is drawn from them: leaving a kind
 * out is right only while the program's own code is there to draw.
 */
export function choose(paths, { files = MAP_READ.files, perFolder = MAP_READ.perFolder } = {}) {
  const all = paths.filter((p) => languageOf(p))
  const keep = new Set()
  const own = ownTools(all)
  // "integration" at the top is a folder of tests when tests are in it (a framework's end-to-end apps)
  const within = all.filter((p) => /^integration\//i.test(p))
  const trials = within.length > 0 && within.filter((p) => leftOut(p) === 'tests').length >= within.length * 0.05
  const beyond = own.size ? passing(own) : (p) => p
  const kinds = new Map(all.map((p) => [p, kindsOf(beyond(p))]))
  const why = (p) => (trials && /^integration\//i.test(p) && !keep.has('tests') ? 'tests' : kinds.get(p).find((k) => !keep.has(k)) || null)
  let code = all.filter((p) => !why(p))
  // tooling first (a command-line tool kept in tools/), then examples, then docs: never tests or somebody else's code
  for (const kind of ['tooling', 'examples', 'docs']) {
    const aside = all.filter((p) => why(p) === kind).length
    if (code.length >= 3 && code.length >= aside * (code.length >= 30 ? 0.02 : 0.1)) continue
    keep.add(kind)
    code = all.filter((p) => !why(p))
  }
  const left = {}
  for (const p of all) {
    const kind = why(p)
    if (kind) left[kind] = (left[kind] || 0) + 1
  }
  const aside = (p) => ['vendored', 'generated', 'tests', 'examples'].some((k) => leftOut(p) === k && !keep.has(k))
  const others = paths.filter((p) => (isManifest(p) || isRuns(p) || isSetting(p)) && !aside(p)).sort((a, b) => depth(a) - depth(b) || (a < b ? -1 : 1))
  const codeDirs = new Set()
  for (const p of code) for (let d = dirname(p); ; d = dirname(d)) {
    if (codeDirs.has(d)) break
    codeDirs.add(d)
    if (!d) break
  }
  const readmes = paths.filter((p) => README.test(p) && depth(p) <= 6 && codeDirs.has(dirname(p))).sort((a, b) => depth(a) - depth(b) || (a < b ? -1 : 1))
  const shallow = (a, b) => depth(a) - depth(b) || (a < b ? -1 : 1)
  const guides = paths.filter(isGuide).sort(shallow)
  const says = paths.filter((p) => isSaying(p) && codeDirs.has(dirname(p)) && depth(p) <= (p.endsWith('.java') ? 12 : 4) && !aside(p)).sort(shallow)
  // reference pages are read only where one goes by the name of a folder near the top of the code
  const near = new Set([...codeDirs].filter((d) => d && depth(d) <= 3).map((d) => d.split('/').pop().toLowerCase()))
  const pages = paths.filter((p) => isReference(p) && p.split(/[/.]/).slice(1, -1).some((w) => near.has(w.toLowerCase()))).sort(shallow)
  const chosen = new Set([...others.slice(0, 900), ...readmes.slice(0, 350), ...guides.slice(0, 12), ...says.slice(0, 200), ...pages.slice(0, 150)])
  // the code by turns, a file from each folder at a time, so one folder of thousands never hides the others; a
  // folder's entry file (index, main, mod, doc) comes first
  const first = /(?:^|\/)(?:index|main|mod|lib|doc|__init__|app|server|cli|program|application)\.[a-z]+$/i
  const folders = new Map()
  for (const p of code) (folders.get(dirname(p)) || folders.set(dirname(p), []).get(dirname(p))).push(p)
  const turns = [...folders].sort((a, b) => depth(a[0]) - depth(b[0]) || (a[0] < b[0] ? -1 : 1)).map(([, list]) => list.sort((a, b) => first.test(b) - first.test(a) || (a < b ? -1 : 1)).slice(0, perFolder))
  // in a repository too large to read whole, the folders at the very top are read first and deeper: what its authors put
  // there is what everything below leans on (a kernel's own memory and process code beside its thousands of drivers)
  if (code.length > files) for (const [dir, list] of [...folders].sort((a, b) => (a[0] < b[0] ? -1 : 1))) if (dir && depth(dir) === 1 && chosen.size < files * 0.35) for (const p of list.slice(0, 220)) chosen.add(p)
  for (let i = 0; chosen.size < files; i++) {
    let any = false
    for (const list of turns) if (i < list.length) {
      any = true
      chosen.add(list[i])
      if (chosen.size >= files) break
    }
    if (!any) break
  }
  return { code, read: [...chosen], left, keep, codeTotal: code.length }
}

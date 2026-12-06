// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The architecture spec with no agent (rulesSpec): what the Living architecture draws when no agent
// may run (no allowance, no key) and what an agent's answer is checked against. From the model and
// its evidence (evidence.mjs), deterministically:
//   containers  deploy units (compose services, Dockerfile stages of known products), a Meteor app
//               split into its browser app and its server by what each main module imports (shared
//               code goes to the side that imports it most, tagged shared), and shipped packages
//               (an MCP server, command-line tools, connectors, libraries), alike ones together.
//               A repository that is one library (rootLibrary) is drawn as the library's parts,
//               folders joined by imports, with the imports between them. A repository with no code
//               to draw is drawn from what it is: a docs site's sections and the links between
//               them, a plugin's manifests, skills, commands and the MCP servers it connects to
//               (contentParts), never an empty slate.
//               Tooling (scripts, test support, build files, assets) is not drawn, only counted.
//   components  a code container's folders, split from the top until there are enough, then the
//               smallest joined to the one it imports most with, until there are 5 to 12; named
//               from their folders in plain words (never a file name).
//   externals   outside vendors (vendor-catalog.mjs) with an SDK, an env key or two hosts as
//               evidence, by category, at most five boxes.
//   flows       only with evidence: imports between components, compose references, a Meteor
//               app's methods (DDP), vendor SDKs, env keys and hosts, entry points, links between
//               docs pages, plugin manifests.
//   system      named by the root README's title when it names the repository or its package
//               (SlateboxJS), else a library's package name, else the repository's name in words.
// Same model in any order: the same spec, byte for byte.
import { matchAny } from './glob.mjs'
import { roleOf } from './roles.mjs'
import { vendorById, vendorFor, VENDOR_CATEGORIES, vendorDrawing } from './vendor-catalog.mjs'
import { basename, dirname, joinPath } from './extract/paths.mjs'
import { fileLike, keys, slug, SPEC_LIMITS, SPEC_VERSION } from './spec.mjs'

/** Code that is not drawn: tooling, test support, build files and assets (counted in notDrawn). */
export const TOOLING = Object.freeze([
  'scripts/**', '**/scripts/**', 'self-host/**', 'docs/**', 'desktop/**', '.github/**', '**/public/**', '**/private/**',
  '**/fakes/**', '**/evals/**', '**/e2e/**', '**/*.config.*', '**/.eslintrc*', '**/.prettierrc*',
])
// a container with fewer code files has no Components view: its box links to its folder
export const MIN_COMPONENT_FILES = 20
const MAX_SEEDS = 90
const EXTERNAL_BOXES = 5

const byKey = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
const sortStr = (list) => [...list].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
const inc = (map, key, n = 1) => map.set(key, (map.get(key) || 0) + n)
const under = (file, dir) => !dir || file === dir || file.startsWith(`${dir}/`)

// ─── Names in plain words ──────────────────────────────────────────────────────────────────────
const WORDS = { ai: 'agent', api: 'API', apis: 'APIs', mcp: 'MCP', sso: 'SSO', oauth: 'OAuth', scim: 'SCIM', ui: 'UI', seo: 'SEO', db: 'database', oembed: 'oEmbed', pwa: 'PWA', ddp: 'DDP', cli: 'CLI', pr: 'PR', id: 'ID', ids: 'IDs', url: 'URL', http: 'HTTP', sdk: 'SDK', n8n: 'n8n', js: 'JS', json: 'JSON', csv: 'CSV', pdf: 'PDF', svg: 'SVG', selfhost: 'self-host', selfhosted: 'self-hosted', casaos: 'CasaOS', truenas: 'TrueNAS' }
/** A folder or package name in plain words: "ai-control" -> "Agent control". */
export function humanize(name) {
  const words = String(name || '').replace(/^@[\w-]+\//, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[\s\-_./]+/).filter(Boolean).map((w) => WORDS[w.toLowerCase()] ?? w.toLowerCase())
  // (self-host is one word in Slatebox's copy: "self-host-setup" -> "Self-host setup", not "Self host setup")
  for (let i = words.length - 2; i >= 0; i -= 1) if (words[i] === 'self' && /^host(?:ed|ing)?$/.test(words[i + 1])) words.splice(i, 2, `self-${words[i + 1]}`)
  if (!words.length) return 'Code'
  const first = words[0]
  words[0] = first === first.toLowerCase() ? first[0].toUpperCase() + first.slice(1) : first
  return words.slice(0, SPEC_LIMITS.nameWords).join(' ')
}
const withWord = (name, word) => (name.toLowerCase().split(/\s+/).includes(word.toLowerCase()) ? name : `${name} ${word}`.split(/\s+/).slice(-SPEC_LIMITS.nameWords).join(' '))
const wordCount = (s) => s.split(/\s+/).filter(Boolean).length
// "Proxy proxy": a word said twice in a row
const wordRepeat = (s) => s.toLowerCase().split(/\s+/).some((w, i, all) => i > 0 && all[i - 1] === w)

// ─── Ownership globs ───────────────────────────────────────────────────────────────────────────
/** The fewest globs that name exactly these files among all: dir/** where a folder is all theirs, else paths. */
export function globsFor(mine, all) {
  const set = new Set(mine)
  const owners = new Map() // dir -> whether every file under it is mine
  for (const f of all) {
    const parts = f.split('/')
    for (let i = 1; i < parts.length; i++) {
      const d = parts.slice(0, i).join('/')
      owners.set(d, (owners.get(d) ?? true) && set.has(f))
    }
  }
  const out = new Set()
  for (const f of sortStr(mine)) {
    const parts = f.split('/')
    let glob = f
    for (let i = 1; i < parts.length; i++) {
      const d = parts.slice(0, i).join('/')
      if (owners.get(d)) {
        glob = `${d}/**`
        break
      }
    }
    out.add(glob)
  }
  return sortStr(out)
}

// ─── Containers ────────────────────────────────────────────────────────────────────────────────
// products a Dockerfile stage brings along that are worth a box of their own (not a base image)
const BUNDLED = [
  [/keycloak/i, { name: 'Keycloak SSO', role: 'auth', tech: 'Keycloak', purpose: 'Company sign-in, off until enabled.' }],
]
const RELAY = /relay|collab|realtime|socket|sync/i

function closure(start, out) {
  const seen = new Set()
  const stack = start.filter(Boolean)
  while (stack.length) {
    const f = stack.pop()
    if (seen.has(f)) continue
    seen.add(f)
    for (const t of out.get(f) || []) if (!seen.has(t)) stack.push(t)
  }
  return seen
}

/** The model's containers: [{ name, role, tech, purpose, files[], kind, tags, service?, store? }] */
function containersOf(model, drawn, outEdges, inEdges) {
  const ev = model.evidence || {}
  const list = []
  const claimed = new Set()
  const take = (files) => files.filter((f) => !claimed.has(f) && (claimed.add(f) || true))
  // Meteor apps: browser and server, by what each main module reaches
  const meteorApps = (ev.packages || []).filter((p) => p.entries.some((e) => e.kind === 'meteor-server') && p.entries.some((e) => e.kind === 'meteor-client'))
  const serverOf = new Map()
  for (const app of sortStr(meteorApps.map((p) => p.dir)).map((d) => meteorApps.find((p) => p.dir === d))) {
    const entry = (k) => app.entries.find((e) => e.kind === k).path
    const client = closure([entry('meteor-client')], outEdges)
    const server = closure([entry('meteor-server')], outEdges)
    const clientFiles = []
    const serverFiles = []
    const shared = new Set()
    const sideOf = new Map()
    for (const f of drawn) {
      if (claimed.has(f)) continue
      const c = client.has(f)
      const s = server.has(f)
      if (c && !s) sideOf.set(f, 'client')
      else if (s && !c) sideOf.set(f, 'server')
      else if (c && s) shared.add(f)
    }
    // shared code: the side that imports it most (files that import it, by the side they are on)
    for (const f of sortStr(shared)) {
      let cs = 0
      let ss = 0
      for (const from of inEdges.get(f) || []) {
        if (client.has(from) && !server.has(from)) cs += 1
        if (server.has(from) && !client.has(from)) ss += 1
      }
      sideOf.set(f, cs > ss ? 'client' : 'server')
    }
    // code no main module reaches (loaded another way): by its folder names, then by its neighbors
    const rest = drawn.filter((f) => !claimed.has(f) && !sideOf.has(f) && (under(f, app.dir) || !(ev.packages || []).some((p) => p.dir && under(f, p.dir))))
    for (const f of rest) {
      const segs = f.split('/')
      if (segs.includes('client') || segs.includes('ui')) sideOf.set(f, 'client')
      else if (segs.includes('server')) sideOf.set(f, 'server')
    }
    for (let pass = 0; pass < 3; pass++)
      for (const f of rest) {
        if (sideOf.has(f)) continue
        const votes = new Map()
        for (const t of [...(outEdges.get(f) || []), ...(inEdges.get(f) || [])]) if (sideOf.has(t)) inc(votes, sideOf.get(t))
        if (votes.size) sideOf.set(f, (votes.get('client') || 0) > (votes.get('server') || 0) ? 'client' : 'server')
      }
    // what is left runs on the server (code not in the browser bundle)
    for (const f of rest) if (!sideOf.has(f)) sideOf.set(f, 'server')
    for (const [f, side] of [...sideOf].sort((a, b) => (a[0] < b[0] ? -1 : 1))) (side === 'client' ? clientFiles : serverFiles).push(f)
    const markers = new Set(((model.contextMarkers || {})[app.dir]) || [])
    list.push({ name: 'Browser app', role: 'frontend', tech: markers.has('react') ? 'React + Meteor' : 'Meteor client', purpose: 'What people use in the browser.', files: take(clientFiles), kind: 'code', tags: [], dir: app.dir, side: 'client', shared: [...shared].filter((f) => sideOf.get(f) === 'client') })
    const srv = { name: 'App server', role: 'service', tech: 'Meteor on Node', purpose: 'Serves the app, its methods and its API.', files: take(serverFiles), kind: 'code', tags: [], dir: app.dir, side: 'server', shared: [...shared].filter((f) => sideOf.get(f) === 'server') }
    list.push(srv)
    serverOf.set(app.dir, srv)
  }
  // Shipped packages (not the Meteor app): an MCP server, connectors, command-line tools, libraries
  const pkgKinds = new Map()
  // a package a compose service builds is that service's own container, not one of the shipped libraries
  const builtDirs = (ev.services || []).filter((s) => s.build).map((s) => ({ dir: joinBuild(s), name: s.name }))
  for (const p of [...(ev.packages || [])].sort((a, b) => (a.dir < b.dir ? -1 : 1))) {
    if (!p.dir || meteorApps.includes(p) || matchAny(TOOLING, `${p.dir}/x.js`)) continue
    const files = drawn.filter((f) => !claimed.has(f) && under(f, p.dir))
    if (!files.length) continue
    const deployed = builtDirs.find((b) => b.dir && (b.dir === p.dir || under(b.dir, p.dir) || under(p.dir, b.dir)))
    if (deployed) {
      list.push({ name: humanize(deployed.name), role: 'service', tech: p.name || '', purpose: `The ${deployed.name} service.`, files: take(files), kind: 'code', tags: [], dir: p.dir })
      continue
    }
    const name = `${p.name || p.dir}`
    const kind = /mcp/i.test(name) ? 'mcp' : /^integrations\//.test(p.dir) || /n8n|zapier|plugin|connector/i.test(name) ? 'connector' : p.entries.some((e) => e.kind === 'bin') ? 'cli' : 'library'
    const g = pkgKinds.get(kind) || pkgKinds.set(kind, []).get(kind)
    g.push({ ...p, files: take(files) })
  }
  const PKG = {
    mcp: { one: () => 'MCP server', many: 'MCP servers', role: 'service', purpose: 'Lets outside agents use it through MCP tools.' },
    connector: { one: (p) => `${humanize(p.name || p.dir)}`, many: 'Automation connectors', role: 'package', purpose: 'Connectors for automation tools.' },
    cli: { one: (p) => withWord(humanize(p.name || p.dir), 'CLI'), many: 'Command-line tools', role: 'package', purpose: 'Command-line tools people install and run.' },
    library: { one: (p) => withWord(humanize(p.name || p.dir), 'library'), many: 'Libraries', role: 'package', purpose: 'Libraries other code builds on.' },
  }
  for (const kind of ['mcp', 'connector', 'cli', 'library']) {
    const g = pkgKinds.get(kind)
    if (!g?.length) continue
    const look = PKG[kind]
    list.push({ name: g.length === 1 ? look.one(g[0]) : look.many, role: look.role, tech: sortStr(g.map((p) => p.name || p.dir)).join(', ').slice(0, 80), purpose: look.purpose, files: g.flatMap((p) => p.files), kind: 'code', tags: ['shipped', kind], packages: g.map((p) => ({ name: p.name, dir: p.dir, entries: p.entries })) })
  }
  // A repository that is one library (rootLibrary): its code in parts, folders joined by the imports
  // between them (componentGroups), not one box per top folder (2026-12-05 dogfood: the engine's
  // Containers view was 15 unconnected folder boxes). Each part's imports to the others are its lines.
  // (a small library keeps a part per top folder, below)
  const library = Boolean(rootLibrary(model))
  if (library) {
    const files = drawn.filter((f) => !claimed.has(f))
    if (files.length >= MIN_COMPONENT_FILES) {
      const weightOf = couplingOf(outEdges, inEdges)
      const groups = componentGroups(files, weightOf)
      const sizes = new Map()
      for (const g of groups) for (const d of g.dirs) sizes.set(d, g.files.filter((f) => under(f, d)).length)
      const taken = new Set()
      for (const g of [...groups].sort((a, b) => b.files.length - a.files.length || (a.dirs[0] < b.dirs[0] ? -1 : 1))) {
        // the part holding the source entry (src/index.ts) is the library's public API
        const entry = g.files.some((f) => /^(src\/|lib\/)?index\.[cm]?[jt]sx?$/.test(f)) && g.files.length < files.length / 2
        const name = entry && !taken.has('public api') ? (taken.add('public api'), 'Public API') : nameGroup(g, sizes, taken, 'Library')
        list.push({ name, role: 'service', tech: '', purpose: `Code in ${listWords(sortStr(g.dirs).slice(0, 2).map((d) => d || 'the root'))}${g.dirs.length > 2 ? ' and more' : ''}.`, files: take(g.files), kind: 'code', tags: ['library-part'], dir: commonDir(g.files) })
      }
    }
  }
  // code in no package and no Meteor app: one container per top folder
  const loose = new Map()
  for (const f of drawn) if (!claimed.has(f)) (loose.get(f.split('/')[0]) || loose.set(f.split('/')[0], []).get(f.split('/')[0])).push(f)
  for (const [top, files] of [...loose].sort((a, b) => (a[0] < b[0] ? -1 : 1))) list.push({ name: humanize(top.includes('.') ? 'Root code' : top), role: 'service', tech: '', purpose: `Code in ${top}.`, files: take(files), kind: 'code', tags: library ? ['library-part'] : [], dir: top })

  // Deploy units: compose services by name (the file with the most services first)
  const files = new Map()
  for (const s of ev.services || []) inc(files, s.file)
  const svcs = new Map()
  for (const s of [...(ev.services || [])].sort((a, b) => (files.get(b.file) - files.get(a.file)) || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))) {
    const known = svcs.get(s.name)
    if (!known) svcs.set(s.name, { ...s, builds: s.build ? [joinBuild(s)] : [] })
    else if (s.build) known.builds.push(joinBuild(s))
  }
  const codeServer = list.find((c) => c.side === 'server') || list.find((c) => c.kind === 'code' && !c.tags.includes('shipped'))
  const own = ownImage(model.repo)
  for (const s of [...svcs.values()].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    // A service that runs the image this repository publishes (ghcr.io/<owner>/<repo>: an app store's
    // manifest, a one-click install) is this repository's own program, already drawn from its code:
    // not another container (2026-12-06 dogfood: "Slatebox service" and "Web service", both
    // ghcr.io/slatebox/slatebox from the CasaOS and Umbrel manifests, beside the Main app service).
    if (own && imageRepo(s.image) === own && (codeServer || list.some((c) => c.kind === 'code'))) {
      if (codeServer && !codeServer.service) Object.assign(codeServer, { service: s.name, envKeys: s.envKeys, refs: s.refs, ports: s.ports })
      continue
    }
    // a service built from this repository's code is that code's container
    const built = s.builds.map((b) => list.find((c) => c.kind === 'code' && c.dir && (under(c.dir, b) || under(b, c.dir)) && c.side !== 'client')).find(Boolean)
    const named = !built && !s.image?.includes('/') && /^(app|web|server|api|backend)$/.test(s.name) && codeServer && !codeServer.service ? codeServer : null
    const target = built || (named && (!s.image || /\$\{/.test(s.image)) ? named : null)
    if (target && !target.service) {
      target.service = s.name
      target.envKeys = s.envKeys
      target.refs = s.refs
      target.ports = s.ports
      continue
    }
    const role = s.oneOff ? 'job' : roleOf({ name: s.name, label: s.name, kind: s.kind, image: s.image, source: 'compose' })
    const product = String(s.image || '').split('/').pop().split(':')[0]
    let name
    if (s.oneOff) name = (s.refs || []).some((r) => svcs.get(r)?.kind === 'store') ? 'Database setup' : `${humanize(s.name)} job`
    else if (s.kind === 'store') name = { mongo: 'MongoDB', postgres: 'PostgreSQL', mysql: 'MySQL', mariadb: 'MariaDB', redis: 'Redis', valkey: 'Valkey' }[product] || humanize(product || s.name)
    else if (role === 'gateway') name = 'Proxy'
    else if (RELAY.test(s.name) || RELAY.test(product)) name = /relay/i.test(s.name) ? humanize(s.name) : `${humanize(s.name)} relay`
    else name = humanize(s.name)
    list.push({ name, role, tech: product && !/^\$/.test(product) ? product : '', purpose: s.oneOff ? 'Runs once at start-up and exits.' : role === 'gateway' ? 'Takes requests in and routes them.' : s.kind === 'store' ? 'Keeps the data.' : RELAY.test(s.name) ? 'Real-time sync between people and agents.' : `The ${s.name} service.`, files: [], kind: s.kind === 'store' && !s.oneOff ? 'store' : 'infra', tags: s.oneOff ? ['job'] : [], service: s.name, envKeys: s.envKeys, refs: s.refs, ports: s.ports })
  }
  // products a Dockerfile bundles (an SSO server inside a one-container image)
  for (const d of [...(ev.dockerfiles || [])].sort((a, b) => (a.file < b.file ? -1 : 1)))
    for (const st of d.stages || [])
      for (const [re, look] of BUNDLED) if (re.test(st.image || '') && !list.some((c) => c.name === look.name)) list.push({ ...look, files: [], kind: 'infra', tags: ['bundled'], dockerfile: d.file })
  return list
}
/** An image's repository, lowercase, without registry, tag or digest ("ghcr.io/slatebox/slatebox:2.9.1@sha256:..." → "slatebox/slatebox"); '' for none or a variable. */
export function imageRepo(image) {
  const text = String(image || '').trim().toLowerCase()
  if (!text || text.includes('$')) return ''
  const path = text.split('@')[0].split('/')
  if (path.length > 1 && /[.:]|^localhost$/.test(path[0])) path.shift()
  const last = path.length ? path[path.length - 1].split(':')[0] : ''
  return [...path.slice(0, -1), last].filter(Boolean).join('/')
}
/** The image repository a GitHub repository publishes under its own name ("Slatebox/slatebox" → "slatebox/slatebox"), or ''. */
const ownImage = (repo) => (/^[^/\s]+\/[^/\s]+$/.test(String(repo || '')) ? String(repo).toLowerCase() : '')

const joinBuild = (s) => {
  const base = dirname(s.file)
  const b = String(s.build || '').replace(/^\.\/?/, '')
  return [base, b].filter(Boolean).join('/').replace(/\/$/, '')
}

// ─── What the repository is ─────────────────────────────────────────────────────────────────────
/**
 * Whether a repository is one library (or command-line tool) for other code: its package.json at the
 * root exports code (exports, types, module, bin, or a main with no start script), it has no
 * workspaces, no Meteor app, no deploy unit and no endpoint. → { name, description, cli, private } or null
 */
export function rootLibrary(model) {
  const ev = model?.evidence || {}
  const root = (ev.packages || []).find((p) => p.dir === '')
  if (!root || (ev.workspaces || []).length) return null
  if ((model.endpoints || []).length || (model.services || []).length || (ev.services || []).length) return null
  if ((ev.packages || []).some((p) => p.entries.some((e) => e.kind === 'meteor-server' || e.kind === 'meteor-client'))) return null
  const has = (kind) => root.entries.some((e) => e.kind === kind)
  if (!(root.exports || has('module') || has('bin') || (has('main') && !has('start')))) return null
  return { name: root.name || null, description: root.description || null, cli: has('bin') && !root.exports && !has('module'), private: Boolean(root.private) }
}

const squash = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')
const near = (a, b) => Boolean(squash(a) && squash(b) && (squash(a).includes(squash(b)) || squash(b).includes(squash(a))))
/**
 * The system's name: the root README's title when it names the repository or its package ("SlateboxJS"
 * for slateboxjs), else a library's package name as people install it, else the repository's name in words.
 */
export function productName(repo, ev = {}, lib = null) {
  const repoName = String(repo).split('/').pop()
  const pkgName = (ev.packages || []).find((p) => p.dir === '')?.name?.replace(/^@[\w-]+\//, '') || null
  const title = String((ev.pages || []).find((p) => /^readme\.mdx?$/i.test(p.path))?.title || (ev.readmes || {})['']?.title || '').trim()
  if (title && wordCount(title) <= SPEC_LIMITS.nameWords && !fileLike(title) && (near(title, repoName) || near(title, pkgName))) return title
  // the package's name as its description spells it ("SlateboxJS: the MIT-licensed..."), else as installed
  if (lib?.name && !fileLike(pkgName)) {
    const spelled = String(lib.description || '').match(new RegExp(`\\b${pkgName.replace(/[^\w-]/g, '')}\\b`, 'i'))?.[0]
    return spelled || pkgName
  }
  return humanize(repoName)
}

// Pages every repository has (community files at its root): not a docs section.
const COMMUNITY = /^(readme|license|licence|changelog|changes|history|contributing|code_of_conduct|code-of-conduct|security|support|style|governance|notice|authors|maintainers|submission|claude|agents|todo)(\.[\w-]+)?\.mdx?$/i
const PLUGIN_LOOKS = { claude: 'Claude plugin', codex: 'Codex plugin', gemini: 'Gemini extension' }
const BUNDLES = [
  { id: 'skills', re: /(?:^|\/)skills\/([^/]+)\/SKILL\.md$/i, name: 'Skills', role: 'agent', word: 'skill', verb: 'bundles' },
  { id: 'commands', re: /(?:^|\/)commands\/([^/]+)\.md$/i, name: 'Slash commands', role: 'interaction', word: 'command', verb: 'bundles' },
  { id: 'agents', re: /(?:^|\/)agents\/([^/]+)\.md$/i, name: 'Subagents', role: 'agent', word: 'subagent', verb: 'bundles' },
]
export const CONTENT_LIMITS = Object.freeze({ sections: 11, splitShare: 0.6 })

/**
 * What a repository with no program is drawn as (never an empty slate): an agent plugin's manifests, the
 * skills, commands and subagents it bundles and the MCP servers it connects to; or a docs site (its
 * generator, a section per folder of pages, the links between sections). room: how many boxes are left.
 * → { containers: [{ id, name, role, tech, purpose, owns, kind: 'content' }], externals, people, flows: [{ from, to, intent, protocol, evidence }] } (from/to: ids)
 */
export function contentParts(ev = {}, { hasCode = false, room = SPEC_LIMITS.containers } = {}) {
  const out = { containers: [], externals: [], people: [], flows: [] }
  const pages = (ev.pages || []).filter((p) => !/^\.github\//.test(p.path))
  const plugins = ev.plugins || []
  const manifests = plugins.filter((p) => PLUGIN_LOOKS[p.kind]).sort((a, b) => (a.file < b.file ? -1 : 1))
  if (manifests.length) {
    const baseOf = (m) => (m.kind === 'gemini' ? dirname(m.file) : dirname(dirname(m.file)))
    for (const m of manifests) {
      out.containers.push({ id: `plugin:${m.kind}:${m.file}`, name: PLUGIN_LOOKS[m.kind], role: 'plugin', tech: m.name || '', purpose: firstSentence(m.description) || `The ${PLUGIN_LOOKS[m.kind]}'s manifest.`, owns: [m.file], base: baseOf(m) })
    }
    for (const b of BUNDLES) {
      const list = pages.filter((p) => b.re.test(p.path))
      if (!list.length) continue
      const names = sortStr(list.map((p) => humanize(p.path.match(b.re)[1])))
      const dir = commonDir(list.map((p) => p.path))
      const at = dir.split('/').lastIndexOf(b.id)
      const folder = at >= 0 ? dir.split('/').slice(0, at + 1).join('/') : dir
      out.containers.push({ id: `bundle:${b.id}`, name: b.name, role: b.role, tech: '', purpose: `${list.length} ${b.word}${list.length === 1 ? '' : 's'}: ${listWords(names.slice(0, 4))}${names.length > 4 ? ' and more' : ''}.`.slice(0, SPEC_LIMITS.purposeChars), owns: [`${folder}/**`] })
      for (const m of manifests) if (under(folder, baseOf(m))) out.flows.push({ from: `plugin:${m.kind}:${m.file}`, to: `bundle:${b.id}`, intent: b.verb, protocol: 'files', evidence: [{ kind: 'manifest', ref: m.file }] })
    }
    // the MCP servers it connects to (their addresses, never a key)
    const servers = new Map()
    for (const p of plugins) for (const sv of p.servers || []) if (sv.name && !servers.has(sv.url || sv.name)) servers.set(sv.url || sv.name, { ...sv, file: p.file })
    for (const sv of [...servers.values()].sort((a, b) => (a.name < b.name ? -1 : 1)).slice(0, 3)) {
      const id = `mcp ${sv.name}`
      out.externals.push({ id, name: `${humanize(sv.name)} MCP server`.split(/\s+/).slice(-SPEC_LIMITS.nameWords).join(' '), purpose: sv.url ? `Answers the plugin's tools at ${sv.url}.` : `Started on the person's computer with ${sv.command || 'a command'}.` })
      for (const m of manifests) if (under(sv.file, baseOf(m)) || dirname(sv.file) === '') out.flows.push({ from: `plugin:${m.kind}:${m.file}`, to: id, intent: 'calls tools', protocol: 'MCP', evidence: [{ kind: 'manifest', ref: sv.file }] })
    }
    const market = plugins.find((p) => p.kind === 'marketplace')
    out.people.push({ id: 'agent users', name: 'Agent users', purpose: 'People who add it to Claude, Codex or another agent.' })
    for (const m of manifests) out.flows.push({ from: 'agent users', to: `plugin:${m.kind}:${m.file}`, intent: 'installs', protocol: 'plugin', evidence: [{ kind: 'manifest', ref: market?.file || m.file }] })
    return out
  }
  const site = (ev.sites || []).sort((a, b) => a.file.split('/').length - b.file.split('/').length || (a.file < b.file ? -1 : 1))[0]
  const root = site ? dirname(site.file) : ''
  const content = pages.filter((p) => under(p.path, root) && !(dirname(p.path) === root && COMMUNITY.test(basename(p.path))))
  if (!site && (hasCode || content.length < 3)) return out
  if (!content.length) return out
  const rel = (path) => (root ? path.slice(root.length + 1) : path)
  // a section per folder below the site's root; one folder holding most pages goes one level deeper
  let depthOf = () => 1
  const top = new Map()
  for (const p of content) inc(top, rel(p.path).split('/').length > 1 ? rel(p.path).split('/')[0] : '')
  const [bigDir, bigCount] = [...top].sort((a, b) => b[1] - a[1])[0]
  if (bigDir && bigCount > content.length * CONTENT_LIMITS.splitShare && content.some((p) => rel(p.path).startsWith(`${bigDir}/`) && rel(p.path).split('/').length > 2)) depthOf = (parts) => (parts[0] === bigDir && parts.length > 2 ? 2 : 1)
  const sectionOf = (p) => {
    const parts = rel(p.path).split('/')
    return parts.length > 1 ? parts.slice(0, depthOf(parts)).join('/') : ''
  }
  const bySection = new Map()
  for (const p of content) (bySection.get(sectionOf(p)) || bySection.set(sectionOf(p), []).get(sectionOf(p))).push(p)
  const hub = site ? 1 : 0
  const cap = Math.max(1, Math.min(CONTENT_LIMITS.sections, room - hub))
  let sections = [...bySection].map(([dir, list]) => ({ dir, list })).sort((a, b) => b.list.length - a.list.length || (a.dir < b.dir ? -1 : 1))
  // a folder of one page is no box of its own beside three bigger sections (the site's box counts it)
  if (sections.filter((x) => x.list.length > 1).length >= 3) sections = sections.filter((x) => x.list.length > 1)
  if (sections.length > cap) {
    const rest = sections.slice(cap - 1)
    sections = [...sections.slice(0, cap - 1), { dir: null, list: rest.flatMap((x) => x.list) }]
  }
  const idOf = new Map()
  for (const sct of sections) {
    const id = `docs:${sct.dir ?? '(other)'}`
    for (const p of sct.list) idOf.set(p.path.replace(/\.mdx?$/i, '').toLowerCase(), id)
    const titles = sct.list.map((p) => p.title).filter(Boolean).filter((t) => !COMMUNITY.test(`${t}.md`))
    const name = sct.dir === null ? 'Other pages' : sct.dir === '' ? 'Home pages' : folderWords(sct.dir.split('/').pop())
    const owns = sct.dir ? [`${joinPath(root, sct.dir)}/**`] : sortStr(sct.list.map((p) => p.path)).slice(0, 20)
    out.containers.push({ id, name, role: 'docs', tech: '', purpose: `${sct.list.length} page${sct.list.length === 1 ? '' : 's'}${titles.length ? `, among them ${listWords(titles.slice(0, 3))}` : ''}.`.slice(0, SPEC_LIMITS.purposeChars), owns })
  }
  const target = (link) => {
    const k = link.toLowerCase()
    for (const c of [k, `${joinPath(root, k)}`, `${k}/readme`, `${k}/index`, `${joinPath(root, k)}/readme`, `${joinPath(root, k)}/index`]) if (idOf.has(c)) return idOf.get(c)
    return null
  }
  const links = new Map()
  for (const p of content) {
    const from = idOf.get(p.path.replace(/\.mdx?$/i, '').toLowerCase())
    for (const l of p.links || []) {
      const to = target(l)
      if (!from || !to || from === to) continue
      const k = `${from}\n${to}`
      const at = links.get(k) || links.set(k, { n: 0, ref: `${p.path} -> ${l}` }).get(k)
      at.n += 1
      if (`${p.path} -> ${l}` < at.ref) at.ref = `${p.path} -> ${l}`
    }
  }
  for (const [k, at] of [...links].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const [from, to] = k.split('\n')
    out.flows.push({ from, to, intent: 'links to', protocol: 'link', evidence: Object.assign([{ kind: 'link', ref: at.ref }], { weight: at.n }) })
  }
  const biggest = out.containers[0].id
  if (site) {
    out.containers.unshift({ id: 'docs:site', name: 'Docs site', role: 'web-app', tech: site.generator, purpose: `Builds its ${content.length} pages into a website with ${site.generator}.`, owns: [site.file] })
    for (const c of out.containers.slice(1)) out.flows.push({ from: 'docs:site', to: c.id, intent: 'publishes', protocol: site.generator, evidence: [{ kind: 'entry', ref: site.file }] })
  }
  out.people.push({ id: 'readers', name: 'Readers', purpose: 'People who read the docs.' })
  out.flows.push({ from: 'readers', to: site ? 'docs:site' : biggest, intent: 'reads', protocol: 'HTTPS', evidence: [{ kind: 'entry', ref: site ? site.file : out.containers.find((c) => c.id === biggest).owns[0] }] })
  return out
}
// a docs folder's name as its author wrote it ("Using-Slatebox" -> "Using Slatebox"), else in plain words
const folderWords = (dir) => (/[A-Z]/.test(dir.slice(1)) ? dir.split(/[\s\-_.]+/).filter(Boolean).slice(0, SPEC_LIMITS.nameWords).join(' ').replace(/^./, (c) => c.toUpperCase()) : humanize(dir))
const couplingOf = (outEdges, inEdges) => (a, b) => {
  const bs = new Set(b)
  let w = 0
  for (const f of a) {
    for (const t of outEdges.get(f) || []) if (bs.has(t)) w += 1
    for (const t of inEdges.get(f) || []) if (bs.has(t)) w += 1
  }
  return w
}

// ─── Components ────────────────────────────────────────────────────────────────────────────────
function commonDir(files) {
  if (!files.length) return ''
  let parts = dirname(files[0]).split('/')
  for (const f of files) {
    const d = dirname(f).split('/')
    let i = 0
    while (i < parts.length && i < d.length && parts[i] === d[i]) i++
    parts = parts.slice(0, i)
  }
  return parts.filter(Boolean).join('/')
}

/** A code container's files in 5 to 12 groups: [{ dirs[], files[] }] (by folder, joined by imports). */
export function componentGroups(files, weightOf) {
  const root = commonDir(files)
  // each group: a folder and the files under it not taken by a deeper group
  let groups = [{ dir: root, files: [...files] }]
  const minSize = Math.max(3, Math.round(files.length * 0.02))
  const subOf = (g) => {
    const subs = new Map()
    const loose = []
    for (const f of g.files) {
      const rest = g.dir ? f.slice(g.dir.length + 1) : f
      const parts = rest.split('/')
      if (parts.length > 1) (subs.get(parts[0]) || subs.set(parts[0], []).get(parts[0])).push(f)
      else loose.push(f)
    }
    return { subs, loose }
  }
  const splittable = (g) => {
    const { subs, loose } = subOf(g)
    return subs.size >= 2 || (subs.size === 1 && loose.length > 0)
  }
  const whole = new Set()
  for (;;) {
    const order = [...groups].filter((g) => !whole.has(g) && splittable(g)).sort((a, b) => b.files.length - a.files.length || (a.dir < b.dir ? -1 : 1))
    const g = order[0]
    if (!g) break
    const { subs, loose } = subOf(g)
    // past the seed cap a folder stays whole (the next biggest may still split)
    if (groups.length - 1 + subs.size + (loose.length ? 1 : 0) > MAX_SEEDS) {
      whole.add(g)
      continue
    }
    // a folder small enough already is a part of its own
    if (g.files.length < files.length / SPEC_LIMITS.componentsMax && groups.length >= SPEC_LIMITS.componentsMax) break
    groups = groups.filter((x) => x !== g)
    // a group's folder is the deepest one holding all its files (web/app/imports/ui, not web)
    for (const [, list] of [...subs].sort((a, b) => (a[0] < b[0] ? -1 : 1))) groups.push({ dir: commonDir(list), files: list })
    if (loose.length) groups.push({ dir: g.dir, files: loose, loose: true })
  }
  groups = groups.map((g) => ({ dirs: [g.dir], files: g.files, loose: Boolean(g.loose) }))
  const coupling = (a, b) => weightOf(a.files, b.files)
  // join the smallest group to the one it is most tied to, until there are at most 12
  // (and a group too small to say much, while there are more than five)
  const tooSmall = () => groups.length > SPEC_LIMITS.componentsMin && groups.some((g) => g.files.length < minSize)
  while (groups.length > SPEC_LIMITS.componentsMax || tooSmall()) {
    const order = groups.map((g, i) => i).sort((i, j) => groups[i].files.length - groups[j].files.length || (groups[i].dirs[0] < groups[j].dirs[0] ? -1 : 1))
    const small = order[0]
    let best = -1
    let bestScore = -1
    for (let j = 0; j < groups.length; j++) {
      if (j === small) continue
      // the group it is most tied to, for its size (so one big hub does not take every small part),
      // then the nearest folder, then the first by name
      const w = coupling(groups[small], groups[j]) / Math.sqrt(groups[j].files.length)
      const near = sharedPrefix(groups[small].dirs[0], groups[j].dirs[0])
      const score = Math.round(w * 1000) * 100 + near
      if (score > bestScore || (score === bestScore && groups[j].dirs[0] < groups[best].dirs[0])) [best, bestScore] = [j, score]
    }
    const into = groups[best]
    into.files = [...into.files, ...groups[small].files]
    into.dirs = [...into.dirs, ...groups[small].dirs]
    into.loose = into.loose && groups[small].loose
    groups.splice(small, 1)
  }
  return groups.map((g) => ({ dirs: g.dirs, files: sortStr(g.files), loose: g.loose, root }))
}
/** A file group's purpose (fileClusters): its folder and its first files by name. */
const clusterPurpose = (g) => {
  const names = g.files.map((f) => f.split('/').pop())
  return `Code in ${g.root || 'the root'}: ${listWords(names.slice(0, 3))}${names.length > 3 ? ` and ${names.length - 3} more` : ''}.`
}
/** Files a flat folder may hold and still be split by the imports between them (pairwise joins). */
export const FLAT_SPLIT_MAX_FILES = 300

/**
 * A library part's files in one flat folder (the engine's src/core: 76 files, no folders under it), in 5 to
 * 12 groups joined by the imports between the files, else by the names they share (learnBoards, learnHooks).
 * Each group is named by its hub: the file most tied to the others, or the name prefix most of them share.
 * DOGFOOD 2026-12-06: componentGroups splits by folder only, so a library's flat parts never drilled down.
 * → [{ dirs, files, loose, root, name }] or [] (too few or too many files).
 */
export function fileClusters(files, weightOf) {
  const list = sortStr(new Set(files))
  if (list.length < SPEC_LIMITS.componentsMin * 2 || list.length > FLAT_SPLIT_MAX_FILES) return []
  const root = commonDir(list)
  const minSize = Math.max(3, Math.round(list.length * 0.02))
  const stem = (f) => f.split('/').pop().replace(/\.[^.]+$/, '').toLowerCase()
  const namePrefix = (a, b) => {
    const x = stem(a)
    const y = stem(b)
    let i = 0
    while (i < x.length && i < y.length && x[i] === y[i]) i++
    return i >= 4 ? Math.min(i, 20) : 0
  }
  const groups = list.map((f) => ({ files: [f] }))
  const tooSmall = () => groups.length > SPEC_LIMITS.componentsMin && groups.some((g) => g.files.length < minSize)
  while (groups.length > SPEC_LIMITS.componentsMax || tooSmall()) {
    let small = 0
    for (let i = 1; i < groups.length; i++) if (groups[i].files.length < groups[small].files.length) small = i
    let best = -1
    let bestScore = -1
    for (let j = 0; j < groups.length; j++) {
      if (j === small) continue
      const w = weightOf(groups[small].files, groups[j].files) / Math.sqrt(groups[j].files.length)
      const near = Math.max(...groups[small].files.slice(0, 3).map((a) => namePrefix(a, groups[j].files[0])))
      // tied by imports first, then by a shared name, then the smaller group (so one hub does not take all)
      const score = Math.round(w * 1000) * 10000 + near * 100 + Math.max(0, 99 - groups[j].files.length)
      if (score > bestScore) [best, bestScore] = [j, score]
    }
    groups[best].files = [...groups[best].files, ...groups[small].files]
    groups.splice(small, 1)
  }
  const taken = new Set()
  return groups.map((g) => {
    const files2 = sortStr(g.files)
    // the name most of the files start with (learnBoards, learnHooks, learnKinds: "Learn"), else the hub file
    const prefixes = new Map()
    for (const f of files2) {
      const words = humanize(f.split('/').pop().replace(/\.[^.]+$/, '')).split(' ')
      if (words.length > 1) prefixes.set(words[0], (prefixes.get(words[0]) || 0) + 1)
    }
    const [word, count] = [...prefixes].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] || []
    // hubs: the files most tied to the others (an index file says nothing of what the group does)
    const hubs = [...files2].sort((a, b) => /^index$/.test(stem(a)) - /^index$/.test(stem(b)) || weightOf([b], files2) - weightOf([a], files2) || stem(a).length - stem(b).length || (a < b ? -1 : 1))
    const candidates = [...(word && count >= Math.max(2, files2.length / 2) ? [humanize(word)] : []), ...hubs.map((f) => humanize(f.split('/').pop().replace(/\.[^.]+$/, '')))]
    let name = candidates.find((n) => !taken.has(n.toLowerCase())) || `${candidates[0]} ${taken.size + 1}`
    taken.add(name.toLowerCase())
    return { dirs: [root], files: files2, loose: true, root, name }
  })
}

const sharedPrefix = (a, b) => {
  const x = String(a).split('/')
  const y = String(b).split('/')
  let i = 0
  while (i < x.length && i < y.length && x[i] === y[i]) i++
  return i
}

function nameGroup(g, sizes, taken, containerName) {
  // the group's folders by size (the folder's files in this group)
  const dirs = sortStr(new Set(g.dirs)).sort((a, b) => (sizes.get(b) || 0) - (sizes.get(a) || 0) || (a < b ? -1 : 1))
  const label = (d) => {
    // a generic folder (src, lib, common) is named by what it is, or by the folder above it
    const parts = d.split('/')
    let seg = parts.pop() || containerName
    while (GENERIC_SKIP.has(seg) && parts.length) seg = parts.pop()
    if (GENERIC_NAMES[seg]) {
      // enterprise/server: "Enterprise server"; web/app/imports: "Web shared modules"
      let above = parts.pop()
      while (above && GENERIC_SKIP.has(above) && parts.length) above = parts.pop()
      return above && !GENERIC_SKIP.has(above) && !GENERIC_NAMES[above] ? `${humanize(above)} ${lowerFirst(GENERIC_NAMES[seg].replace(/ core$/, ''))}` : GENERIC_NAMES[seg]
    }
    return d === g.root || (g.loose && dirs.length === 1) ? `${humanize(seg)} core` : humanize(seg)
  }
  let name = label(dirs[0])
  if (dirs.length > 1) {
    const two = `${label(dirs[0])} and ${label(dirs[1]).toLowerCase() === label(dirs[1]) ? label(dirs[1]) : lowerFirst(label(dirs[1]))}`
    if (wordCount(two) <= SPEC_LIMITS.nameWords && label(dirs[0]) !== label(dirs[1])) name = two
  }
  // two folders named alike (web/app/server and enterprise/server): the one above tells them apart
  if (taken.has(name.toLowerCase())) {
    const parent = dirs[0].split('/').slice(-2, -1)[0]
    const alt = `${humanize(parent)} ${lowerFirst(name)}`.split(/\s+/).slice(0, SPEC_LIMITS.nameWords).join(' ')
    name = taken.has(alt.toLowerCase()) ? `${name} ${taken.size + 1}` : alt
  }
  taken.add(name.toLowerCase())
  return name
}
export const GENERIC_SKIP = new Set(['src', 'source', 'app', 'apps', 'packages', 'pkg', 'internal'])
export const GENERIC_NAMES = { common: 'Shared code', shared: 'Shared code', lib: 'Library code', libs: 'Library code', utils: 'Utilities', util: 'Utilities', helpers: 'Helpers', bin: 'Commands', imports: 'Shared modules', api: 'API layer', ui: 'Interface', components: 'Interface parts', pages: 'Pages', server: 'Server', client: 'Client' }
const lowerFirst = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s)

// ─── Externals ─────────────────────────────────────────────────────────────────────────────────
const INTENTS = { payments: 'charges and meters', model: 'runs agent features', video: 'hosts calls', messaging: 'sends messages', work: 'syncs work items', source: 'reads code', email: 'sends email', monitoring: 'reports errors', analytics: 'sends product events', cloud: 'stores files and serves assets', data: 'reads and writes data', auth: 'signs people in', search: 'searches', automation: 'runs automations' }
const CATEGORY_ORDER = Object.keys(VENDOR_CATEGORIES)
const strength = (v) => v.evidence.reduce((n, e) => n + (e.kind === 'sdk' ? 3 : e.kind === 'env' ? 2 : 1), 0)
const drawnVendor = (v) => v.evidence.some((e) => e.kind === 'sdk' || e.kind === 'env') || v.evidence.filter((e) => e.kind === 'host').length >= 2

// ─── The spec ──────────────────────────────────────────────────────────────────────────────────
/**
 * The spec from a model (buildModel: modules with their files, fileEdges, evidence, services).
 * config.tooling: more globs not to draw. → spec (spec.mjs)
 */
export function rulesSpec(model, { config = {}, context = {} } = {}) {
  const repo = model.repo
  const ev = model.evidence || {}
  const all = sortStr(new Set((model.modules || []).flatMap((m) => m.files)))
  const tooling = [...TOOLING, ...(config.tooling || [])]
  // (a subpath shim that only re-exports the built output is a build file too: model.mjs buildShims;
  // review 2026-12-05: the engine's boards/, workshops/... shims were drawn as parts named like its real ones)
  const shims = new Set(model.buildShims || [])
  const notDrawnFiles = all.filter((f) => matchAny(tooling, f) || shims.has(f))
  const drawn = all.filter((f) => !matchAny(tooling, f) && !shims.has(f))
  const outEdges = new Map()
  const inEdges = new Map()
  for (const e of model.fileEdges || []) {
    ;(outEdges.get(e.from) || outEdges.set(e.from, new Set()).get(e.from)).add(e.to)
    ;(inEdges.get(e.to) || inEdges.set(e.to, new Set()).get(e.to)).add(e.from)
  }
  const containers = containersOf({ ...model, contextMarkers: context.markers || {} }, drawn, outEdges, inEdges).filter((c) => c.kind !== 'code' || c.files.length)
  // at most 12 boxes: the smallest code containers that are not shipped are shown together
  while (containers.length > SPEC_LIMITS.containers) {
    const code = containers.filter((c) => c.kind === 'code' && !c.side).sort((a, b) => a.files.length - b.files.length || (a.name < b.name ? -1 : 1))
    if (code.length < 2) break
    // the smallest joins "Other code" (made from the two smallest the first time)
    const other = code.find((c) => c.name === 'Other code')
    const a = code.find((c) => c !== other)
    const b = other || code.find((c) => c !== a)
    b.files = [...b.files, ...a.files]
    b.name = 'Other code'
    b.purpose = 'Smaller parts of the code, shown together.'
    b.dir = null
    containers.splice(containers.indexOf(a), 1)
  }
  // a repository with no program (a docs site, an agent plugin): drawn from what it is
  const content = contentParts(ev, { hasCode: containers.some((c) => c.kind === 'code'), room: SPEC_LIMITS.containers - containers.length })
  for (const c of content.containers) containers.push({ ...c, files: [], kind: 'content', tags: [] })
  // two boxes never share a name (two proxies, a docs folder named like a code folder): the later one
  // says which ("Caddy proxy", "Assets pages")
  const named = new Set()
  for (const c of [...containers]) {
    // the same deploy unit in two compose files (a proxy in the main file and in a kit): one box
    const twin = c.kind === 'infra' && containers.find((o) => o !== c && o.kind === 'infra' && o.name === c.name && o.role === c.role && containers.indexOf(o) < containers.indexOf(c))
    if (twin) {
      twin.aliases = [...(twin.aliases || []), c.service].filter(Boolean)
      twin.refs = [...new Set([...(twin.refs || []), ...(c.refs || [])])]
      twin.tech = twin.tech || c.tech
      containers.splice(containers.indexOf(c), 1)
      continue
    }
    if (named.has(c.name.toLowerCase())) {
      const tries = c.kind === 'content' ? [`${c.name} pages`] : [c.service, c.tech, c.dir].filter(Boolean).map((w) => `${humanize(w)} ${lowerFirst(c.name)}`)
      c.name = tries.find((by) => wordCount(by) <= SPEC_LIMITS.nameWords && !named.has(by.toLowerCase()) && !wordRepeat(by)) || `${c.name} ${named.size + 1}`
    }
    named.add(c.name.toLowerCase())
  }
  const sys = keys.system(repo)
  const rootReadme = (ev.readmes || {})['']
  const lib = rootLibrary(model)
  const rootPkg = (ev.packages || []).find((p) => p.dir === '')
  const product = productName(repo, ev, lib)
  const pluginSays = (ev.plugins || []).find((p) => PLUGIN_LOOKS[p.kind] && p.description)?.description
  // what it is for: a plugin's manifest, a library's package description, the README, a published package's description
  const site = (ev.sites || [])[0]
  const docsSays = site && content.containers.length ? `Documentation built into a website with ${site.generator}.` : null
  const purpose = firstSentence(pluginSays) || (lib && firstSentence(lib.description)) || firstSentence(rootReadme?.excerpt) || (rootPkg && !rootPkg.private && firstSentence(rootPkg.description)) || docsSays || `What ${repo} builds.`
  const elements = [{ key: sys, kind: 'system', name: product, purpose, tech: '', role: 'service', parent: null, owns: [], files: drawn.length, tags: [...(lib ? [lib.cli ? 'cli' : 'library'] : [])] }]
  const flows = []
  const flow = (from, to, intent, protocol, evidence) => {
    if (!from || !to || from === to || !evidence?.length) return
    flows.push({ from, to, intent, protocol, evidence: evidence.slice(0, SPEC_LIMITS.evidencePerFlow), weight: evidence.weight || 1 })
  }

  // containers and stores (L2)
  const ctrKey = new Map()
  const fileOwner = new Map()
  for (const c of [...containers].sort((a, b) => order(a) - order(b) || (a.name < b.name ? -1 : 1))) {
    const key = c.kind === 'store' ? keys.store(repo, c.name) : keys.container(repo, c.name)
    ctrKey.set(c, key)
    for (const f of c.files) fileOwner.set(f, key)
    elements.push({ key, kind: c.kind === 'store' ? 'store' : 'container', name: c.name, purpose: c.purpose, tech: c.tech || '', role: c.role, parent: sys, owns: c.files.length ? globsFor(c.files, all) : c.owns || [], files: c.files.length, tags: sortStr(new Set([...(c.tags || []), ...(c.shared?.length ? ['has-shared'] : [])])), ...(c.service && { service: c.service }) })
  }
  // components (L3) for code containers big enough
  const components = {}
  const weightOf = (a, b) => {
    const bs = new Set(b)
    let w = 0
    for (const f of a) {
      for (const t of outEdges.get(f) || []) if (bs.has(t)) w += 1
      for (const t of inEdges.get(f) || []) if (bs.has(t)) w += 1
    }
    return w
  }
  for (const c of containers) {
    // the agent's parts of this container (config.components, architect.mjs: checked to own each of its
    // files exactly once), with their names, purposes and the keys they keep
    const given = config.components?.[ctrKey.get(c)]
    if (given?.length) {
      const parent = ctrKey.get(c)
      const list = []
      for (const g of given) {
        const key = g.key || keys.component(repo, slug(c.name), g.name)
        for (const f of g.files) fileOwner.set(f, key)
        elements.push({ key, kind: 'component', name: g.name, parent, role: g.role || componentRole({ dirs: [...new Set(g.files.map(dirname))] }, ev), purpose: g.purpose, tech: c.tech || '', owns: globsFor(g.files, all), files: g.files.length, tags: g.files.some((f) => (c.shared || []).includes(f)) ? ['shared'] : [] })
        list.push(key)
      }
      components[parent] = list
      continue
    }
    const libraryPart = c.tags?.includes('library-part')
    if (c.kind !== 'code' || c.files.length < (libraryPart ? SPEC_LIMITS.componentsMin * 2 : MIN_COMPONENT_FILES)) continue
    let groups = componentGroups(c.files, weightOf)
    // a library's part in one flat folder splits by the imports between its files (fileClusters), so its
    // Containers box drills down like any other (DOGFOOD 2026-12-06: the engine said 6 parts, none drilled)
    if (groups.length < SPEC_LIMITS.componentsMin && libraryPart) groups = fileClusters(c.files, weightOf)
    if (groups.length < SPEC_LIMITS.componentsMin) continue
    const sizes = new Map()
    for (const g of groups) for (const f of g.files) inc(sizes, dirname(f))
    const dirSize = new Map()
    for (const g of groups) for (const d of g.dirs) dirSize.set(d, g.files.filter((f) => under(f, d)).length)
    const taken = new Set([c.name.toLowerCase()])
    const parent = ctrKey.get(c)
    const shared = new Set(c.shared || [])
    const list = []
    for (const g of [...groups].sort((a, b) => b.files.length - a.files.length || (a.dirs[0] < b.dirs[0] ? -1 : 1))) {
      const name = g.name && !taken.has(g.name.toLowerCase()) ? (taken.add(g.name.toLowerCase()), g.name) : nameGroup(g, dirSize, taken, c.name)
      const key = keys.component(repo, slug(c.name), name)
      for (const f of g.files) fileOwner.set(f, key)
      const readme = sortStr(g.dirs).map((d) => (ev.readmes || {})[d]).find(Boolean)
      const methods = Object.entries(ev.meteor?.methods || {}).filter(([, v]) => v.files.some((f) => g.files.includes(f))).map(([k]) => k)
      elements.push({
        key, kind: 'component', name, parent, role: componentRole(g, ev),
        purpose: firstSentence(readme?.excerpt) || (methods.length ? `Methods for ${listWords(methods.slice(0, 4))}${methods.length > 4 ? ' and more' : ''}.` : g.name ? clusterPurpose(g) : `Code in ${listWords(sortStr(g.dirs).slice(0, 2))}${g.dirs.length > 2 ? ' and more' : ''}.`),
        tech: c.tech || '', owns: globsFor(g.files, all), files: g.files.length,
        tags: g.files.some((f) => shared.has(f)) ? ['shared'] : [],
      })
      list.push(key)
    }
    components[parent] = list
  }

  // imports between components (and containers without components): the finest flows
  const pair = new Map()
  for (const e of model.fileEdges || []) {
    const a = fileOwner.get(e.from)
    const b = fileOwner.get(e.to)
    if (!a || !b || a === b) continue
    const k = `${a}\n${b}`
    const p = pair.get(k) || pair.set(k, { n: 0, ref: `${e.from} -> ${e.to}` }).get(k)
    p.n += 1
    if (`${e.from} -> ${e.to}` < p.ref) p.ref = `${e.from} -> ${e.to}`
  }
  for (const [k, p] of [...pair].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    const [a, b] = k.split('\n')
    flow(a, b, 'uses', 'import', Object.assign([{ kind: 'import', ref: p.ref }], { weight: p.n }))
  }
  // imports of a whole package or folder (import '@acme/ledger', '../ledger/src') name a folder, not a
  // file, so they are no file edge: the module edges carry them, between the containers that hold the two
  // modules (most of their files), when no import between those containers' parts already shows it
  const containerOfKey = (k) => (k && k.startsWith('cmp:') ? elements.find((e) => e.key === k)?.parent ?? null : k)
  const holder = (mod) => {
    const n = new Map()
    for (const f of mod?.files || []) {
      const c = containerOfKey(fileOwner.get(f))
      if (c) n.set(c, (n.get(c) || 0) + 1)
    }
    return [...n].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0]?.[0] ?? null
  }
  const modByKey = new Map((model.modules || []).map((m) => [m.key, m]))
  const shownPairs = new Set(flows.map((f) => `${containerOfKey(f.from)}\n${containerOfKey(f.to)}`))
  const byPackage = new Map()
  for (const e of model.moduleEdges || []) {
    const a = holder(modByKey.get(e.from))
    const b = holder(modByKey.get(e.to))
    if (!a || !b || a === b || shownPairs.has(`${a}\n${b}`)) continue
    const k = `${a}\n${b}`
    const ref = `${modByKey.get(e.from).path} -> ${modByKey.get(e.to).path}`
    const p = byPackage.get(k) || byPackage.set(k, { n: 0, ref }).get(k)
    p.n += e.weight || 1
    if (ref < p.ref) p.ref = ref
  }
  for (const [k, p] of [...byPackage].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    const [a, b] = k.split('\n')
    flow(a, b, 'uses', 'import', Object.assign([{ kind: 'import', ref: p.ref }], { weight: p.n }))
  }

  // people
  const browser = containers.find((c) => c.side === 'client')
  const proxy = containers.find((c) => c.role === 'gateway')
  const server = containers.find((c) => c.side === 'server') || containers.find((c) => c.kind === 'code' && !c.tags?.includes('shipped'))
  const mcp = containers.find((c) => c.tags?.includes('mcp'))
  const cli = containers.find((c) => c.tags?.includes('cli'))
  const people = []
  if (browser || proxy) people.push({ key: keys.person('users'), name: 'Users', purpose: 'People who use it in the browser.' })
  if (mcp || Object.keys(ev.meteor?.http || {}).some((h) => /^\/api\b/.test(h))) people.push({ key: keys.person('outside agents'), name: 'Outside agents', purpose: 'Agents and tools that use it through MCP or its API.' })
  if (cli) people.push({ key: keys.person('admins'), name: 'Admins', purpose: 'People who install and run it.' })
  // a library's developers, who import it (its way in: the part holding its source entry, else the most used part)
  const parts = containers.filter((c) => c.tags?.includes('library-part'))
  if (lib && parts.length) {
    const entryFile = all.find((f) => /^(src\/|lib\/)?index\.[cm]?[jt]sx?$/.test(f) && parts.some((c) => c.files.includes(f)))
    const usedBy = (c) => (model.fileEdges || []).filter((e) => c.files.includes(e.to) && !c.files.includes(e.from)).length
    const entryPart = (entryFile && parts.find((c) => c.files.includes(entryFile))) || [...parts].sort((a, b) => usedBy(b) - usedBy(a) || (a.name < b.name ? -1 : 1))[0]
    people.push({ key: keys.person('developers'), name: 'Developers', purpose: lib.cli ? 'People who install and run it.' : 'People who build on it from their own code.' })
    flow(keys.person('developers'), ctrKey.get(entryPart), lib.cli ? 'runs it' : 'import it', lib.private ? 'import' : 'npm', [{ kind: 'entry', ref: `package.json ${entryFile || (rootPkg.entries[0]?.path ?? rootPkg.name)}` }])
  }
  // a docs site's readers, a plugin's users, and the lines between its parts
  const contentKey = new Map(containers.filter((c) => c.kind === 'content').map((c) => [c.id, ctrKey.get(c)]))
  for (const p of content.people) {
    const key = keys.person(p.name)
    contentKey.set(p.id, key)
    people.push({ key, name: p.name, purpose: p.purpose })
  }
  for (const p of people) elements.push({ ...p, kind: 'person', tech: '', role: 'actor', parent: null, owns: [], files: 0, tags: [] })
  const entry = proxy || browser || server
  if (people[0]?.key === keys.person('users') && entry) flow(keys.person('users'), ctrKey.get(entry), 'works in the browser', 'HTTPS', proxy ? [{ kind: 'compose', ref: `${proxy.service} ports ${(proxy.ports || []).join(', ') || 'open'}` }] : [{ kind: 'entry', ref: browser ? 'meteor client main module' : 'server' }])
  if (proxy && browser && !(proxy.refs || []).length) flow(ctrKey.get(proxy), ctrKey.get(server), 'routes pages and methods', 'HTTPS', [{ kind: 'compose', ref: proxy.service }])
  if (mcp) flow(keys.person('outside agents'), ctrKey.get(mcp), 'calls tools', 'MCP', [{ kind: 'entry', ref: sortStr(mcp.packages.flatMap((p) => p.entries.filter((e) => e.kind === 'bin').map((e) => e.path)))[0] || mcp.packages[0].dir }])
  else if (people.some((p) => p.key === keys.person('outside agents')) && server) flow(keys.person('outside agents'), ctrKey.get(server), 'reads and edits through the API', 'HTTPS', [{ kind: 'route', ref: sortStr(Object.keys(ev.meteor.http)).find((h) => /^\/api\b/.test(h)) }])
  if (cli) flow(keys.person('admins'), ctrKey.get(cli), 'installs and upgrades', 'shell', [{ kind: 'entry', ref: sortStr(cli.packages.flatMap((p) => p.entries.filter((e) => e.kind === 'bin').map((e) => e.path)))[0] }])
  // the browser app calls the server's methods (DDP), when the app has any
  if (browser && server && server.side === 'server') {
    const named = Object.keys(ev.meteor?.methods || {}).length + Object.keys(ev.meteor?.publications || {}).length
    if (named) flow(ctrKey.get(browser), ctrKey.get(server), 'calls methods and subscribes', 'DDP', [{ kind: 'route', ref: `${Object.keys(ev.meteor.methods).length} method areas, ${Object.keys(ev.meteor.publications || {}).length} publication areas` }])
  }
  // compose references between deploy units
  const bySvc = new Map(containers.filter((c) => c.service).flatMap((c) => [c.service, ...(c.aliases || [])].map((n) => [n, c])))
  for (const c of containers) {
    for (const r of c.refs || []) {
      const t = bySvc.get(r)
      if (!t || t.tags?.includes('job')) continue
      const intent = t.kind === 'store' ? (c.tags?.includes('job') ? 'sets up' : 'reads and writes') : t.side === 'server' || t.role === 'service' ? 'routes requests to' : 'connects to'
      flow(ctrKey.get(c), ctrKey.get(t), intent, t.kind === 'store' ? protocolOfStore(t) : 'HTTPS', [{ kind: 'compose', ref: `${c.service} -> ${r}` }])
    }
  }
  // shipped packages that call the product's own address
  const own = String(repo).split('/').pop().toLowerCase().replace(/[^a-z0-9]/g, '')
  for (const c of containers.filter((x) => x.tags?.includes('shipped') && !x.tags.includes('cli'))) {
    if (!server) break
    flow(ctrKey.get(c), ctrKey.get(server), 'calls the API', 'HTTPS', ownKeyEvidence(c, ev, own))
  }

  // outside systems: vendors with real evidence, by category, at most five boxes
  const vendors = [...(ev.vendors || [])].sort((a, b) => (a.id < b.id ? -1 : 1)).filter(drawnVendor)
  const cats = new Map()
  for (const v of vendors) (cats.get(v.category) || cats.set(v.category, []).get(v.category)).push(v)
  const ranked = [...cats].map(([cat, list]) => ({ cat, list: list.sort((a, b) => strength(b) - strength(a) || (a.id < b.id ? -1 : 1)), score: list.reduce((n, v) => n + strength(v), 0) }))
    .sort((a, b) => b.score - a.score || CATEGORY_ORDER.indexOf(a.cat) - CATEGORY_ORDER.indexOf(b.cat))
  const shown = ranked.slice(0, EXTERNAL_BOXES - (ranked.length > EXTERNAL_BOXES ? 1 : 0))
  const others = ranked.slice(shown.length)
  const externalOf = new Map()
  const extList = []
  for (const { cat, list } of shown) {
    const single = list.length === 1
    const key = single ? keys.external(list[0].id) : keys.external(cat)
    const look = VENDOR_CATEGORIES[cat]
    elements.push({ key, kind: 'external', name: single ? list[0].name : look.name, purpose: single ? `${humanize(INTENTS[cat])} for it.`.replace(/^./, (x) => x.toUpperCase()) : `${listWords(list.map((v) => v.name))}.`, tech: '', role: single ? roleForVendor(list[0]) : look.role, parent: null, owns: [], files: 0, tags: [cat], vendors: list.map((v) => v.id), ...(single && { drawing: vendorDrawing(vendorById(list[0].id)) }) })
    for (const v of list) externalOf.set(v.id, key)
    extList.push(key)
  }
  if (others.length) {
    const list = others.flatMap((o) => o.list)
    const key = keys.external('other services')
    elements.push({ key, kind: 'external', name: 'Other services', purpose: `${listWords(list.map((v) => v.name))}.`, tech: '', role: 'external', parent: null, owns: [], files: 0, tags: others.map((o) => o.cat), vendors: list.map((v) => v.id) })
    for (const v of list) externalOf.set(v.id, key)
    extList.push(key)
  }
  // who calls each vendor: the owner of each file that shows it (component or container)
  const vendorFlows = new Map()
  for (const v of vendors) {
    const to = externalOf.get(v.id)
    for (const u of v.uses || []) {
      const from = fileOwner.get(u.file)
      if (!from) continue
      const k = `${from}\n${to}`
      const p = vendorFlows.get(k) || vendorFlows.set(k, { refs: new Set(), cats: new Set() }).get(k)
      p.cats.add(v.category)
      p.refs.add(`${u.kind}:${u.ref}`)
    }
  }
  for (const [k, p] of [...vendorFlows].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    const [from, to] = k.split('\n')
    const refs = sortStr(p.refs).map((r) => ({ kind: r.slice(0, r.indexOf(':')), ref: r.slice(r.indexOf(':') + 1) }))
    flow(from, to, p.cats.size === 1 ? INTENTS[[...p.cats][0]] || 'uses' : 'uses', 'HTTPS', refs)
  }
  // compose env keys that name a vendor, on a deploy unit with no code here
  for (const c of containers.filter((x) => x.kind === 'infra' && x.envKeys?.length)) {
    for (const k of c.envKeys) {
      const v = vendorFor({ env: k })
      if (v && externalOf.has(v.id)) flow(ctrKey.get(c), externalOf.get(v.id), INTENTS[v.category] || 'uses', 'HTTPS', [{ kind: 'env', ref: k }])
    }
  }

  // the MCP servers a plugin connects to, and the lines between a docs site's or a plugin's parts
  for (const x of content.externals) {
    const key = keys.external(x.id)
    contentKey.set(x.id, key)
    elements.push({ key, kind: 'external', name: x.name, purpose: x.purpose, tech: 'MCP', role: 'external', parent: null, owns: [], files: 0, tags: ['mcp'] })
    extList.push(key)
  }
  for (const f of content.flows) flow(contentKey.get(f.from), contentKey.get(f.to), f.intent, f.protocol, f.evidence)

  // names and purposes the agent (or a person) gave, by key: the keys stay
  for (const e of elements) {
    const named = config.names?.[e.key]
    if (named?.name) e.name = named.name
    if (named?.purpose) e.purpose = named.purpose
  }

  // views
  const contextView = [...people.map((p) => p.key), sys, ...extList].slice(0, SPEC_LIMITS.context)
  const containerView = containers.map((c) => ctrKey.get(c))
  const spec = {
    version: SPEC_VERSION,
    repo,
    sha: model.sha ?? null,
    source: 'rules',
    elements: sortElements(elements),
    flows: dedupeFlows(flows),
    views: { context: contextView, containers: sortStr(containerView).sort((a, b) => elementOrder(elements, a) - elementOrder(elements, b)), components },
    notDrawn: { files: notDrawnFiles.length, globs: notDrawnFiles.length ? globsFor(notDrawnFiles, all) : [], patterns: tooling },
    legend: [
      // (no count in the words: a tooling file added changes no slate; notDrawn.files keeps it)
      ...(notDrawnFiles.length ? ['Not drawn: tooling, test support, build files and assets.'] : []),
      ...((ev.vendors || []).length > vendors.length ? [`Seen once and not drawn: ${listWords((ev.vendors || []).filter((v) => !drawnVendor(v)).map((v) => v.name))}.`] : []),
    ],
  }
  return spec
}

const order = (c) => (c.role === 'gateway' ? 0 : c.side === 'client' ? 1 : c.side === 'server' ? 2 : c.kind === 'code' && !c.tags?.includes('shipped') ? 3 : c.kind === 'infra' && !c.tags?.includes('job') && !c.tags?.includes('bundled') ? 4 : c.kind === 'store' ? 5 : c.tags?.includes('job') ? 6 : c.tags?.includes('bundled') ? 7 : 8)
const KIND_ORDER = { person: 0, system: 1, container: 2, store: 3, component: 4, external: 5 }
function sortElements(list) {
  const index = new Map(list.map((e, i) => [e.key, i]))
  return [...list].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || index.get(a.key) - index.get(b.key))
}
const elementOrder = (elements, key) => elements.findIndex((e) => e.key === key)
function dedupeFlows(flows) {
  const m = new Map()
  for (const f of flows) {
    const k = `${f.from}\n${f.to}\n${f.intent}`
    const known = m.get(k)
    if (!known) m.set(k, { ...f, evidence: [...f.evidence] })
    else {
      known.weight += f.weight
      for (const e of f.evidence) if (known.evidence.length < SPEC_LIMITS.evidencePerFlow && !known.evidence.some((x) => x.kind === e.kind && x.ref === e.ref)) known.evidence.push(e)
    }
  }
  return [...m.values()].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : a.to > b.to ? 1 : a.intent < b.intent ? -1 : 1))
}
const protocolOfStore = (t) => (/mongo/i.test(t.tech) ? 'MongoDB' : /postgres|mysql|maria/i.test(t.tech) ? 'SQL' : /redis|valkey/i.test(t.tech) ? 'Redis' : 'TCP')
const roleForVendor = (v) => (v.category === 'monitoring' || v.category === 'analytics' ? 'observability' : v.category === 'auth' ? 'auth' : v.category === 'data' ? 'database' : 'external')
function componentRole(g, ev) {
  const names = g.dirs.join(' ').toLowerCase()
  if (/\b(sso|oauth|auth|passkeys?|scim|login|accounts?)\b/.test(names)) return 'auth'
  if (/\b(ui|pages|components|client)\b/.test(names)) return 'frontend'
  if (/\b(jobs?|workers?|queue|cron|recipes)\b/.test(names)) return 'worker'
  if (Object.keys(ev.meteor?.collections || {}).length && /\b(db|data|store|storage|collections?)\b/.test(names)) return 'database'
  return 'service'
}
// the env keys a shipped package reads that name the product itself (SLATEBOX_URL, SLATEBOX_TOKEN):
// it is a client of the product's own API
function ownKeyEvidence(c, ev, own) {
  if (!own) return []
  const mine = new Set(c.files)
  return Object.entries(ev.env || {}).sort((a, b) => (a[0] < b[0] ? -1 : 1)).filter(([k, files]) => k.toLowerCase().replace(/_/g, '').includes(own) && files.some((f) => mine.has(f))).map(([k]) => ({ kind: 'env', ref: k }))
}
const firstSentence = (text) => {
  const t = String(text || '').trim()
  if (!t) return ''
  const m = t.match(/^(.{20,200}?[.!?])(\s|$)/)
  return (m ? m[1] : t.slice(0, 197).replace(/\s+\S*$/, '') + '…').slice(0, 200)
}
const listWords = (list) => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`)

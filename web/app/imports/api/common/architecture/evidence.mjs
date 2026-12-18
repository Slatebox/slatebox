// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A repository's evidence: every file's facts (names only) gathered into what an architecture is built
// from. Deploy units (compose services with their images, builds, env key names and ports; Dockerfiles'
// stages and start commands), packages and where they start (main, bin, start, Meteor main modules),
// Meteor methods (by prefix), publications and collections, environment key names, outside vendors
// (vendor-catalog.mjs: from SDK packages, env key stems and hosts, each with the names that show it)
// and READMEs' first words (only when readDocs is on), docs pages (titles and the pages they link to),
// docs-site configs and agent plugin manifests. Deterministic: sorted, capped, no values.
import { vendorById, vendorFor } from './vendor-catalog.mjs'
import { dirname } from './extract/paths.mjs'

export const EVIDENCE_LIMITS = Object.freeze({ filesPerName: 40, refsPerVendor: 12, usesPerVendor: 200, pages: 2000 })

const sorted = (list) => [...list].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
const add = (map, key, value) => (map.get(key) || map.set(key, new Set()).get(key)).add(value)
const capped = (set) => sorted(set).slice(0, EVIDENCE_LIMITS.filesPerName)
// "slates.create" and "slates/create" -> "slates"
const prefixOf = (name) => name.split(/[./]/)[0]

/** facts: { [path]: facts }; context: readContext. → evidence (JSON, names only) */
export function collectEvidence(facts, context = {}) {
  const paths = sorted(Object.keys(facts))
  const services = []
  const dockerfiles = []
  const packages = []
  const methods = new Map()
  const publications = new Map()
  const collections = new Map()
  const http = new Map()
  const env = new Map()
  const vendorRefs = new Map()
  const vendorFiles = new Map()
  const readmes = {}
  const pages = []
  const sites = []
  const plugins = []
  const cite = (vendor, kind, ref, file) => {
    if (!vendor) return
    add(vendorRefs, vendor.id, `${kind}:${ref}`)
    if (file) add(vendorFiles, vendor.id, `${file}\n${kind}:${ref}`)
  }
  for (const p of paths) {
    const f = facts[p] || {}
    for (const s of f.services || []) {
      if (s.source !== 'compose') continue
      services.push({ name: s.name, file: p, kind: s.kind, image: s.image ?? null, build: s.build ?? null, ...(s.oneOff && { oneOff: true }), envKeys: s.envKeys || [], ports: s.ports || [], profiles: s.profiles || [], refs: (s.refs || []).map((r) => r.to).sort() })
      for (const k of s.envKeys || []) {
        add(env, k, p)
        cite(vendorFor({ env: k }), 'env', k, p)
      }
    }
    if (f.dockerfile) dockerfiles.push({ ...f.dockerfile, file: p })
    // (a Java file's package is the name it declares, a string: no manifest)
    if (f.package && typeof f.package === 'object') packages.push({ ...f.package, file: p, sdks: f.sdks || [] })
    for (const pkg of f.sdks || []) cite(vendorFor({ pkg }), 'sdk', pkg, p)
    if (f.meteor) {
      for (const m of f.meteor.methods || []) add(methods, prefixOf(m), p)
      for (const m of f.meteor.publications || []) add(publications, prefixOf(m), p)
      for (const c of f.meteor.collections || []) add(collections, c, p)
      for (const h of f.meteor.http || []) add(http, h, p)
    }
    for (const k of f.env || []) {
      add(env, k, p)
      cite(vendorFor({ env: k }), 'env', k, p)
    }
    for (const h of f.hosts || []) cite(vendorFor({ host: h }), 'host', h, p)
    // imports of an outside package that names a vendor (the SDK in code, not only in package.json)
    if (f.lang) for (const spec of f.imports || []) {
      if (spec.startsWith('.') || spec.startsWith('/')) continue
      const pkg = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]
      cite(vendorFor({ pkg }), 'sdk', pkg, p)
    }
    if (f.readme) readmes[dirname(p)] = f.readme
    // docs pages (title, links), docs-site configs and plugin manifests (extract/pages.mjs, manifests.mjs)
    if (f.page && pages.length < EVIDENCE_LIMITS.pages) pages.push({ path: p, ...f.page })
    if (f.site) sites.push({ file: p, ...f.site })
    if (f.plugin) plugins.push({ file: p, ...f.plugin })
  }
  const counted = (map) => Object.fromEntries(sorted(map.keys()).map((k) => [k, { files: capped(map.get(k)), count: map.get(k).size }]))
  const vendors = sorted(vendorRefs.keys()).map((id) => {
    const known = [...vendorRefs.get(id)]
    const entry = vendorById(id)
    return {
      id,
      name: entry.name,
      category: entry.category,
      evidence: sorted(known).slice(0, EVIDENCE_LIMITS.refsPerVendor).map((r) => ({ kind: r.slice(0, r.indexOf(':')), ref: r.slice(r.indexOf(':') + 1) })),
      // where it shows, file by file: { file, kind, ref } (what each part of the code uses it for)
      uses: sorted(vendorFiles.get(id) || new Set()).slice(0, EVIDENCE_LIMITS.usesPerVendor).map((x) => {
        const [file, r] = x.split('\n')
        return { file, kind: r.slice(0, r.indexOf(':')), ref: r.slice(r.indexOf(':') + 1) }
      }),
      files: sorted(new Set([...(vendorFiles.get(id) || [])].map((x) => x.split('\n')[0]))).slice(0, EVIDENCE_LIMITS.usesPerVendor),
    }
  })
  return {
    services: services.sort((a, b) => (a.file + a.name < b.file + b.name ? -1 : 1)),
    dockerfiles,
    packages,
    workspaces: (context.packages || []).map((p) => ({ name: p.name, dir: p.dir })),
    meteor: { methods: counted(methods), publications: counted(publications), collections: counted(collections), http: counted(http) },
    env: Object.fromEntries(sorted(env.keys()).map((k) => [k, capped(env.get(k))])),
    vendors,
    readmes,
    pages,
    sites,
    plugins,
  }
}

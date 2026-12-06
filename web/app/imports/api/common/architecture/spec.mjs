// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The architecture spec: one tree per product that the Living architecture slates, SPEC.md and the
// diagram files are all drawn from (owner 2026-12-01: "high level specs users can look at to
// understand systems", nested top to bottom). Elements are people, the system, outside systems,
// containers (things that run or ship), components (the parts of a container's code) and stores.
// Each has a stable key, a short name, one sentence of purpose, its technology, the role it is drawn
// as (roles.mjs), the folders it owns and its parent. Every flow between two elements carries what it
// is for, how it travels and the evidence that shows it (an import, a compose reference, a route, a
// collection, an SDK, an env key name), so nothing on a slate is invented. Views name the boxes of
// each level: System context (at most 9), Containers (at most 12), Components (5 to 12 per code
// container). Pure: JSON in, JSON out.
import { matchAny } from './glob.mjs'

// 2: a library's flat parts split into components (rules.mjs fileClusters): kept specs are rebuilt once
// 3: generated names in US spelling, agents for AI, sentence case (label-words.mjs): kept specs are rebuilt once
export const SPEC_VERSION = 3
export const KINDS = Object.freeze(['person', 'system', 'external', 'container', 'component', 'store'])
export const EVIDENCE_KINDS = Object.freeze(['import', 'compose', 'route', 'collection', 'sdk', 'env', 'host', 'endpoint', 'entry', 'dockerfile', 'link', 'manifest'])
// containers: the parts on Containers (L2); its outside systems are one "Outside services" box there
// (owner 2026-12-01: up to 12 parts + people + one outside box; the details stay on System context)
export const SPEC_LIMITS = Object.freeze({ context: 9, containers: 12, outsideOnContainers: 1, componentsMin: 5, componentsMax: 12, nameWords: 4, purposeChars: 200, evidencePerFlow: 3 })

/** A key's last part from any name: lowercase words joined by dashes. */
export const slug = (text) => String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x'

export const keys = Object.freeze({
  person: (name) => `person:${slug(name)}`,
  system: (repo) => `sys:${repo}`,
  external: (id) => `ext:${slug(id)}`,
  container: (repo, name) => `ctr:${repo}:${slug(name)}`,
  component: (repo, container, name) => `cmp:${repo}:${slug(container)}:${slug(name)}`,
  store: (repo, name) => `store:${repo}:${slug(name)}`,
})

// A name is a name, not a file: no extension, no slash.
const FILE_LIKE = /\.(?:[cm]?[jt]sx?|json|ya?ml|py|go|rb|rs|java|kt|md|html?|css|sh)$|\//i

/** Whether a name reads as a file name (a box must never be named after one file). */
export const fileLike = (name) => FILE_LIKE.test(String(name || '').trim())

/** The files an element owns, from its owns globs (dir/** or exact paths). */
export function ownsFile(element, file) {
  return (element.owns || []).some((g) => (g.endsWith('/**') ? file.startsWith(`${g.slice(0, -3)}/`) : g.includes('*') ? matchAny([g], file) : g === file))
}

/**
 * The problems with a spec, as sentences ([] when there are none). files: every code file of the
 * repository (when given, each must be owned by exactly one element, or listed as not drawn).
 */
export function validateSpec(spec, { files = null } = {}) {
  const errors = []
  if (!spec || spec.version !== SPEC_VERSION) return [`The spec has no version ${SPEC_VERSION}.`]
  const byKey = new Map()
  for (const e of spec.elements || []) {
    if (byKey.has(e.key)) errors.push(`Two elements have the key ${e.key}.`)
    byKey.set(e.key, e)
    if (!KINDS.includes(e.kind)) errors.push(`${e.key} has no known kind.`)
    const words = String(e.name || '').trim().split(/\s+/).filter(Boolean)
    if (!words.length || words.length > SPEC_LIMITS.nameWords) errors.push(`${e.key}: "${e.name}" is not a name of 1 to ${SPEC_LIMITS.nameWords} words.`)
    if (fileLike(e.name)) errors.push(`${e.key}: "${e.name}" is named after a file.`)
    if (String(e.purpose || '').length > SPEC_LIMITS.purposeChars) errors.push(`${e.key}: its purpose is longer than one sentence.`)
  }
  for (const e of spec.elements || []) if (e.parent && !byKey.has(e.parent)) errors.push(`${e.key}: its parent ${e.parent} is not in the spec.`)
  for (const f of spec.flows || []) {
    if (!byKey.has(f.from) || !byKey.has(f.to)) errors.push(`A flow ${f.from} -> ${f.to} names an element not in the spec.`)
    if (!f.evidence?.length) errors.push(`The flow ${f.from} -> ${f.to} has no evidence.`)
    for (const ev of f.evidence || []) if (!EVIDENCE_KINDS.includes(ev.kind)) errors.push(`The flow ${f.from} -> ${f.to} has evidence of no known kind.`)
  }
  const views = spec.views || {}
  if ((views.context || []).length > SPEC_LIMITS.context) errors.push(`System context has ${views.context.length} boxes (at most ${SPEC_LIMITS.context}).`)
  if ((views.containers || []).length > SPEC_LIMITS.containers) errors.push(`Containers has ${views.containers.length} boxes (at most ${SPEC_LIMITS.containers}).`)
  for (const [ctr, list] of Object.entries(views.components || {}))
    if (list.length < SPEC_LIMITS.componentsMin || list.length > SPEC_LIMITS.componentsMax) errors.push(`${ctr} has ${list.length} components (${SPEC_LIMITS.componentsMin} to ${SPEC_LIMITS.componentsMax}).`)
  for (const list of [views.context, views.containers, ...Object.values(views.components || {})]) for (const k of list || []) if (!byKey.has(k)) errors.push(`A view names ${k}, not in the spec.`)
  if (files) {
    // owners: the components, and the containers that have none
    const parents = new Set((spec.elements || []).filter((e) => e.kind === 'component').map((e) => e.parent))
    const owners = (spec.elements || []).filter((e) => e.owns?.length && (e.kind === 'component' || (e.kind === 'container' && !parents.has(e.key))))
    const notDrawn = { owns: spec.notDrawn?.globs || [] }
    for (const file of files) {
      const n = owners.filter((o) => ownsFile(o, file)).length + (ownsFile(notDrawn, file) ? 1 : 0)
      if (n !== 1) errors.push(`${file} is owned ${n} times.`)
      if (errors.length > 50) break
    }
  }
  return errors
}

/** One element by key, or null. */
export const elementOf = (spec, key) => (spec.elements || []).find((e) => e.key === key) ?? null
/** An element's children, in spec order. */
export const childrenOf = (spec, key) => (spec.elements || []).filter((e) => e.parent === key)

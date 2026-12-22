// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The architect (Living architecture redesign S7): the agent writes the spec's words and parts, the
// code's evidence keeps it honest. One call for the system (names and purposes of the people, the
// system, its containers, stores and outside systems), then one per code container over 40 files
// (its 5 to 12 parts, each a name, a purpose and the folders it owns), at most 8 calls a run. It
// reads names only: folder and file names, README excerpts, deploy and SDK names. Never code.
//   checked  every glob must match files of that container; each file is owned once (a file two
//            globs match goes to the more specific one; one none matches, to the part owning most of
//            its nearest folder); 5 to 12 parts; names of 1 to 4 words, never a file's name
//   repair   one more call with the problems listed; still wrong, that container keeps its rules
//            parts and the run is partial, with a line in the legend
//   flows    never from the agent: rules.mjs derives every line from the evidence, for the agent's
//            parts as for its own
//   calm     cached by the structure (containers and their folders, vendors, container lines): the
//            same structure makes no call; a little drift (new files, at most 15% of a container
//            unplaced) keeps the agent's parts, the files placed by the same rules
//   sticky   a new part that shares at least 60% of its files with an earlier one keeps its key and name
//   people   a name a person typed on a slate is a fixed fact: it wins, and the agent is told it
// Cost (owner 2026-12-01): the free agent allowance first (meter feature 'architecture'), then the
// person's credits or their own key; with none left (ctx.ai.claim() says no), the deterministic spec
// is drawn, with no agent.
// Ledger rows: architect:<repo> { hash, components: { ctrKey: [{ key, name, purpose, globs }] },
// names: { key: { name, purpose } }, drawn: { key: [names] } }, overrides:<repo> { names: { key: name } }.
import { matchAny } from '/imports/api/common/architecture/glob.mjs'
import { rulesSpec } from '/imports/api/common/architecture/rules.mjs'
import { tidyConcepts, tidySpec } from '/imports/api/common/architecture/label-words.mjs'
import { fileLike, ownsFile, SPEC_LIMITS } from '/imports/api/common/architecture/spec.mjs'
import { conceptMaterial, conceptsHash, goodConceptName, MODULE_LIMITS, partConcepts } from './modules.mjs'

// maxOut: the recipe meter's own cap (metering.mjs AI_CALL_LIMITS). A reasoning model spends most of it thinking
// before it answers: at 2500 muse-ember (its default effort) ran out on 24 of 27 architect calls without an answer
// (2026-12-02 comparison); a model that does not reason uses only what it needs.
export const ARCHITECT_LIMITS = Object.freeze({ calls: 8, containerFiles: 40, folders: 80, sample: 6, readme: 1500, overlap: 0.6, drift: 0.15, maxIn: 12000, maxOut: 4000 })
const NAME = { type: 'string', minLength: 1, maxLength: 40 }
const PURPOSE = { type: 'string', minLength: 1, maxLength: 200 }
export const SYSTEM_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['elements'],
  properties: {
    elements: { type: 'array', maxItems: 40, items: { type: 'object', additionalProperties: false, required: ['key', 'name', 'purpose'], properties: { key: { type: 'string', maxLength: 200 }, name: NAME, purpose: PURPOSE } } },
  },
})
export const CONTAINER_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['components'],
  properties: {
    components: {
      type: 'array', minItems: SPEC_LIMITS.componentsMin, maxItems: SPEC_LIMITS.componentsMax,
      items: { type: 'object', additionalProperties: false, required: ['name', 'purpose', 'globs'], properties: { name: NAME, purpose: PURPOSE, globs: { type: 'array', minItems: 1, maxItems: 16, items: { type: 'string', minLength: 1, maxLength: 200 } } } },
    },
  },
})

// a short, stable hash (FNV-1a, two lanes) of a value's JSON
const sha = (value) => {
  let a = 0x811c9dc5
  let b = 0x01000193
  for (const ch of JSON.stringify(value)) {
    a = Math.imul(a ^ ch.charCodeAt(0), 0x01000193) >>> 0
    b = Math.imul(b ^ ch.charCodeAt(0), 0x811c9dc5) >>> 0
  }
  return `${a.toString(16)}${b.toString(16)}`
}
const dirOf = (f) => f.split('/').slice(0, -1).join('/')
const cut = (text, n) => String(text || '').slice(0, n)
const words = (name) => String(name || '').trim().split(/\s+/).filter(Boolean)
const goodName = (name) => words(name).length >= 1 && words(name).length <= SPEC_LIMITS.nameWords && !fileLike(name)

/** The files a container owns now (from the rules spec's globs), all repository files given. */
const filesOf = (el, all) => all.filter((f) => ownsFile(el, f))

/**
 * The structure the architect's answer depends on: each container (key) and the folders (two below
 * its common root) its files are in, the outside systems, and the lines between containers. A new
 * file in a known folder changes nothing here.
 */
export function structureHash(spec, all, { overrides = {}, promptVersion = 1 } = {}) {
  const containers = spec.elements.filter((e) => e.kind === 'container' || e.kind === 'store').map((c) => [c.key, [...new Set(filesOf(c, all).map((f) => dirOf(f).split('/').slice(0, 4).join('/')))].sort()])
  const externals = spec.elements.filter((e) => e.kind === 'external' || e.kind === 'person').map((e) => e.key)
  const parentOf = new Map(spec.elements.map((e) => [e.key, e.parent]))
  const top = (k) => (spec.elements.find((e) => e.key === k)?.kind === 'component' ? parentOf.get(k) : k)
  const lines = [...new Set(spec.flows.map((f) => `${top(f.from)}>${top(f.to)}`))].sort()
  return sha({ containers, externals, lines, overrides, promptVersion })
}

/**
 * Each of a container's files to one part, from the parts' globs: the most specific glob wins (the
 * longest literal start), and a file no glob names joins the part owning most files of its nearest
 * folder. → { owners: Map(file → index), problems: [sentences], unplaced: n }
 */
export function placeFiles(parts, files) {
  const problems = []
  const literal = (g) => g.split('*')[0].length
  const owners = new Map()
  parts.forEach((p, i) => {
    for (const g of p.globs || []) {
      const hits = files.filter((f) => matchAny([g], f) || f === g || f.startsWith(`${g.replace(/\/+$/, '')}/`))
      if (!hits.length) problems.push(`The glob "${g}" of "${p.name}" matches no file of this container.`)
      for (const f of hits) {
        const was = owners.get(f)
        if (!was || literal(g) > was.weight) owners.set(f, { i, weight: literal(g) })
      }
    }
  })
  let unplaced = 0
  for (const f of files) {
    if (owners.has(f)) continue
    // the part that owns most files in the nearest folder above it
    let dir = dirOf(f)
    let chosen = null
    while (chosen === null) {
      const counts = new Map()
      for (const [g, o] of owners) if (dir === '' || g.startsWith(`${dir}/`)) counts.set(o.i, (counts.get(o.i) || 0) + 1)
      if (counts.size) chosen = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]
      else if (!dir) break
      else dir = dirOf(dir)
    }
    unplaced += 1
    if (chosen === null) problems.push(`${f} is in no part.`)
    else owners.set(f, { i: chosen, weight: -1 })
  }
  const out = new Map([...owners].map(([f, o]) => [f, o.i]))
  parts.forEach((p, i) => { if (![...out.values()].includes(i)) problems.push(`"${p.name}" owns no file.`) })
  return { owners: out, problems: problems.slice(0, 20), unplaced }
}

/** The problems with a container answer, as sentences ([] when it can be used). */
export function checkParts(parts, files) {
  const problems = []
  if (!Array.isArray(parts) || parts.length < SPEC_LIMITS.componentsMin || parts.length > SPEC_LIMITS.componentsMax) problems.push(`Give ${SPEC_LIMITS.componentsMin} to ${SPEC_LIMITS.componentsMax} parts.`)
  const seen = new Set()
  for (const p of parts || []) {
    if (!goodName(p.name)) problems.push(`"${p.name}" is not a name of 1 to ${SPEC_LIMITS.nameWords} words (and never a file's name).`)
    if (seen.has(String(p.name).toLowerCase())) problems.push(`Two parts are named "${p.name}".`)
    seen.add(String(p.name).toLowerCase())
  }
  if (problems.length) return problems
  return placeFiles(parts, files).problems
}

// The material for the system call: names, purposes, technologies and folder names, never code.
function systemMaterial(spec, all, model, fixed) {
  const readmes = model.evidence?.readmes || {}
  return {
    repo: spec.repo,
    readme: cut(readmes['']?.excerpt, ARCHITECT_LIMITS.readme),
    elements: spec.elements.filter((e) => e.kind !== 'component').map((e) => ({
      key: e.key, kind: e.kind, name: e.name, purpose: e.purpose, tech: e.tech || undefined, files: e.files || undefined,
      folders: e.owns?.length ? [...new Set(filesOf(e, all).map((f) => dirOf(f).split('/').slice(0, 3).join('/')))].sort().slice(0, 8) : undefined,
      vendors: e.vendors?.length ? e.vendors : undefined,
    })),
    fixed: Object.keys(fixed).length ? fixed : undefined,
  }
}

// The material for one container: its folders (with file counts and a few file names), README
// excerpts of those folders, its method areas, and the parts the rules found.
function containerMaterial(spec, ctr, files, model, fixed) {
  const folders = new Map()
  for (const f of files) {
    const d = dirOf(f)
    ;(folders.get(d) || folders.set(d, []).get(d)).push(f.split('/').pop())
  }
  const readmes = model.evidence?.readmes || {}
  const methods = Object.entries(model.evidence?.meteor?.methods || {}).filter(([, v]) => v.files.some((f) => files.includes(f))).map(([k]) => k).slice(0, 40)
  const rules = (spec.views.components[ctr.key] || []).map((k) => spec.elements.find((e) => e.key === k)).filter(Boolean)
  return {
    container: { key: ctr.key, name: ctr.name, tech: ctr.tech, purpose: ctr.purpose, files: files.length },
    folders: [...folders].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1)).slice(0, ARCHITECT_LIMITS.folders).map(([path, names]) => ({ path, files: names.length, sample: names.sort().slice(0, ARCHITECT_LIMITS.sample) })),
    readmes: Object.fromEntries([...folders.keys()].filter((d) => readmes[d]).slice(0, 6).map((d) => [d, cut(readmes[d].excerpt, 400)])),
    methodAreas: methods.length ? methods : undefined,
    rulesParts: rules.map((e) => ({ name: e.name, folders: e.owns.slice(0, 6) })),
    fixed: Object.keys(fixed).length ? fixed : undefined,
  }
}

/**
 * The names a person typed on the slates (overrides): a box whose first line is no name this recipe
 * ever drew for it. drawn: { key: [names drawn] }; slates: [{ role, key, keys: [element keys] }].
 */
export async function readOverrides(ctx, views, drawn) {
  const names = {}
  for (const v of views) {
    const read = await ctx.slates.read(v.role, v.key).catch(() => null)
    const nodes = read?.slate?.nodes || []
    if (!nodes.length) continue
    const byId = new Map(nodes.map((n) => [n.options?.id, n.options]))
    for (const key of v.keys) {
      const note = byId.get(await ctx.slates.noteId(`node:${key}`))
      const first = String(note?.text || '').split('\n')[0].trim()
      if (!first || !drawn[key]?.length) continue
      if (!drawn[key].includes(first) && goodName(first)) names[key] = first
    }
  }
  return names
}

/**
 * The spec of one repository, written by the architect when it may, else by the rules.
 *   model      buildModel's (with fileEdges and evidence); context: the scan's
 *   config     the recipe's config (labels: false = no agent; preview: true = no agent, a preview's first pass; tooling)
 *   overrides  { names: { key: name } } a person's names (fixed facts)
 * → { spec, partial: null | 'ai_refused', calls, state } (state: the architect row to keep)
 */
export async function architectSpec(ctx, { model, context, config = {}, stored = null, overrides = {} }) {
  const tooling = config.tooling || []
  const fixedNames = Object.fromEntries(Object.entries(overrides.names || {}).map(([k, name]) => [k, { name }]))
  const build = (extra = {}) => rulesSpec(model, { context, config: { tooling, ...extra, names: { ...(extra.names || {}), ...fixedNames } } })
  const rules = build()
  const all = [...new Set((model.modules || []).flatMap((m) => m.files))].sort()
  const hash = structureHash(rules, all, { overrides: overrides.names || {} })
  const legend = []
  const finish = (given, state, partial, calls, firstPass = config.preview) => {
    // every generated name in US spelling, agents for AI and sentence case (label-words.mjs), before it is
    // remembered as drawn; a name a person typed on a slate (overrides) stays as they wrote it
    const spec = tidySpec(given, { fixed: Object.keys(overrides.names || {}) })
    // what was drawn for each key, so a person's own name is told from the recipe's (readOverrides)
    const drawn = { ...(stored?.drawn || {}) }
    for (const e of spec.elements) drawn[e.key] = [...new Set([e.name, ...(drawn[e.key] || [])])].slice(0, 4)
    if (legend.length) spec.legend = [...(spec.legend || []), ...legend]
    // the parts drawn, with their files' globs: the next run without the agent keeps them (calmRules)
    const parts = {}
    for (const [ctrKey, list] of Object.entries(spec.views?.components || {})) parts[ctrKey] = list.map((k) => spec.elements.find((e) => e.key === k)).filter(Boolean).map((e) => ({ key: e.key, name: e.name, purpose: e.purpose, globs: e.owns || [] }))
    const kept = { ...(state || {}), drawn, parts }
    // a preview (drawn without the agent, or its agent time ran out: metering.mjs deadline) with no agent answer
    // kept from before leaves its spec unfinished: the next run (Turn on's first) asks the agent instead of
    // reusing it (run.mjs)
    // (a preview that kept the agent's last answer, still fitting, is finished: architectSpec below)
    if ((config.preview && firstPass) || ctx.ai?.refused?.() === 'preview_time') Object.assign(kept, { hash: null, unfinished: true })
    else delete kept.unfinished
    return { spec, partial, calls, state: kept }
  }

  // The agent's last answer still fits: the same structure, or files placed by its folders with little drift.
  const reuse = (row) => {
    const components = {}
    let drift = 0
    for (const [ctrKey, parts] of Object.entries(row.components || {})) {
      const ctr = rules.elements.find((e) => e.key === ctrKey)
      if (!ctr) return null
      const files = filesOf(ctr, all)
      const placed = placeFiles(parts, files)
      if (placed.problems.length || placed.unplaced > files.length * ARCHITECT_LIMITS.drift) return null
      drift = Math.max(drift, files.length ? placed.unplaced / files.length : 0)
      components[ctrKey] = parts.map((p, i) => ({ ...p, files: files.filter((f) => placed.owners.get(f) === i) }))
    }
    const spec = build({ components, names: row.names || {} })
    // the share of a container's files the agent's last answer did not name (the Containers legend's Accuracy line)
    if (drift > 0) spec.drift = Math.round(drift * 1000) / 1000
    return spec
  }
  // Without the agent: the parts drawn last time, when the files still fit them (new files placed by
  // their folders, at most 15% of a container's files), so a push that only adds or edits files never
  // reshapes the parts; else the rules' own parts.
  const calmRules = () => {
    if (!stored?.parts || !Object.keys(stored.parts).length) return rules
    const components = {}
    for (const [ctrKey, parts] of Object.entries(stored.parts)) {
      const ctr = rules.elements.find((e) => e.key === ctrKey)
      if (!ctr) return rules
      const files = filesOf(ctr, all)
      // globs of files since deleted are left out (a part with none left is gone, and the rules decide)
      const live = parts.map((p) => ({ ...p, globs: (p.globs || []).filter((g) => files.some((f) => f === g || matchAny([g], f) || f.startsWith(`${g.replace(/\/\*\*$/, '')}/`))) })).filter((p) => p.globs.length)
      if (live.length !== parts.length) return rules
      components[ctrKey] = live
    }
    const again = reuse({ components, names: stored.names || {} })
    if (!again) return rules
    again.source = stored.source || 'rules'
    return again
  }
  const containerKeys = rules.elements.filter((e) => e.kind === 'container').map((e) => e.key).sort()
  const sameContainers = JSON.stringify(stored?.containers || null) === JSON.stringify(containerKeys)
  // The agent's last answer, when it still fits (as a run with the agent keeps it): a preview keeps it finished
  const agentAgain = () => {
    if (!stored?.hash || !(stored.hash === hash || sameContainers)) return null
    const again = reuse(stored)
    if (again) again.source = stored.source || 'agent'
    return again
  }
  // a preview: from the code alone. The agent's last answer when it still fits (finished); else a first pass
  // with the parts and names the agent gave before, left unfinished so the next run asks the agent (a preview
  // writes the commit's facts and spec, so that run finds the commit "as before": review of e53437fb6)
  if (config.preview) {
    const kept = config.labels === false || !ctx.ai ? null : agentAgain()
    return kept ? finish(kept, stored, null, 0, false) : finish(calmRules(), stored, null, 0)
  }
  if (config.labels === false || !ctx.ai) return finish(calmRules(), stored && { ...stored, hash: null }, null, 0)

  const again = agentAgain()
  if (again) return finish(again, stored, null, 0)

  // Each run that asks the agent takes one use of the free agent allowance (else credits or an own key).
  if (ctx.ai.claim && !(await ctx.ai.claim())) {
    legend.push('Drawn from the code\'s structure alone: no agent requests are left today. The agent describes it on a later run.')
    return finish(calmRules(), stored, 'ai_refused', 0)
  }
  let calls = 0
  let partial = null
  const ask = async (purpose, prompt, schema) => {
    if (calls >= (config.maxArchitectCalls || ARCHITECT_LIMITS.calls)) return null
    calls += 1
    return ctx.ai.json({ purpose, schema, prompt, maxIn: ARCHITECT_LIMITS.maxIn, maxOut: ARCHITECT_LIMITS.maxOut })
  }

  // 1. The system: names and purposes of everything above the parts.
  const names = {}
  const sys = await ask('architecture_system', systemMaterial(rules, all, model, overrides.names || {}), SYSTEM_SCHEMA)
  if (!sys) {
    partial = 'ai_refused'
    legend.push('Drawn from the code\'s structure alone: the agent could not answer this time.')
    return finish(calmRules(), stored, partial, calls)
  }
  const keysNow = new Set(rules.elements.filter((e) => e.kind !== 'component').map((e) => e.key))
  for (const e of sys.elements || []) if (keysNow.has(e.key) && goodName(e.name)) names[e.key] = { name: words(e.name).join(' '), purpose: cut(e.purpose, 200) }

  // 2. Each code container over 40 files: its parts.
  const components = {}
  const earlier = stored?.components || {}
  const big = rules.views.containers.map((k) => rules.elements.find((e) => e.key === k)).filter((c) => c && c.kind === 'container' && rules.views.components[c.key] && c.files > ARCHITECT_LIMITS.containerFiles)
  for (const ctr of big) {
    if (ctx.ai.refused?.()) {
      partial = 'ai_refused'
      legend.push('The agent stopped before it described every container; the rest are drawn from their folders.')
      break
    }
    const files = filesOf(ctr, all)
    const fixed = Object.fromEntries(Object.entries(overrides.names || {}).filter(([k]) => k.startsWith(`cmp:${rules.repo}:`) && rules.elements.find((e) => e.key === k)?.parent === ctr.key))
    const material = containerMaterial(rules, ctr, files, model, fixed)
    let answer = await ask('architecture_container', material, CONTAINER_SCHEMA)
    let problems = answer ? checkParts(answer.components, files) : ['no answer']
    if (!answer && ctx.ai.refused?.() === 'preview_time') {
      partial = 'ai_refused'
      legend.push('The agent stopped before it described every container; the rest are drawn from their folders.')
      break
    }
    if (answer && problems.length) {
      answer = await ask('architecture_container', { ...material, repair: { problems, answer: answer.components } }, CONTAINER_SCHEMA)
      problems = answer ? checkParts(answer.components, files) : ['no answer']
    }
    if (!answer || problems.length) {
      partial = 'ai_refused'
      legend.push(`${ctr.name}: its parts are drawn from its folders; the agent's answer did not fit the code.`)
      continue
    }
    const placed = placeFiles(answer.components, files)
    // what was there before: the agent's earlier parts (placed on today's files), else the rules' parts
    let before
    if (earlier[ctr.key]?.length) {
      const was = placeFiles(earlier[ctr.key], files).owners
      before = earlier[ctr.key].map((p, i) => ({ key: p.key, name: p.name, files: new Set(files.filter((f) => was.get(f) === i)) }))
    } else {
      before = (rules.views.components[ctr.key] || []).map((k) => rules.elements.find((e) => e.key === k)).map((e) => ({ key: e.key, name: null, files: new Set(filesOf(e, all)) }))
    }
    components[ctr.key] = answer.components.map((p, i) => {
      const mine = files.filter((f) => placed.owners.get(f) === i)
      // a part that is mostly an earlier one keeps its key and name (calm diagrams)
      const same = before.map((b) => ({ b, overlap: mine.filter((f) => b.files.has(f)).length / Math.max(mine.length, b.files.size, 1) })).sort((a, b) => b.overlap - a.overlap)[0]
      const keep = same && same.overlap >= ARCHITECT_LIMITS.overlap ? same.b : null
      return { ...(keep?.key && { key: keep.key }), name: keep?.name || words(p.name).join(' '), purpose: cut(p.purpose, 200), globs: p.globs, files: mine }
    })
  }
  const spec = build({ components, names })
  spec.source = Object.keys(components).length === big.length && !partial ? 'agent' : 'agent+rules'
  // keys of the agent's parts, as rules.mjs made them, are kept with their globs for the next run
  const kept = {}
  for (const [ctrKey, parts] of Object.entries(components)) {
    const list = spec.views.components[ctrKey] || []
    kept[ctrKey] = parts.map((p, i) => ({ key: list[i], name: p.name, purpose: p.purpose, globs: p.globs }))
  }
  return finish(spec, { hash, containers: containerKeys, components: kept, names, source: spec.source }, partial, calls)
}

// ─── The concepts inside a part (its Modules view) ─────────────────────────────────────────────
// One call per part drawn one level deeper whose concepts changed (modules.mjs conceptsHash: their
// folders and what they hold, not their files), at most 6 a run (the rest keep the rules' names until a
// later run), each concept a plain name and a few words of what it does. Ledger row concepts:<repo>
// { [part key]: { hash, names: { [concept id]: { name, summary } } } }.
export const CONCEPT_LIMITS = Object.freeze({ calls: 6, maxIn: 4000, maxOut: 2000, summaryChars: 60 })
export const CONCEPTS_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['concepts'],
  properties: {
    concepts: {
      type: 'array', minItems: 1, maxItems: MODULE_LIMITS.boxes,
      items: { type: 'object', additionalProperties: false, required: ['key', 'name', 'summary'], properties: { key: { type: 'string', maxLength: 200 }, name: NAME, summary: { type: 'string', minLength: 1, maxLength: CONCEPT_LIMITS.summaryChars } } },
    },
  },
})

/**
 * The names an answer gives one part's concepts, checked: a known key, a name of 1 to 4 words that is
 * no file's or folder's name, no two alike; a short summary. Fewer than half usable: none.
 */
export function checkConcepts(answer, concepts) {
  const ids = new Set(concepts.filter((c) => c.id !== '(more)').map((c) => c.id))
  const out = {}
  const seen = new Set()
  for (const c of answer?.concepts || []) {
    if (!ids.has(c.key) || out[c.key] || !goodConceptName(c.name)) continue
    const name = words(c.name).join(' ')
    if (seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    out[c.key] = { name, summary: cut(String(c.summary || '').trim(), CONCEPT_LIMITS.summaryChars) }
  }
  return Object.keys(out).length * 2 >= ids.size ? out : null
}

/**
 * The agent's names for the concepts of each part drawn one level deeper, asked only for a part whose
 * concepts changed since its last answer. → { names: { [part key]: { [id]: { name, summary } } }, state,
 * calls } (state: the concepts row to keep).
 *   parts    [{ part, ctr }] the parts drawn one level deeper; files, facts, vendors as partConcepts takes
 */
export async function nameConcepts(ctx, { parts, files, facts = {}, vendors = [], config = {}, stored = {} }) {
  const state = {}
  const names = {}
  let calls = 0
  const cap = Number.isInteger(config.maxConceptCalls) ? config.maxConceptCalls : CONCEPT_LIMITS.calls
  // labels off: the rules' names only (no agent, no tokens)
  if (config.labels === false || config.preview) return { names: {}, state: stored || {}, calls: 0 }
  const asking = Boolean(ctx.ai)
  let claimed = null
  for (const { part, ctr } of parts) {
    const { concepts } = partConcepts(part, { files, facts, vendors })
    const hash = conceptsHash(concepts)
    const was = stored?.[part.key]
    if (was?.hash === hash && was.names) {
      state[part.key] = was
      names[part.key] = was.names
      continue
    }
    // (a part whose concepts moved keeps its earlier names for the concepts still there until it is asked again)
    if (was?.names) {
      names[part.key] = Object.fromEntries(Object.entries(was.names).filter(([id]) => concepts.some((c) => c.id === id)))
      state[part.key] = was
    }
    if (!asking || calls >= cap || concepts.filter((c) => c.id !== '(more)').length < 2) continue
    if (claimed === null) claimed = ctx.ai.claim ? Boolean(await ctx.ai.claim()) : true
    if (!claimed || ctx.ai.refused?.()) break
    calls += 1
    const answer = await ctx.ai.json({ purpose: 'architecture_modules', schema: CONCEPTS_SCHEMA, prompt: conceptMaterial(part, ctr, concepts), maxIn: CONCEPT_LIMITS.maxIn, maxOut: CONCEPT_LIMITS.maxOut })
    const checked = answer ? checkConcepts(answer, concepts) : null
    if (!checked) continue
    state[part.key] = { hash, names: checked }
    names[part.key] = checked
  }
  // the names drawn: US spelling, agents for AI, sentence case (the state keeps the agent's answer as it was)
  return { names: tidyConcepts(names), state, calls }
}

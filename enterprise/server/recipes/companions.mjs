// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Living architecture's "Keep the diagrams in the repo too": one Diagrams as code per repository,
// made and kept by Slatebox (service.mjs refreshCompanions), that follows Living architecture's own
// slates by role instead of a list a person picks slate by slate:
//   arch-context     docs/architecture/c4/context/<repo>.mmd         (System context)
//   arch-containers  docs/architecture/c4/containers/<repo>.mmd      (Containers)
//   arch-data        docs/architecture/c4/data/<repo>.mmd            (Data)
//   arch-components  docs/architecture/c4/components/<container>.mmd (each container's Components)
//   api              docs/architecture/api.mmd                       (the API surface)
//   arch-modules     docs/architecture/c4/modules/<part>.mmd         (a larger part's Modules, a level deeper)
// (a part inside a part with a Components slate of its own: c4/components/<part>.mmd too, any depth),
// a Markdown page per view that GitHub draws and links (github-mermaid-sync/pages.mjs: README.md first),
// and SPEC.md beside them (the architecture in words, spec-md.mjs), kept as a document. At most
// MAX_SLATES slates in all. Nothing reaches the default branch: the files go on a slatebox/ branch,
// in one pull request a person merges.
// Pure: the service reads the instances, the project's slates and the specs, and saves.
import { FOLLOWED_ROLES, MAX_SLATES } from '../../recipes/github-mermaid-sync/manifest.mjs'
import { noteId } from './reconcile.mjs'

export const ARCHITECTURE = 'github-architecture'
export const DIAGRAMS_AS_CODE = 'github-mermaid-sync'
export const COMPANION_FOLDER = 'docs/architecture/'
export const COMPANION_BRANCH = 'slatebox/architecture'
export { FOLLOWED_ROLES, MAX_SLATES }

const slug = (name) => `${name ?? ''}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'module'

/** The repositories that get a companion: every one Living architecture reads, while the switch is on. */
// (2026-12-06: the switch is the recipe's Sync to GitHub, repoSync.on, once it has one; keepInRepo before that, as migrated)
const keepsInRepo = (arch) => (arch?.repoSync ? arch.repoSync.on === true : arch?.config?.keepInRepo === true)
export const companionRepos = (arch) => (arch && arch.state !== 'deleted' && keepsInRepo(arch) ? [...new Set(arch.config.repos || [])] : [])

/**
 * The permission a companion is given when the person it runs for turns the switch on: pull requests
 * from its own branch only (a branchPrefix without a trailing / names exactly one branch), changing
 * only files in its folder.
 */
export const companionScope = (repo, { folder = COMPANION_FOLDER, branch = COMPANION_BRANCH } = {}) => ({ repos: [repo], branchPrefix: branch, paths: [`${folder.endsWith('/') ? folder : `${folder}/`}**`] })

const tag = (text) => {
  // a short, stable tag (FNV-1a), for ids and branch names
  let h = 0x811c9dc5
  for (const ch of `${text}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0
  return h.toString(36)
}

/** A companion's id: one per Living architecture, owner and repository (two refreshes at once make one). */
export const companionId = (arch, repo) => `${arch._id}-dac-${tag(`${arch.ownerId}|${repo}`)}`

/**
 * The branch a new companion opens its pull request from: slatebox/architecture, unless another
 * Diagrams as code already keeps files in that repository there (taken: their branches); then one
 * named for this Living architecture. Kept in its config from then on.
 */
export function companionBranch(arch, taken = []) {
  if (!taken.includes(COMPANION_BRANCH)) return COMPANION_BRANCH
  const own = `${COMPANION_BRANCH}-${tag(arch._id)}`
  return taken.includes(own) ? `${own}-${tag(`${arch._id}|${taken.length}`)}` : own
}

/**
 * The slates one repository's companion follows, by role, each with its file.
 *   slateMap    Living architecture's slateMap ({ 'arch-context/acme/api': id, 'arch-components/<key>': id, 'api/acme/api': id })
 *   shareIdOf   Map<slateId, shareId> of the project's slates
 *   spec        Living architecture's spec of this repository (its ledger row), for its containers
 *   room        how many slates it may follow (MAX_SLATES less the slates mapped by hand)
 * → [{ shareId, role, file, key? }], top to bottom: context, containers, data, each container's
 * components (in the spec's order), the API surface, then the Components of parts inside parts, level
 * by level (key: the element whose Components the slate draws).
 */
export function followedFor({ repo, slateMap = {}, shareIdOf = new Map(), spec = null, folder = COMPANION_FOLDER, format = 'mmd', room = MAX_SLATES }) {
  const dir = folder && !folder.endsWith('/') ? `${folder}/` : folder || ''
  // the file kind its Diagrams as code keeps: Mermaid (.mmd or .md), or a draw.io or Excalidraw file
  const ext = ['md', 'drawio', 'excalidraw'].includes(format) ? format : 'mmd'
  const out = []
  const add = (slateId, role, file, key = null) => {
    const shareId = slateId ? shareIdOf.get(slateId) : null
    if (shareId && out.length < room && !out.some((f) => f.shareId === shareId)) out.push({ shareId, role, file, ...(key && { key }) })
  }
  const name = slug(String(repo).split('/').pop())
  add(slateMap[`arch-context/${repo}`], 'arch-context', `${dir}c4/context/${name}.${ext}`)
  add(slateMap[`arch-containers/${repo}`], 'arch-containers', `${dir}c4/containers/${name}.${ext}`)
  add(slateMap[`arch-data/${repo}`], 'arch-data', `${dir}c4/data/${name}.${ext}`)
  // each part's Components, level by level: the containers' (in the spec's order), then the API
  // surface, then the parts inside a part that have a slate of their own, at any depth
  const used = new Set()
  const components = spec?.views?.components || {}
  const seenKeys = new Set()
  const level = (keys) => {
    const next = []
    for (const key of keys.filter((k) => components[k])) {
      if (seenKeys.has(key)) continue
      seenKeys.add(key)
      const el = (spec.elements || []).find((e) => e.key === key)
      let file = slug(el?.name || key)
      if (used.has(file)) file = `${file}-${slug(key).slice(-12)}`
      used.add(file)
      add(slateMap[`arch-components/${key}`], 'arch-components', `${dir}c4/components/${file}.${ext}`, key)
      next.push(...(components[key] || []))
    }
    return next
  }
  let deeper = level(spec?.views?.containers || [])
  add(slateMap[`api/${repo}`], 'api', `${dir}api.${ext}`)
  for (let depth = 0; deeper.length && depth < 8; depth += 1) deeper = level(deeper)
  // a part's Modules (one level deeper: the code concepts inside a larger part), each part in the
  // order the Components views name them
  const named = new Set()
  for (const key of [...new Set(Object.values(components).flat())]) {
    if (!slateMap[`arch-modules/${key}`]) continue
    const el = (spec.elements || []).find((e) => e.key === key)
    let file = slug(el?.name || key)
    if (named.has(file)) file = `${file}-${slug(key).slice(-12)}`
    named.add(file)
    add(slateMap[`arch-modules/${key}`], 'arch-modules', `${dir}c4/modules/${file}.${ext}`, key)
  }
  return out
}

/** The documents a companion keeps beside the diagrams: SPEC.md, from the spec (renderSpecMd). */
export function documentsFor({ spec = null, folder = COMPANION_FOLDER, text = null }) {
  const dir = folder && !folder.endsWith('/') ? `${folder}/` : folder || ''
  return spec && text ? [{ file: `${dir}SPEC.md`, text }] : []
}

/** The Markdown pages a companion keeps beside the diagrams (github-mermaid-sync/pages.mjs): one per followed view. */
export { pagesFor } from '../../recipes/github-mermaid-sync/pages.mjs'

/**
 * What a page leaves out of its slate's diagram: the slate's title and legend card (reconcile.mjs
 * card:box, the group its title, "Up", "As of", "Not drawn" and icon credits sit in). On the slate it
 * names and links the slates around it; on a page the breadcrumb and the words say the same, and as
 * boxes it doubled a view's width. prefix: Living architecture's idPrefix.
 */
export const pageHide = (prefix) => (prefix ? [noteId(prefix, 'card:box')] : [])

/** Every file a companion keeps in its folder: its diagrams, its documents and its pages. */
export const companionFiles = (config) => [...(config?.followed || []), ...(config?.documents || []), ...(config?.pages || [])].map((f) => f?.file).filter(Boolean)

/** Whether a companion should be on: its Living architecture is on, people kept its first diagrams (or let it apply on its own), and it has slates to keep. */
export const companionReady = (arch, followed) => arch?.state === 'active' && Boolean(arch.firstRunKept || arch.applyMode === 'auto') && followed.length > 0

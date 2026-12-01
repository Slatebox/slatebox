// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Living architecture's "Keep the diagrams in the repo too": one Diagrams as code per repository,
// made and kept by Slatebox (service.mjs refreshCompanions), that follows Living architecture's own
// slates by role instead of a list a person picks slate by slate:
//   service-map   docs/architecture/service-map.mmd   (the whole map, in every repository)
//   modules       docs/architecture/modules.mmd        (this repository's module graph)
//   api           docs/architecture/api.mmd            (this repository's API surface)
//   drill         docs/architecture/modules/<name>.mmd  (each module's own slate, the busiest first)
// At most MAX_SLATES slates in all (one run reads each file once; a pull request carries at most 40
// files): a repository with more modules keeps the busiest ones' slates as files. Nothing reaches the
// default branch: the files go on a slatebox/ branch, in one pull request a person merges.
// Pure: the service reads the instances, the project's slates and the models, and saves.
import { FOLLOWED_ROLES, MAX_SLATES } from '../../recipes/github-mermaid-sync/manifest.mjs'

export const ARCHITECTURE = 'github-architecture'
export const DIAGRAMS_AS_CODE = 'github-mermaid-sync'
export const COMPANION_FOLDER = 'docs/architecture/'
export const COMPANION_BRANCH = 'slatebox/architecture'
export { FOLLOWED_ROLES, MAX_SLATES }

const slug = (name) => `${name ?? ''}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'module'

/** The repositories that get a companion: every one Living architecture reads, while the switch is on. */
export const companionRepos = (arch) => (arch && arch.state !== 'deleted' && arch.config?.keepInRepo === true ? [...new Set(arch.config.repos || [])] : [])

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
 *   slateMap    Living architecture's slateMap ({ 'service-map/service-map': id, 'modules/acme/api': id, 'drill/<key>': id })
 *   shareIdOf   Map<slateId, shareId> of the project's slates
 *   model       Living architecture's model of this repository (its ledger row), for which modules have a slate
 *   room        how many slates it may follow (MAX_SLATES less the slates mapped by hand)
 * → [{ shareId, role, file }], in this order: service map, modules, API surface, module slates by size.
 */
export function followedFor({ repo, slateMap = {}, shareIdOf = new Map(), model = null, folder = COMPANION_FOLDER, format = 'mmd', room = MAX_SLATES }) {
  const dir = folder && !folder.endsWith('/') ? `${folder}/` : folder || ''
  // the file kind its Diagrams as code keeps: Mermaid (.mmd or .md), or a draw.io or Excalidraw file
  const ext = ['md', 'drawio', 'excalidraw'].includes(format) ? format : 'mmd'
  const out = []
  const add = (slateId, role, file) => {
    const shareId = slateId ? shareIdOf.get(slateId) : null
    if (shareId && out.length < room && !out.some((f) => f.shareId === shareId)) out.push({ shareId, role, file })
  }
  add(slateMap['service-map/service-map'] ?? slateMap['service-map'], 'service-map', `${dir}service-map.${ext}`)
  add(slateMap[`modules/${repo}`], 'modules', `${dir}modules.${ext}`)
  add(slateMap[`api/${repo}`], 'api', `${dir}api.${ext}`)
  // a module's own slate: the busiest modules first (most files), then by key, so the cut is stable
  const modules = (model?.modules || []).filter((m) => m?.drill && slateMap[`drill/${m.key}`])
  modules.sort((a, b) => (b.files?.length || 0) - (a.files?.length || 0) || `${a.key}`.localeCompare(`${b.key}`))
  const used = new Set()
  for (const m of modules) {
    let name = slug(m.name || m.key)
    if (used.has(name)) name = `${name}-${slug(m.key).slice(-12)}`
    used.add(name)
    add(slateMap[`drill/${m.key}`], 'drill', `${dir}modules/${name}.${ext}`)
  }
  return out
}

/** Whether a companion should be on: its Living architecture is on, people kept its first diagrams (or let it apply on its own), and it has slates to keep. */
export const companionReady = (arch, followed) => arch?.state === 'active' && Boolean(arch.firstRunKept || arch.applyMode === 'auto') && followed.length > 0

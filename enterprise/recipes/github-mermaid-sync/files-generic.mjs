// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Sync to GitHub's generic layout (enterprise/common/recipes/repo-sync.mjs): any recipe's slates, each
// as the files its kind makes, named <folder><role>[-<key>].<ext> (a second slate on the same name gets
// -<shareId8>). Pure: the service reads the instance's slateMap and the project's slates.
import { kindFiles, kindOf, normalFolder, slugText } from '../../common/recipes/repo-sync.mjs'

export const MAX_SOURCE_FILES = 40

/**
 * The files one source keeps. slates: [{ role, key?, shareId, slate?, output?, name?, public? }] (the
 * recipe's own slates, in its slateMap's order; the status slate as role 'status').
 * → [{ shareId, role, key?, kind, file, page?, name, public }], at most room.
 */
export function genericFilesFor({ slates = [], folder, diagramFormat = 'mmd', pages = true, room = MAX_SOURCE_FILES }) {
  const dir = normalFolder(folder)
  const used = new Set()
  const out = []
  for (const s of slates) {
    if (!s?.shareId || out.length >= room || out.some((f) => f.shareId === s.shareId)) continue
    const kind = s.kind || kindOf(s.output || { role: s.role }, s.slate || null)
    let stem = s.role === 'status' ? 'status' : [slugText(s.role) || 'slate', s.key ? slugText(s.key, 40) : null].filter(Boolean).join('-')
    if (used.has(stem)) stem = `${stem}-${`${s.shareId}`.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8)}`
    used.add(stem)
    const [main, page] = kindFiles(kind, { diagramFormat, pages })
    out.push({ shareId: s.shareId, role: s.role, ...(s.key && { key: String(s.key).slice(0, 300) }), kind, file: `${dir}${stem}.${main}`, ...(page && { page: `${dir}${stem}.${page}` }), name: String(s.name || s.role).slice(0, 120), public: s.public === true })
  }
  return out
}

/** A slateMap ({ 'role/key': slateId, role: slateId }) as [{ role, key, slateId }], in its order. */
export const slateMapRows = (slateMap = {}) =>
  Object.entries(slateMap || {}).map(([roleKey, slateId]) => {
    const at = roleKey.indexOf('/')
    return at < 0 ? { role: roleKey, key: null, slateId } : { role: roleKey.slice(0, at), key: roleKey.slice(at + 1), slateId }
  })

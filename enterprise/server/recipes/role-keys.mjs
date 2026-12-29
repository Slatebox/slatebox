// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A recipe's slates by role key ('arch-context/acme/api': instance.slateMap, and instance.placedIn beside it).
// A key holds names people chose, and a name may hold a dot (acme/next.js, a Terraform address): MongoDB reads
// a dot in a field's path as a step inward, and the page's own store refuses one in a field's name. So a key is
// stored with its dots written another way, and read back here. A key without one is stored as it is.

const WRITTEN = { '.': '%2E', $: '%24', '%': '%25' }
const READ = Object.fromEntries(Object.entries(WRITTEN).map(([sign, code]) => [code, sign]))

/** A role key as the field it is stored under. */
export const storedKey = (roleKey) => String(roleKey).replace(/[.$%]/g, (sign) => WRITTEN[sign])

/** A stored map { field: value } by role key. A row from before dots were written another way is read as it lies: { 'api/acme/next': { js: id } }. */
export function byRoleKey(stored) {
  const out = {}
  const read = (map, before) => {
    for (const [field, value] of Object.entries(map || {})) {
      const key = before + (before ? '.' : '') + field.replace(/%(2E|24|25)/g, (code) => READ[code])
      if (value && typeof value === 'object') read(value, key)
      else out[key] = value
    }
  }
  read(stored, '')
  return out
}

/** The same map as it is stored. */
export const asStored = (map) => Object.fromEntries(Object.entries(map || {}).map(([roleKey, value]) => [storedKey(roleKey), value]))

/** Whether a stored map holds a row from before (a map within the map). */
export const fromBefore = (stored) => Object.values(stored || {}).some((value) => value && typeof value === 'object')

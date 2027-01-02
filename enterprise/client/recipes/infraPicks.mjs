// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Living architecture: infrastructure's clouds setting, as rows of one recipe: { provider, regions?,
// projects? (Google Cloud), subscriptions? (Azure) }. Pure, so node tests run it; ConfigForm.jsx draws it.
// The picks are this recipe's own: the same person's recipe in another team keeps its own.

export const rowFor = (rows, id) => (Array.isArray(rows) ? rows : []).find((r) => r?.provider === id) || null

/** One row with these fields changed; an empty list takes its field away, the others stay. */
export function patchRow(rows, id, patch) {
  return (Array.isArray(rows) ? rows : []).map((r) => (r.provider === id
    ? Object.fromEntries(Object.entries({ ...r, ...patch }).filter(([, v]) => !(Array.isArray(v) && !v.length)))
    : r))
}

/** Read this cloud, or stop. A cloud with one project or subscription has it picked; with more, the person picks. */
export function toggleRow(rows, option, on) {
  const rest = (Array.isArray(rows) ? rows : []).filter((r) => r.provider !== option.value)
  if (!on) return rest
  const kept = rowFor(rows, option.value) || { provider: option.value }
  const key = option.pick?.key
  const only = key && !kept[key]?.length && option.places?.length === 1 && !option.more ? { [key]: [option.places[0].id] } : {}
  return [...rest, { ...kept, ...only }]
}

/** What is picked, with names; one the person no longer sees keeps its id, so it can be taken out. */
export function pickedPlaces(row, option) {
  const seen = new Map((option.places || []).map((p) => [p.id, p]))
  return (row?.[option.pick?.key] || []).map((id) => seen.get(id) || { id, name: id })
}

/** "Checkout (checkout-prod)": two projects may share a name, never an ID. */
export const placeLabel = (place) => (place.name && place.name !== place.id ? `${place.name} (${place.id})` : place.id)

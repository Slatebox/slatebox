// Keys whose value is a change merged into what is stored, never a replacement of it (note keys page and design, the design
// studio's: slateboxjs/operations keys/page.ts and design.ts; note key solid and slate key space3d, 3D's: keys/solid.ts): a field left out stays as it is, null takes it off, and
// null in place of the whole takes them all off. A read gives the fields that are set, or null. What undo, redo and a
// kept suggestion need to put such a value back one field at a time. Pure.
const MERGED = new Set(['page', 'design', 'solid', 'space3d'])
export const isMerged = (key) => MERGED.has(key)
const same = (a, b) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** The value after a change: `value` is a read (fields, or null). → a read. */
export function mergeFields(value, change) {
  if (change === undefined) return value ?? null
  if (change === null) return null
  const next = Object.fromEntries(Object.entries({ ...(value || {}), ...change }).filter(([, each]) => each !== null && each !== undefined))
  return Object.keys(next).length ? next : null
}

/** The change that takes one read to another, null for a field that went away; null when nothing differs. */
export function fieldsDiff(from, to) {
  const was = from || {}, now = to || {}
  const names = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((name) => !same(was[name], now[name]))
  return names.length ? Object.fromEntries(names.map((name) => [name, now[name] ?? null])) : null
}

/**
 * The change that takes a value as it stands (`now`) from what a step left (`from`) to what it is to be (`to`), one field
 * at a time: only the fields still as the step left them. All three are reads. → { change, left }: change null when no
 * field moves; left names the fields someone has changed since.
 */
export function stepFields(from, to, now) {
  const change = {}
  const left = []
  for (const [name, wanted] of Object.entries(fieldsDiff(from, to) || {})) {
    const stands = now?.[name] ?? null
    if (same(stands, from?.[name])) change[name] = wanted
    else if (!same(stands, wanted)) left.push(name)
  }
  return { change: Object.keys(change).length ? change : null, left }
}

// A team's brand kit put on a slate (brand.get, brand.apply; "apply our brand kit" in Ask Slatebox).
// The kit is the brand kit page's own data (organizationSettings: colors, logos, the one default preset);
// this reads it into one plain shape and turns it into the canvas operations that dress a slate in it:
// the background, the heading notes (a note with notes under it and none above), and the other notes.
// The operations are the engine's own (update_slate, update_nodes), so a preview shows them and a Keep
// saves exactly them. Pure: no database, no Meteor.

const HEX = /^#[0-9a-f]{6}$/i
const hex = (value) => {
  const raw = String(value ?? '').trim()
  if (HEX.test(raw)) return raw.toLowerCase()
  if (/^#[0-9a-f]{3}$/i.test(raw)) return ('#' + raw.slice(1).split('').map((c) => c + c).join('')).toLowerCase()
  return null
}
const pair = (style) => {
  const backgroundColor = hex(style?.backgroundColor)
  if (!backgroundColor) return null
  return { backgroundColor, foregroundColor: hex(style?.foregroundColor) }
}

/**
 * The kit as brand.get answers it, from the team's settings documents (and the logo and preset the
 * brand kit page treats as current). fonts maps a typography setting's name to its family.
 */
export function brandKitFrom({ colors = [], logo = null, preset = null, fonts = {} } = {}) {
  const value = preset?.value ?? null
  const family = (font) => (font ? fonts[font] || font : null)
  const style = value ? {
    background: hex(value.background?.colorValue),
    heading: pair(value.categoryStyles?.[0]),
    note: pair(value.noteStyles?.[0]) ?? pair(value.categoryStyles?.[1]),
    headingFont: family(value.categoryFont),
    noteFont: family(value.noteFont),
  } : null
  const palette = colors
    .filter((c) => c && !c.deleted && hex(c.value?.value))
    .map((c) => ({ name: String(c.value?.name || '').slice(0, 60), value: hex(c.value.value), role: ['primary', 'accent', 'neutral'].includes(c.value?.role) ? c.value.role : null }))
  // A kit with colors and no preset still dresses a slate: its primary color for headings, accent for notes,
  // neutral for the background (the roles the brand kit page names).
  const byRole = (role) => palette.find((c) => c.role === role)?.value ?? null
  const derived = !style && palette.length ? {
    background: byRole('neutral'),
    heading: byRole('primary') ? { backgroundColor: byRole('primary'), foregroundColor: null } : null,
    note: byRole('accent') ? { backgroundColor: byRole('accent'), foregroundColor: null } : null,
    headingFont: null,
    noteFont: null,
  } : null
  return {
    hasKit: Boolean(style || palette.length || logo?.url),
    colors: palette.slice(0, 24),
    logo: logo?.value?.url ? { name: String(logo.value.name || 'Logo').slice(0, 80), url: String(logo.value.url) } : null,
    style: style ?? derived,
  }
}

// Black or white words on a fill, whichever reads better (WCAG relative luminance).
function inkOn(fill) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(fill.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return (1.05) / (light + 0.05) >= (light + 0.05) / 0.05 ? '#ffffff' : '#000000'
}

const isPlainNote = (node) => {
  const o = node?.options
  if (!o?.id || o.isComment || o.locked) return false
  // pictures, ink and media keep their own look
  if (o.image || o.photo || o.ink || o.media || o.vectorPath === 'ink' || o.isInk) return false
  return true
}

const want = (node, style, font) => {
  const o = node.options
  const changes = {}
  if (style?.backgroundColor && String(o.backgroundColor || '').toLowerCase() !== style.backgroundColor) changes.backgroundColor = style.backgroundColor
  const ink = style?.backgroundColor ? style.foregroundColor || inkOn(style.backgroundColor) : null
  if (ink && String(o.foregroundColor || '').toLowerCase() !== ink) changes.foregroundColor = ink
  if (font && o.fontFamily !== font) changes.fontFamily = font
  return changes
}

/** Why a team's logo or brand does not come by itself on a slate that is not that team's (server/teams/kit-team.mjs). */
export const notOurs = (what) => `This slate isn’t your team’s, so your team’s ${what} doesn’t go on it by itself.`

/**
 * The operations that put a kit on a slate, and what they change, in counts. No kit, or a slate that
 * already wears it: no operations, and why.
 */
export function brandPlan(slate, kit) {
  if (!kit?.hasKit || !kit.style) return { operations: [], summary: { background: null, headings: 0, notes: 0 }, reason: kit?.notOurs ? `${notOurs('brand')} Choose its colors and fonts by hand.` : 'Your team has no brand kit yet. A team admin sets one up in Team settings, Branding.' }
  const { style } = kit
  const nodes = (slate?.nodes || []).filter(isPlainNote)
  const ids = new Set(nodes.map((n) => n.options.id))
  const children = new Set(), parents = new Set()
  for (const node of slate?.nodes || []) {
    for (const link of node?.relationships?.associations || []) {
      const from = link.parentId ?? link.parent?.options?.id, to = link.childId ?? link.child?.options?.id
      if (from && to && ids.has(from) && ids.has(to) && from !== to) { parents.add(from); children.add(to) }
    }
  }
  const groups = new Map()
  const add = (key, id, changes) => {
    if (!Object.keys(changes).length) return
    const k = key + JSON.stringify(changes)
    if (!groups.has(k)) groups.set(k, { key, ids: [], changes })
    groups.get(k).ids.push(id)
  }
  for (const node of nodes) {
    const heading = parents.has(node.options.id) && !children.has(node.options.id)
    if (heading && style.heading) add('heading', node.options.id, want(node, style.heading, style.headingFont))
    else if (!heading && (style.note || style.noteFont)) add('note', node.options.id, want(node, style.note, style.noteFont))
    else if (heading && style.headingFont) add('heading', node.options.id, want(node, null, style.headingFont))
  }
  const operations = []
  const current = String(slate?.options?.containerStyle?.backgroundColor || '').toLowerCase()
  const background = style.background && current !== style.background ? style.background : null
  if (background) operations.push({ kind: 'update_slate', changes: { background: { color: background } } })
  let headings = 0, notes = 0
  for (const group of groups.values()) {
    operations.push({ kind: 'update_nodes', target: { ids: group.ids }, changes: group.changes })
    if (group.key === 'heading') headings += group.ids.length
    else notes += group.ids.length
  }
  return {
    operations,
    summary: { background, headings, notes },
    reason: operations.length ? null : 'This slate already wears your brand kit.',
  }
}

/** The plan in words, for the preview card and a voice reply. */
export function brandPlanWords(summary) {
  const parts = []
  if (summary?.background) parts.push(`the background to ${summary.background}`)
  if (summary?.headings) parts.push(`${summary.headings} heading ${summary.headings === 1 ? 'note' : 'notes'}`)
  if (summary?.notes) parts.push(`${summary.notes} ${summary.notes === 1 ? 'note' : 'notes'}`)
  return parts.length ? `Changes ${parts.join(', ')} to your brand kit's colors and fonts.` : 'Nothing to change.'
}

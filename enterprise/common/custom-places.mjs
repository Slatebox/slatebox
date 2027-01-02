// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Where a custom MCP server shows up, confirmed by its person (agent places, the confirm slice). A server added by
// its address has no gallery card, so nothing says where its tools belong: places.mjs suggestPlaces suggests places
// from each allowed tool's own words (a deck maker in the Present menu, an uploader in Export > Save to), and this
// file keeps what the person chose. Nothing binds until they keep it:
//   pending  suggested, not answered yet: it shows on the confirm card (the Integrations page and Ask Slatebox) only
//   kept     the person kept it: the place shows a row for it, on slates where they invited that agent
//   notNow   the person said Not now (or removed it later): never offered again unless the tool changes
// A kept row runs nothing by itself: it opens Ask Slatebox replying to that agent (runs 'ask'), where that agent
// is asked like any ask. A tool whose definition changed since it was kept is not kept any more (its hash is
// part of the choice): the person looks at it again. Destructive tools are never suggested (suggestPlaces).
// Pure: shared by the server (places.suggested, places.keepSuggested, places.notNowSuggested, places.list) and the
// app (the confirm card).
import { PLACES, suggestPlaces } from './places.mjs'

export const CUSTOM_PLACE_LIMITS = Object.freeze({ perServer: 12, notNow: 200, label: 40 })
export const SUGGESTION_STATES = Object.freeze(['pending', 'kept', 'notNow'])

// A short, stable hash (FNV-1a, base 36): the same in Node and the browser, so an entry id never needs a lookup table.
function shortHash(value) {
  let hash = 0x811c9dc5
  for (const char of String(value)) {
    hash ^= char.codePointAt(0)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36)
}

/** One suggestion's key: its place and its tool ("present.menu|create_presentation"). */
export const suggestionKey = ({ place, tool }) => `${place}|${tool}`
const KEY = /^[a-z]+\.[A-Za-z]+\|[^|\s]{1,128}$/
export const isSuggestionKey = (key) => typeof key === 'string' && KEY.test(key) && Boolean(PLACES[key.split('|')[0]])

/** A server the person added by its address: an MCP integration with no gallery card (galleryId as the server reads it). */
export const isCustomServer = (integration) => Boolean(integration) && (integration.kind || 'mcp') === 'mcp' && !integration.galleryId

/** A tool's own words, for people: its title, else its name with its parts spaced ("create_presentation": "create presentation"). */
export function toolWords(tool) {
  const title = typeof tool?.title === 'string' ? tool.title.replace(/\s+/g, ' ').trim() : ''
  if (title) return title.slice(0, 60)
  return String(tool?.name || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 60)
}

/** The person's choices as stored on the integration (placeChoices), read safely. */
export function readChoices(raw) {
  const kept = Array.isArray(raw?.kept) ? raw.kept.filter((k) => k && isSuggestionKey(k.key)) : []
  const notNow = Array.isArray(raw?.notNow) ? raw.notNow.filter(isSuggestionKey) : []
  return { kept, notNow }
}

/**
 * The places suggested for one custom server's allowed tools, each with the person's answer:
 * [{ key, tool, toolTitle, verb, place, where, kind, state }] in suggestPlaces' order. Only an active custom server,
 * only tools the person allowed (consented to), never a destructive one or one that can spend money. A gallery server: [] (its card says where).
 */
export function placeSuggestions(integration) {
  if (!isCustomServer(integration) || integration.status !== 'active') return []
  const tools = (Array.isArray(integration.tools) ? integration.tools : [])
    .filter((tool) => tool && typeof tool.name === 'string' && tool.policy === 'allow' && !tool.destructive && !tool.money && tool.group !== 'destructive')
  const byName = new Map(tools.map((tool) => [tool.name, tool]))
  const { kept, notNow } = readChoices(integration.placeChoices)
  const suggested = suggestPlaces(tools.map((tool) => ({ name: tool.name, title: tool.title, kind: tool.group === 'lookup' ? 'lookup' : 'change' })))
  return suggested.slice(0, CUSTOM_PLACE_LIMITS.perServer).map((s) => {
    const tool = byName.get(s.tool)
    const key = suggestionKey(s)
    // Kept at this tool's definition: a tool that changed since is asked about again.
    const isKept = kept.some((k) => k.key === key && (k.hash ?? null) === (tool.hash ?? null))
    const state = isKept ? 'kept' : notNow.includes(key) ? 'notNow' : 'pending'
    return Object.freeze({ key, tool: s.tool, toolTitle: toolWords(tool), verb: s.verb, place: s.place, where: PLACES[s.place].where, kind: s.kind, state })
  })
}

/** The suggestions still waiting for an answer (the confirm card's rows). */
export const pendingSuggestions = (integration) => placeSuggestions(integration).filter((s) => s.state === 'pending')
/** What the person kept and is still bound (the places that show this server). */
export const keptSuggestions = (integration) => placeSuggestions(integration).filter((s) => s.state === 'kept')

/**
 * Keep: binds exactly the keys asked for, out of those suggested now (pending, kept, or answered Not now before: the
 * Integrations page keeps one again). rest 'notNow' (the confirm card): the other pending ones on the card become Not
 * now, so the card does not ask again; rest 'leave': they stay pending. A key that is not suggested now is refused
 * (unknown), nothing changed; so is none at all (empty).
 * → { choices, kept: [keys], notNow: [keys] } | { unknown: [keys] } | { empty: true }
 */
export function keepChoices(integration, keys, at = new Date(), { rest = 'notNow' } = {}) {
  const all = placeSuggestions(integration)
  const asked = [...new Set(Array.isArray(keys) ? keys : [])]
  if (!asked.length) return { empty: true }
  const unknown = asked.filter((key) => !all.some((s) => s.key === key))
  if (unknown.length) return { unknown }
  const tools = new Map((integration.tools || []).map((tool) => [tool.name, tool]))
  const keptNow = all.filter((s) => s.state === 'kept' || asked.includes(s.key))
  const notNowAdded = rest === 'leave' ? [] : all.filter((s) => s.state === 'pending' && !asked.includes(s.key)).map((s) => s.key)
  const { notNow } = readChoices(integration.placeChoices)
  const choices = {
    kept: keptNow.map((s) => ({ key: s.key, tool: s.tool, place: s.place, verb: s.verb, kind: s.kind, hash: tools.get(s.tool)?.hash ?? null, at })),
    notNow: [...new Set([...notNow.filter((key) => !asked.includes(key)), ...notNowAdded])].slice(-CUSTOM_PLACE_LIMITS.notNow),
    updatedAt: at,
  }
  return { choices, kept: asked, notNow: notNowAdded }
}

/**
 * Not now: the keys given (default: every pending one) are answered and never offered again; a kept one given here
 * is removed from its place (the Integrations page's Remove). → { choices, notNow: [keys] } | { unknown: [keys] }
 */
export function notNowChoices(integration, keys = null, at = new Date()) {
  const all = placeSuggestions(integration)
  const asked = keys === null || keys === undefined ? all.filter((s) => s.state === 'pending').map((s) => s.key) : [...new Set(Array.isArray(keys) ? keys : [])]
  const unknown = asked.filter((key) => !all.some((s) => s.key === key))
  if (unknown.length) return { unknown }
  const { kept, notNow } = readChoices(integration.placeChoices)
  const choices = {
    kept: kept.filter((k) => !asked.includes(k.key)),
    notNow: [...new Set([...notNow, ...asked])].slice(-CUSTOM_PLACE_LIMITS.notNow),
    updatedAt: at,
  }
  return { choices, notNow: asked }
}

/** A kept place's entry id ("x1a2b3c.present-menu-4d5e6f"): its server and its key, never a gallery card's. */
export function customEntryId(integrationId, key) {
  const [place, tool] = String(key).split('|')
  return `x${shortHash(integrationId)}.${place.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${shortHash(tool)}`
}
/** Whether an entry id is a kept custom place's (the server looks it up among the person's own). */
export const isCustomEntryId = (entryId) => typeof entryId === 'string' && /^x[a-z0-9]{1,8}\.[a-z0-9-]{1,40}$/.test(entryId)

/** A kept place's row label: "Ask Acme: create presentation", at most 40 characters. */
export function keptLabel(name, suggestion) {
  const who = String(name || 'agent').replace(/\s+/g, ' ').trim().slice(0, 24)
  const label = `Ask ${who}: ${suggestion.toolTitle}`
  return label.length <= CUSTOM_PLACE_LIMITS.label ? label : `${label.slice(0, CUSTOM_PLACE_LIMITS.label - 1).trimEnd()}…`
}

/**
 * The confirm cards Ask Slatebox shows (places.suggested servers): not for an agent this page removed from the slate
 * (`removed`: integrationIds), unless it is on the slate again (`roster`: the roster's entries, each with its
 * integrationId when it has one). Removed, the card asked about an agent that had just gone (r2w2-1213).
 */
export function placeCardsShown(servers, removed = [], roster = []) {
  const list = Array.isArray(servers) ? servers : []
  if (!Array.isArray(removed) || !removed.length) return list
  const back = new Set((Array.isArray(roster) ? roster : []).map((entry) => entry?.integrationId).filter(Boolean))
  const gone = new Set(removed.filter((id) => id && !back.has(id)))
  return gone.size ? list.filter((server) => !gone.has(server?.integrationId)) : list
}

/**
 * Whether the slate's roster gained an integration since it was last read (ids before, ids now): an agent invited after
 * Ask Slatebox opened, so its "Show <agent> in your menus?" card is read again without a reload (r2w4-1213 walk B: the
 * chat read places.suggested once, when it mounted, before the first invite). The first read (before null) is the
 * mount's own, never a second one.
 */
export function rosterGained(before, now) {
  if (!Array.isArray(before)) return false
  const had = new Set(before)
  return (Array.isArray(now) ? now : []).some((id) => id && !had.has(id))
}

/** The confirm card's words for one server's pending suggestions. */
export function confirmWords(name, pending) {
  const who = String(name || 'This agent').replace(/\s+/g, ' ').trim().slice(0, 40)
  const n = Array.isArray(pending) ? pending.length : 0
  // places, not rows: two tools suggested for Ask Slatebox's suggestions are one place
  const places = new Set((Array.isArray(pending) ? pending : []).map((s) => s?.place || s)).size
  return {
    title: `Show ${who} in your menus?`,
    about: places === 1
      ? `${who} has ${n === 1 ? 'a tool that fits' : 'tools that fit'} one place in Slatebox. Nothing shows there until you keep ${n === 1 ? 'it' : 'them'}.`
      : `${who} has tools that fit ${places} places in Slatebox. Nothing shows there until you keep them.`,
    how: `A kept place opens Ask Slatebox, replying to ${who}, on slates where you invited it. Nothing runs until you ask.`,
    keep: (count) => (count === 0 ? 'Keep' : count === n ? (n === 1 ? 'Keep' : 'Keep all') : `Keep ${count}`),
    notNow: 'Not now',
  }
}

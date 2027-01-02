// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Agent places (owner, 2026-12-03: "gamma should be an option when clicking present"; "any MCP
// connection may need to be labeled and bound to certain parts of the Slatebox UI"): a fixed list of
// places in Slatebox where a connected agent can show up, such as the Present menu or Export > Save to.
// The places are code and never change at run time; which agent shows where is data: each gallery card
// declares its entries (card.places), checked by agent-plans.mjs checkPlaces before it is offered.
//
// Each place says what may show there:
//   kinds   what an entry there may be: write (a known change made from the slate, on a card),
//           read (a known lookup), native (a built-in Slatebox action), embed, recipe
//   sends   what an entry there may send out: maySee (the notes its agent may see, frozen when
//           asked), slateFile (the slate itself, as a file), selection, none
//   lands   where its result may land: link-note (a note with the link), embed-note, present-step,
//           file, notes, linked-notes, image-note, recipe ('*': anything)
//   max     at most this many entries shown there
//   discover  at most this many "Connect X" rows when nothing is connected (0: none)
//   slateless  the place is not on a slate (Library > Recipes): places.listLibrary lists it with no shareId, and
//           places.run answers its install wizard's link before looking at the slate it was given
//   connectMore  the place keeps its Connect rows behind one Connect more menu (Export > Send to), so it offers
//           every tool not connected yet, one row each, up to max, and discover does not cut them (TEST, small train
//           5: Gamma and Google took both rows and Canva, the third, never showed)
// Shared by the server (places.list, places.run) and the app (the one renderer).

const freeze = (place) => Object.freeze({ ...place, kinds: Object.freeze(place.kinds), sends: Object.freeze(place.sends), lands: Object.freeze(place.lands) })

export const PLACES = Object.freeze({
  'present.menu': freeze({ where: 'Present menu', kinds: ['write', 'native'], sends: ['maySee', 'slateFile'], lands: ['link-note', 'embed-note', 'present-step'], max: 3, discover: 2 }),
  'present.step': freeze({ where: 'Presentation step picker', kinds: ['embed'], sends: ['none'], lands: ['present-step'], max: 4, discover: 0 }),
  'export.saveTo': freeze({ where: 'Export > Save to', kinds: ['write', 'native'], sends: ['slateFile', 'maySee'], lands: ['link-note', 'embed-note', 'file'], max: 6, discover: 2, connectMore: true }),
  'import.from': freeze({ where: '+ menu > Import; Import a diagram', kinds: ['read', 'native'], sends: ['none'], lands: ['notes', 'linked-notes'], max: 6, discover: 2 }),
  'make.picture': freeze({ where: 'Make infographic / picture', kinds: ['write', 'native'], sends: ['selection', 'maySee'], lands: ['image-note', 'link-note'], max: 3, discover: 1 }),
  'note.menu': freeze({ where: 'Note menu (stylebar)', kinds: ['write', 'read'], sends: ['selection'], lands: ['link-note', 'notes'], max: 4, discover: 0 }),
  'ask.suggest': freeze({ where: 'Ask Slatebox suggestions', kinds: ['write', 'read'], sends: ['maySee', 'selection', 'none'], lands: ['*'], max: 3, discover: 1 }),
  'library.recipe': freeze({ where: 'Library > Recipes', kinds: ['recipe'], sends: ['none'], lands: ['recipe'], max: 6, discover: 1, slateless: true }),
})
export const PLACE_IDS = Object.freeze(Object.keys(PLACES))

// What an entry does, in one word: used to suggest places for a custom server's tools and to match
// Ask Slatebox's words, never to route a call (an entry names its own change, lookup or action).
export const PLACE_VERBS = Object.freeze(['deck', 'doc', 'save', 'import', 'picture', 'lookup', 'embed'])

// ---------- Suggested places for a custom server's tools (a person confirms) ----------
// A server added by its address has no gallery card, so nothing says where its tools belong. Slatebox
// suggests places from each tool's own words and kind (classifyTool: lookup, change, destructive), one
// PLACE_VERBS word each, and a person confirms each one before it shows anywhere. Never a destructive tool:
// those never get a one-click row, suggested or not. Words only: a suggestion is never a route.
const VERB_WORDS = Object.freeze([
  ['deck', ['deck', 'decks', 'slide', 'slides', 'presentation', 'presentations', 'present']],
  ['doc', ['doc', 'docs', 'document', 'documents', 'page', 'pages', 'webpage', 'article', 'report']],
  ['picture', ['picture', 'pictures', 'image', 'images', 'graphic', 'graphics', 'illustration', 'photo', 'art', 'render']],
  ['import', ['import', 'fetch', 'pull', 'load', 'bring']],
  ['save', ['save', 'upload', 'export', 'store', 'backup', 'publish']],
  ['embed', ['embed', 'embeds', 'iframe']],
  ['lookup', ['search', 'find', 'lookup', 'look', 'get', 'list', 'read', 'query', 'describe']],
])
// Where each verb is suggested, for a change and for a lookup (only places that take that kind).
const VERB_PLACES = Object.freeze({
  deck: Object.freeze({ change: ['present.menu', 'ask.suggest'], lookup: [] }),
  doc: Object.freeze({ change: ['export.saveTo', 'ask.suggest'], lookup: [] }),
  picture: Object.freeze({ change: ['make.picture', 'note.menu'], lookup: [] }),
  import: Object.freeze({ change: [], lookup: ['import.from'] }),
  save: Object.freeze({ change: ['export.saveTo'], lookup: [] }),
  embed: Object.freeze({ change: [], lookup: [] }),
  lookup: Object.freeze({ change: [], lookup: ['ask.suggest'] }),
})
const toolWords = (tool) => `${tool?.name || ''} ${tool?.title || ''}`.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

// A lookup's own words come first for a lookup ("search docs" looks something up; it makes no doc).
const LOOKUP_FIRST = Object.freeze(['import', 'lookup'])

/** The PLACE_VERBS word a tool's own name and title say, or null (first match by VERB_WORDS order; a lookup's own first). */
export function verbOfTool(tool) {
  const words = new Set(toolWords(tool))
  const lookup = tool?.kind === 'lookup' || tool?.group === 'lookup'
  const order = lookup ? [...VERB_WORDS.filter(([verb]) => LOOKUP_FIRST.includes(verb)), ...VERB_WORDS.filter(([verb]) => !LOOKUP_FIRST.includes(verb))] : VERB_WORDS
  for (const [verb, says] of order) if (says.some((word) => words.has(word))) return verb
  return null
}

/**
 * Suggested places for a custom server's tools: [{ tool, verb, place, kind, confirm: true }], each place one that
 * takes the tool's kind (a change: write; a lookup: read). tools: [{ name, title?, kind: 'lookup'|'change'|'destructive' }]
 * (normalizeTools' groups). Destructive tools, tools that can spend money, and tools whose words say no verb, get none. Nothing here is saved
 * or shown: a person confirms each one first.
 */
export function suggestPlaces(tools = []) {
  const out = []
  for (const tool of Array.isArray(tools) ? tools.slice(0, 200) : []) {
    const kind = tool?.kind === 'lookup' || tool?.group === 'lookup' ? 'lookup' : tool?.kind === 'change' || tool?.group === 'change' ? 'change' : null
    if (!kind || tool?.destructive || tool?.money || tool?.kind === 'destructive' || typeof tool?.name !== 'string') continue
    const verb = verbOfTool(tool)
    if (!verb) continue
    for (const place of VERB_PLACES[verb][kind]) {
      const want = kind === 'lookup' ? 'read' : 'write'
      if (!PLACES[place].kinds.includes(want)) continue
      out.push(Object.freeze({ tool: tool.name, verb, place, kind: want, confirm: true }))
    }
  }
  return Object.freeze(out)
}

// An entry's state for one person on one slate (places.list), in the order they are shown:
//   ready      its agent is on this slate, invited by this person, and may run it now
//   needs-see  ready, but its agent may see only what is typed and the entry sends notes: It may see
//              must be changed first, on purpose (never silently)
//   paused     its agent's tools changed since they were allowed: look at them again first
//   invite     this person connected the agent, but it is not on this slate yet: running it invites it
//   connect    nothing connected yet (only with discover: true; at most the place's discover count)
//   unset      a built-in integration this server has not set up yet (Canva with no integration
//              entered): shown like a Connect row, with its hint saying so, and nothing to click through to
export const PLACE_STATES = Object.freeze(['ready', 'needs-see', 'paused', 'invite', 'connect', 'unset'])

// Files an entry may offer (Drive's picture, PDF or slate file; a design or graphic for a picture).
export const PLACE_FORMATS = Object.freeze(['png', 'pdf', 'svg', 'slate', 'design', 'graphic'])

// What an entry offering one format sends, in its card's words (Canva's design and graphic).
export const PLACE_FORMAT_SENDS = Object.freeze({
  design: 'This slate\'s notes as a PowerPoint file (its presentation\'s slides, when it has one)',
  graphic: 'A picture of this slate',
})

export const PLACE_LIMITS = Object.freeze({ label: 40, entriesPerCard: 12, formats: 4 })

// Words an entry's title may be filled from (a click has no planner words: Gamma's title is the slate's name).
export const PLACE_TITLES = Object.freeze(['{slate}'])

// Small browser-only steps an entry may name (drawing the PNG, Google's Picker), registered once by
// the app's enterprise code: the only per-vendor code in the app, behind the one renderer.
export const PLACE_CLIENT_HOOKS = Object.freeze(['render', 'google.picker', 'miro.picker'])

// An import entry may name the read action that lists what to pick from (Canva's designs: canva.designs,
// answering { connected, status, designs: [{ id, title, url? }], continuation }); the one picker renders it
// and runs the entry's action with the id picked. Data, never per-vendor code.
export const PLACE_PICK = /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*){1,3}$/

// How each pick action answers, as data (owner, 2026-12-04: "import from Canva" shows the list in Ask
// Slatebox): the list it answers (list), each item's id, title and thumbnail fields, the input field the
// entry's action takes the picked id as (arg), the word for one item (noun), whether the action builds on
// the open slate only (slate: it needs shareId), and the read action that says, without calling the vendor,
// whether the person can pick here now (status: it answers configured/enabled/on and connected; Canva's
// state comes from its own native card). The one picker (Import a diagram, Ask Slatebox's picker card) and
// places.list read this; no vendor code anywhere else. queryMax: the pick action's longest query, where under 120.
export const PLACE_PICK_SHAPES = Object.freeze({
  'canva.designs': Object.freeze({ list: 'designs', id: 'id', title: 'title', thumbnail: 'thumbnail', arg: 'design', noun: 'design', more: 'continuation' }),
  'miro.boards': Object.freeze({ list: 'boards', id: 'id', title: 'name', arg: 'board', noun: 'board', status: 'miro.status', queryMax: 60 }),
  'live.zoom.meetings': Object.freeze({ list: 'meetings', id: 'uuid', title: 'topic', when: 'startTime', arg: 'uuid', noun: 'meeting', slate: true, status: 'live.zoom.importReady' }),
})

/**
 * A pick entry's state from its status action's answer (PLACE_PICK_SHAPES[pick].status): unset where the
 * server has not set it up or turned it off (configured, enabled or on false), ready once the person is
 * connected, else connect. null for anything else (the caller reads the integration row as before).
 */
export function pickStateOf(answer) {
  if (!answer || typeof answer !== 'object') return null
  if (answer.configured === false || answer.enabled === false || answer.on === false) return 'unset'
  if (answer.connected === true) return 'ready'
  if (answer.connected === false) return 'connect'
  return null
}

/** One entry's id across every surface: the card's id and the entry's key ("gamma.gamma-deck"). */
export const entryIdOf = (cardId, key) => `${cardId}.${key}`

/** { cardId, key } from an entry id, or null when it is not one. */
export function parseEntryId(entryId) {
  const match = typeof entryId === 'string' ? /^([a-z0-9]{1,40})\.([a-z0-9-]{1,40})$/.exec(entryId) : null
  return match ? { cardId: match[1], key: match[2] } : null
}

/** What an entry is, by what it names: a recipe from the catalog, a native action, a known change, or a known lookup. */
export const entryKind = (entry) => (entry?.recipe ? 'recipe' : entry?.action ? 'native' : entry?.write ? 'write' : entry?.intent ? 'read' : null)

// Library > Recipes (library.recipe): an entry names one recipe of the catalog by its id
// (enterprise/common/recipes/catalog.mjs). It runs nothing and sends nothing: its row opens that recipe's
// install wizard, where the person connects the tool inline, picks, previews and turns it on themselves.
export const PLACE_RECIPE = /^[a-z0-9-]{1,40}$/
/** The install wizard of one catalog recipe (web/app InstallRecipe.jsx, recipes.install). */
export const recipeInstallHref = (recipe) => (typeof recipe === 'string' && PLACE_RECIPE.test(recipe) ? `/recipes/install/${recipe}` : null)

/**
 * What an entry sends out, by the change it names: the notes its agent may see (a change made from
 * them: write.content), the slate itself (write.sends 'slate', or a native action on the slate), or
 * nothing (a lookup), or the selected notes only (place: one that takes the selection and not what an agent
 * may see, the note menu). null: a change whose arguments only a planner could fill, which no click has.
 */
export function entrySends(entry, write = null, place = null) {
  if (entry?.recipe) return 'none'
  // A place that acts only on what is selected (the note menu): a change made from notes sends the selected ones.
  const at = place ? PLACES[place] : null
  if (write?.content && at && at.sends.includes('selection') && !at.sends.includes('maySee')) return 'selection'
  if (entry?.intent && !entry.write && !entry.action) return 'none'
  if (write?.content) return 'maySee'
  if (write?.sends === 'slate') return 'slateFile'
  // A built-in import (Import from Canva) brings something in and sends nothing from the slate.
  if (entry?.action && !entry.write && entry.verb === 'import') return 'none'
  if (entry?.action && !entry.write) return 'slateFile'
  return null
}

/** The cards' checked entries for one place, in the cards' order: [{ card, entry, entryId }]. */
export function entriesFor(cards = [], place) {
  const out = []
  for (const card of cards) {
    for (const entry of Array.isArray(card?.places) ? card.places : []) {
      if (entry.place === place) out.push({ card, entry, entryId: entryIdOf(card.id, entry.key) })
    }
  }
  return out
}

/** An entry's title from its template and the slate's name ('{slate}'), or null. */
export function entryTitle(entry, slateName) {
  if (entry?.title !== '{slate}') return null
  const name = String(slateName ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
  return name || 'Untitled slate'
}

// ---------- Save to by name (Ask Slatebox's "export to Canva", MCP save_to) ----------
// A destination a person or an agent names in words is found among a place's entries by their own data
// (the card's name and the entry's label: "Canva design", "Google Docs"), never by vendor code here.

// Words that say nothing about where: dropped before matching.
const DESTINATION_FILLER = new Set(['a', 'an', 'the', 'my', 'our', 'your', 'this', 'it', 'as', 'to', 'in', 'into', 'on', 'onto', 'new', 'one', 'copy', 'version', 'file', 'account', 'please', 'slate', 'of', 'from', 'for', 'me'])
// The same word written another way ("doc" and "docs", "web page" and "webpage", "image" and "graphic").
const DESTINATION_SAME = Object.freeze({ docs: 'doc', document: 'doc', documents: 'doc', slide: 'slides', deck: 'slides', presentation: 'slides', webpage: 'web', website: 'web', site: 'web', page: 'web', image: 'graphic', picture: 'graphic', png: 'graphic', designs: 'design', graphics: 'graphic' })

/** The words of a destination, as matching reads them: lower case, filler dropped, one spelling per word. */
export function destinationWords(text) {
  return String(text ?? '').toLowerCase().replace(/[’']s\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
    .filter((word) => word && !DESTINATION_FILLER.has(word))
    .map((word) => DESTINATION_SAME[word] || word)
}

/**
 * The entry a destination in words names, among one place's entries (places.list rows, in their order):
 * { entry, others } where others are the entries that match as well (another Canva format, say), or null
 * when none does. An entry matches when a word names its agent (its system, "Canva"); then the more of
 * the words its label holds ("graphic", "doc"), the better; on a tie the first entry wins.
 */
export function matchSaveTo(entries, words) {
  const asked = destinationWords(words)
  if (!asked.length) return null
  const scored = []
  for (const [index, entry] of (Array.isArray(entries) ? entries : []).entries()) {
    if (!entry || typeof entry !== 'object') continue
    const system = destinationWords(entry.system || entry.cardId || '')
    const label = destinationWords(entry.label || '')
    const own = new Set([...label, ...destinationWords(entry.cardId || '')])
    // Naming its agent counts most (Gamma), then each word of its own label (graphic, doc); a word
    // that is neither counts against it.
    const bySystem = asked.filter((word) => system.includes(word)).length
    const byLabel = asked.filter((word) => !system.includes(word) && own.has(word)).length
    if (!bySystem && !byLabel) continue
    const missing = asked.length - bySystem - byLabel
    scored.push({ entry, index, score: bySystem * 4 + byLabel * 3 - missing })
  }
  if (!scored.length) return null
  scored.sort((a, b) => b.score - a.score || a.index - b.index)
  const best = scored[0]
  return { entry: best.entry, others: scored.slice(1).filter((s) => s.score === best.score || (s.entry.cardId && s.entry.cardId === best.entry.cardId)).map((s) => s.entry) }
}

// A native entry an agent runs (Save to Canva, Google Docs or Slides): a pending card for its person,
// shown in their Ask Slatebox and on the slate, which only they approve. It waits this long.
export const PLACE_PENDING_MS = 24 * 60 * 60 * 1000
export const PLACE_PENDING_MAX = 20

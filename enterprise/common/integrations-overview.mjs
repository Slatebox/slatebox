// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Integrations page's model (owner, 2026-12-02, on /integrations: "could these be tabs? or
// something? hard to have a higher order view here"). Pure: everything the page asks the server
// (integrations.list, google.status, linear.status, vanta.status, evidence.destinations,
// recipes.catalog, recipes.mine, connectors.gallery) goes in, and out come
// - one tile per vendor: a vendor's own connection (Linear and GitHub for recipes, Google, Slack) and
//   its agent (the gallery card, or the connected row) are one tile, so nothing is listed twice;
// - each tile's status, the worst of its parts (needs attention, connected, can connect, not set up);
// - the overview strip's counts and the Needs attention chips, each with the fix it runs;
// - which tiles each tab shows (Connected, Agents, Recipes, Compliance, Browse all), and what is left
//   to connect under Connected and Agents;
// - the tab the page opens on when the address names none (defaultTab);
// - the page's address: ?tab= ?open= ?q= ?connect= and the older #fragments, read and written.
// Page headings come from CATEGORIES, never from the gallery's GROUPS labels: the page never names a
// plan (scripts/selfhost-options.spec.mjs: no "Business" on a self-hosted install's page).
// Education (owner's plan, 2026-12-03): tiles only for what works on this server today, built from data
// (imports/api/common/education.mjs educationTiles): school Google and Microsoft sign-in where set up,
// Share to Classroom, and Google Drive, Docs and Slides where the Google tile is on. Each opens a real
// place (the /schools page, or the Google tile's sheet); none counts as connected or needs attention.
import { educationTiles } from '/imports/api/common/education.mjs'

export const TABS = Object.freeze([
  { id: 'connected', label: 'Connected' },
  { id: 'agents', label: 'Agents' },
  { id: 'recipes', label: 'Recipes' },
  { id: 'compliance', label: 'Compliance' },
  { id: 'browse', label: 'Browse all' },
])
const TAB_IDS = new Set(TABS.map((t) => t.id))

export const CATEGORIES = Object.freeze([
  { id: 'work', label: 'Work tools' },
  { id: 'code', label: 'Code' },
  { id: 'docs', label: 'Docs & chat' },
  { id: 'meetings', label: 'Meetings' },
  { id: 'education', label: 'Education' },
  { id: 'automation', label: 'Automation' },
  { id: 'compliance', label: 'Compliance' },
  { id: 'open', label: 'Agents that need no account' },
  { id: 'custom', label: 'Your own agents' },
])
const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]))

// A vendor's place on the page, by its card id first, then by the gallery group it sits in.
const CATEGORY_BY_ID = Object.freeze({
  github: 'code',
  google: 'docs', googledrive: 'docs', slack: 'docs',
  zoom: 'meetings', granola: 'meetings', calendly: 'meetings', googlecalendar: 'meetings',
  n8n: 'automation', zapier: 'automation', make: 'automation', webhooks: 'automation',
  vanta: 'compliance',
})
const CATEGORY_BY_GROUP = Object.freeze({ work: 'work', business: 'work', dev: 'code', workspace: 'docs', design: 'docs', research: 'open', web: 'open' })

/** The page category of a gallery card, a connected row or a tile. */
export function categoryOf(card) {
  if (!card || typeof card !== 'object') return 'work'
  const id = typeof card.id === 'string' ? card.id : card.galleryId
  if (card.compliance || (typeof id === 'string' && id.startsWith('compliance:'))) return 'compliance'
  if (typeof id === 'string' && Object.hasOwn(CATEGORY_BY_ID, id)) return CATEGORY_BY_ID[id]
  if (card.custom) return 'custom'
  return CATEGORY_BY_GROUP[card.group] || 'work'
}

export const categoryLabel = (id) => CATEGORY_LABEL[id] || CATEGORY_LABEL.work

// A gallery card whose tile has another name (Google Drive's agent is the Google tile).
const TILE_OF = Object.freeze({ googledrive: 'google' })
export const tileIdOf = (galleryId) => TILE_OF[galleryId] || galleryId

// The Google tile's siblings: their own agents on the same Google account.
export const GOOGLE_SIBLINGS = Object.freeze(['gmail', 'googlecalendar', 'googledocs', 'googlesheets', 'googlechat'])

export const NOT_SET_UP_HERE = 'Not set up here · Set up in Admin › AI control › Integration apps'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

// ---------- parts ----------
// Each part: { kind: 'native' | 'agent' | 'compliance' | 'recipes', state, caption?, fix?, row?, card? }
// state: 'attention' | 'connected' | 'available' | 'unset'; recipes parts carry no state of their own.

const FIX = Object.freeze({
  linear: { label: 'Connect again', pill: 'Connect again', rank: 0 },
  google: { label: 'Connect again', pill: 'Connect again', rank: 0 },
  vanta: { label: 'Connect again', pill: 'Connect again', rank: 0 },
  canva: { label: 'Connect again', pill: 'Connect again', rank: 0 },
  compliance: { label: 'Connect again', pill: 'Connect again', rank: 0 },
  signIn: { label: 'Sign in again', pill: 'Needs sign-in', rank: 0 },
  review: { label: 'Review tools', pill: 'Tools changed', rank: 1 },
  resume: { label: 'Resume', pill: 'Recipes paused', rank: 2 },
})
const fixOf = (kind, extra = {}) => ({ kind, ...FIX[kind], ...extra })

function agentPart(row) {
  const slates = row.slateCount ? `On ${plural(row.slateCount, 'slate', 'slates')}` : 'On no slate yet'
  const caption = ['Agent', slates, row.actWithoutAsking ? 'Acts without asking' : ''].filter(Boolean).join(' · ')
  if (row.status === 'active') return { kind: 'agent', state: 'connected', row, caption }
  if (row.status === 'paused') return { kind: 'agent', state: 'attention', row, caption, fix: fixOf('review', { integrationId: row.integrationId }) }
  return { kind: 'agent', state: 'attention', row, caption, fix: fixOf('signIn', { integrationId: row.integrationId }) }
}

function googlePart(google, row) {
  if (!google.configured) return { kind: 'native', vendor: 'google', state: 'unset' }
  if (!row) return { kind: 'native', vendor: 'google', state: 'available', connect: 'google' }
  const drive = row.slateCount ? `Drive agent on ${plural(row.slateCount, 'slate', 'slates')}` : ''
  const caption = [google.account || 'Google account', drive].filter(Boolean).join(' · ')
  if (row.status === 'active') return { kind: 'native', vendor: 'google', state: 'connected', row, caption }
  return { kind: 'native', vendor: 'google', state: 'attention', row, caption, fix: fixOf('google') }
}

function linearPart(linear) {
  if (!linear.configured) return { kind: 'native', vendor: 'linear', state: 'unset' }
  if (linear.status === 'needs_sign_in') return { kind: 'native', vendor: 'linear', state: 'attention', fix: fixOf('linear') }
  if (linear.connected) return { kind: 'native', vendor: 'linear', state: 'connected', caption: ['Recipes', linear.workspace].filter(Boolean).join(' · ') }
  return { kind: 'native', vendor: 'linear', state: 'available', connect: 'linear' }
}

// Canva (its Connect API, enterprise/server/canva): Save to and Import from Canva. Not set up on this
// server: everyone is told so in plain words (shown, not hidden: its Save to and Import rows say the same),
// with no Connect button anywhere.
export const CANVA_NOT_SET_UP = 'Canva isn\'t set up on this server yet'
function canvaPart(canva) {
  if (!canva.configured) return { kind: 'native', vendor: 'canva', state: 'unset', caption: CANVA_NOT_SET_UP, everyone: true }
  if (canva.status === 'needs_sign_in') return { kind: 'native', vendor: 'canva', state: 'attention', caption: 'Save to and import', fix: fixOf('canva') }
  if (canva.connected) return { kind: 'native', vendor: 'canva', state: 'connected', caption: 'Save to and import' }
  return { kind: 'native', vendor: 'canva', state: 'available', connect: 'canva' }
}

function githubPart(recipes) {
  if (recipes.some((r) => r.connected)) return { kind: 'native', vendor: 'github', state: 'connected', caption: 'Recipes' }
  // GitHub connects inside a recipe's setup; with no app on this server there is nothing to connect.
  if (!recipes.some((r) => r.connectUrl)) return { kind: 'native', vendor: 'github', state: 'unset' }
  return { kind: 'native', vendor: 'github', state: 'available', connect: 'open' }
}

function compliancePart(tool, fixKind) {
  const caption = ['Evidence', tool.account].filter(Boolean).join(' · ')
  if (tool.status === 'needs_reconnect' || tool.status === 'needs_sign_in') return { kind: 'compliance', state: 'attention', caption, fix: fixOf(fixKind) }
  if (tool.connected) return { kind: 'compliance', state: 'connected', caption }
  return { kind: 'compliance', state: 'available', connect: 'open' }
}

const STATE_RANK = { attention: 0, connected: 1, available: 2, unset: 3 }
const worst = (parts) => parts.filter((p) => p.state).sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state])[0]?.state || 'unset'

// What the primary button does for a tile that can connect: the one way it connects, else its sheet.
function connectAction(parts) {
  const ways = parts.filter((p) => p.state === 'available')
  if (ways.length !== 1) return { label: 'Connect', kind: 'open' }
  const [part] = ways
  if (part.kind === 'agent') return { label: 'Connect', kind: 'agent', card: part.card }
  if (part.connect === 'google' || part.connect === 'linear' || part.connect === 'canva') return { label: 'Connect', kind: part.connect }
  return { label: 'Connect', kind: 'open' }
}

function finish(tile) {
  const status = worst(tile.parts)
  const attention = tile.parts.filter((p) => p.state === 'attention').sort((a, b) => a.fix.rank - b.fix.rank)[0] || null
  let statusText = ''
  let primaryAction = null
  let caption = tile.job || ''
  if (status === 'attention') {
    statusText = attention.fix.pill
    primaryAction = { label: attention.fix.label, fix: attention.fix }
    caption = attention.caption || tile.job || ''
  } else if (status === 'connected') {
    statusText = 'Connected'
    primaryAction = { label: 'Manage', kind: 'open' }
    caption = tile.parts.filter((p) => p.state === 'connected' && p.caption).map((p) => p.caption).join(' · ')
  } else if (status === 'available') {
    primaryAction = tile.action ? { ...tile.action } : tile.link ? { label: tile.link.label, kind: 'tab', tab: tile.link.tab } : connectAction(tile.parts)
  } else {
    caption = tile.parts.find((p) => p.state === 'unset' && p.caption)?.caption || NOT_SET_UP_HERE
  }
  return { ...tile, status, statusText, primaryAction, caption, fix: attention?.fix || null }
}

/**
 * Every tile the page can show, its counts and the Needs attention list.
 * integrations: integrations.list rows; google, linear, vanta: their status answers (null: off or
 * unknown); compliance: evidence.destinations; catalog: { state, recipes } (useCatalog);
 * mine: recipes.mine ({ paused, count }); gallery: connectors.gallery ({ cards, notSetUp });
 * education: { signIn: the sign-in services set up here, classroom: Google Classroom set up here for this person } (null: no Education tiles).
 * A member never gets a tile (or a part) that is not set up on this server: only an admin can do
 * anything about it. On a self-hosted install no tile carries a cost line.
 */
export function buildTiles({ integrations = [], google = null, linear = null, canva = null, vanta = null, compliance = null, catalog = null, mine = null, gallery = null, education = null, selfHost = false, isAdmin = false } = {}) {
  const tiles = new Map()
  const tile = (id, base) => {
    if (!tiles.has(id)) tiles.set(id, { id, parts: [], featured: false, job: '', keywords: [], ...base })
    return tiles.get(id)
  }
  const fromCard = (card) => ({
    name: card.name, logoCard: card, card, category: categoryOf(card), featured: Boolean(card.featured), job: card.job || '',
    keywords: [...(Array.isArray(card.keywords) ? card.keywords : [])].filter((k) => typeof k === 'string'),
    cost: selfHost ? null : (card.cost || null),
  })
  const rows = Array.isArray(integrations) ? integrations : []

  // the gallery: each card a tile with its agent part, to connect
  for (const card of gallery?.cards || []) {
    if (!card?.id) continue
    tile(tileIdOf(card.id), fromCard(card)).parts.push({ kind: 'agent', state: 'available', card })
  }
  for (const card of gallery?.notSetUp || []) {
    if (!card?.id) continue
    tile(tileIdOf(card.id), fromCard(card)).parts.push({ kind: 'agent', state: 'unset', card })
  }

  // connected agents (and Slack): the row replaces its card's part; a pasted address is its own tile
  for (const row of rows) {
    if (!row || row.kind === 'google') continue
    const wanted = row.galleryId ? tileIdOf(row.galleryId) : row.integrationId
    const taken = tiles.get(wanted)?.parts.some((p) => p.kind === 'agent' && p.row)
    const id = taken ? row.integrationId : wanted
    const existing = tiles.get(id)
    const t = existing || tile(id, { name: row.name, logoCard: row, category: row.galleryId ? categoryOf({ id: row.galleryId, group: row.group }) : 'custom', custom: !row.galleryId, job: row.host || '' })
    t.parts = t.parts.filter((p) => p.kind !== 'agent')
    t.parts.push(agentPart(row))
    if (!existing) t.name = row.name
  }

  // Google: the account (Drive, Docs, the Drive agent) is one tile
  if (google?.enabled) {
    const row = rows.find((r) => r?.kind === 'google') || null
    const t = tile('google', { name: 'Google Drive and Docs', logoCard: 'googledrive', category: 'docs', job: 'Drive, Docs and the Drive agent', keywords: ['drive', 'docs', 'sheets'], cost: selfHost ? null : 'Uses your Google account' })
    t.parts.push(googlePart(google, row))
  }

  // Linear for recipes beside Linear's agent
  if (linear?.enabled) {
    const t = tile('linear', { name: 'Linear', logoCard: 'linear', category: 'work', job: 'Issues' })
    t.parts.push(linearPart(linear))
  }

  // Canva: Save to and Import from Canva, on its Connect API
  if (canva?.enabled) {
    const t = tile('canva', { name: 'Canva', logoCard: 'canva', category: 'docs', job: 'Designs', keywords: ['design', 'graphic', 'presentation'], cost: selfHost ? null : 'Uses your Canva account' })
    t.parts.push(canvaPart(canva))
  }

  // recipes: GitHub connects for recipes inside a recipe's setup; each vendor lists what it powers
  const recipes = catalog?.state === 'on' && Array.isArray(catalog.recipes) ? catalog.recipes : []
  const githubRecipes = recipes.filter((r) => r.integration === 'github')
  if (githubRecipes.length) {
    tile('github', { name: 'GitHub', logoCard: 'github', category: 'code', job: 'Code and issues' }).parts.push(githubPart(githubRecipes))
  }
  for (const vendor of ['github', 'linear', 'slack', 'google']) {
    const list = recipes.filter((r) => r.integration === vendor)
    if (list.length && tiles.has(vendor)) tiles.get(vendor).parts.push({ kind: 'recipes', vendor, count: list.length, connected: list.some((r) => r.connected) })
  }
  if (recipes.some((r) => !r.integration)) {
    const t = tile('webhooks', { name: 'Webhooks and schedules', logoCard: null, category: 'automation', job: 'Recipes that run on a schedule or a webhook', link: { label: 'See recipes', tab: 'recipes' } })
    t.parts.push({ kind: 'recipes', vendor: null, state: 'available', count: recipes.filter((r) => !r.integration).length })
  }

  // compliance: Vanta on its own service, then every other tool signed-off versions go to
  if (vanta?.enabled) {
    if (vanta.configured && vanta.sendable) {
      tile('vanta', { name: 'Vanta', logoVendor: 'vanta', category: 'compliance', compliance: true, job: 'Evidence' }).parts.push(compliancePart(vanta, 'vanta'))
    } else if (!vanta.configured) {
      tile('vanta', { name: 'Vanta', logoVendor: 'vanta', category: 'compliance', compliance: true, job: 'Evidence' }).parts.push({ kind: 'compliance', state: 'unset' })
    }
  }
  if (compliance?.enabled && compliance.ready) {
    for (const tool of compliance.destinations || []) {
      if (!tool?.id || tool.id === 'vanta') continue
      const target = tool.target?.label ? `Sends to ${String(tool.target.label).toLowerCase()}` : 'Evidence'
      tile(`compliance:${tool.id}`, { name: tool.name, logoVendor: tool.id, category: 'compliance', compliance: true, destination: tool.id, job: target })
        .parts.push(compliancePart(tool, 'compliance'))
    }
  }

  // Education: what works here today, each a way in (never a connection of its own)
  if (education) {
    const googleOn = tiles.get('google')?.parts.some((p) => p.kind === 'native' && p.state !== 'unset') || false
    for (const edu of educationTiles({ signIn: education.signIn, google: googleOn, classroom: education.classroom === true })) {
      tile(edu.id, { name: edu.name, logoCard: edu.logoCard, category: 'education', education: true, job: edu.job, keywords: edu.keywords, action: edu.action })
        .parts.push({ kind: 'guide', state: 'available' })
    }
  }

  // members never see what only an admin can set up
  let list = [...tiles.values()]
  if (!isAdmin) {
    list = list.map((t) => ({ ...t, parts: t.parts.filter((p) => p.state !== 'unset' || p.everyone) })).filter((t) => t.parts.length)
  }
  const done = list.map(finish)

  const attention = done.filter((t) => t.status === 'attention')
    .map((t) => ({ tileId: t.id, name: t.name, label: t.fix.label, fix: t.fix, rank: t.fix.rank }))
  const recipeCount = Number(mine?.count) || 0
  // the person's own switch (Profile › Pause all my recipes): nothing of theirs runs until they resume
  if (mine?.paused) attention.push({ tileId: null, name: 'Recipes paused', label: 'Resume', fix: fixOf('resume'), rank: FIX.resume.rank })
  attention.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))

  const counts = {
    connected: done.filter((t) => t.status === 'connected' || t.status === 'attention').length,
    attention: attention.length,
    recipes: recipeCount,
    agents: done.filter((t) => t.parts.some((p) => p.kind === 'agent' && p.row)).length,
  }
  return { tiles: done, counts, attention }
}

/** The overview strip's line: "6 connected · 1 needs attention · 4 recipes run for you · 3 agents". */
export function overviewText(counts = {}) {
  const parts = [`${counts.connected || 0} connected`]
  if (counts.attention) parts.push(`${counts.attention} ${counts.attention === 1 ? 'needs' : 'need'} attention`)
  if (counts.recipes) parts.push(counts.recipes === 1 ? '1 recipe runs for you' : `${counts.recipes} recipes run for you`)
  if (counts.agents) parts.push(plural(counts.agents, 'agent', 'agents'))
  return { line: parts.join(' · '), allWell: !counts.attention && counts.connected ? 'Everything is working.' : '' }
}

/** The chips the strip shows: up to 4, else 3 and "+N more" (which opens Connected). */
export function attentionChips(attention = [], max = 4) {
  if (attention.length <= max) return { chips: attention, more: 0 }
  return { chips: attention.slice(0, max - 1), more: attention.length - (max - 1) }
}

const byName = (a, b) => a.name.localeCompare(b.name)
const isOn = (t) => t.status === 'connected' || t.status === 'attention'
const attentionFirst = (a, b) => (a.status === 'attention' ? 0 : 1) - (b.status === 'attention' ? 0 : 1) || byName(a, b)

/** The words a search matches: name, what it is for, its keywords and its category's name. */
export function matches(tile, query) {
  const words = String(query || '').toLowerCase().normalize('NFKC').split(/\s+/).filter(Boolean).slice(0, 8)
  if (!words.length) return true
  const text = [tile.name, tile.id, tile.job, ...(tile.keywords || []), categoryLabel(tile.category)].join(' ').toLowerCase().normalize('NFKC')
  return words.every((word) => text.includes(word))
}

// [{ category, label, tiles }] in CATEGORIES order; in each, what can connect before what is not set up
// here (an admin's list), then featured first, then A-Z.
const grouped = (list) => CATEGORIES.map((c) => ({
  category: c.id,
  label: c.label,
  tiles: list.filter((t) => t.category === c.id)
    .sort((a, b) => STATE_RANK[a.status] - STATE_RANK[b.status] || Number(b.featured) - Number(a.featured) || byName(a, b)),
})).filter((g) => g.tiles.length)

/** The tiles a tab shows. Browse all: [{ category, label, tiles }] in CATEGORIES order. */
export function tabTiles(tiles = [], tab = 'connected', { q = '' } = {}) {
  if (tab === 'agents') return tiles.filter((t) => t.parts.some((p) => p.kind === 'agent' && p.row)).sort(attentionFirst)
  if (tab === 'compliance') return tiles.filter((t) => t.category === 'compliance').sort((a, b) => STATE_RANK[a.status] - STATE_RANK[b.status] || byName(a, b))
  if (tab === 'browse') return grouped(tiles.filter((t) => !isOn(t) && matches(t, q)))
  return tiles.filter(isOn).sort(attentionFirst)
}

/**
 * What is left to connect, under the tab's own tiles (owner, 2026-12-02: Ctrl-F "Gamma" on
 * /integrations as opened must find it), grouped like Browse all.
 * Connected: "More to connect", every tile Browse all shows (the same search).
 * Agents: every gallery agent not connected yet, each with its Connect (a tile already on Connected,
 * such as Google or Linear for recipes, is not listed again: its sheet connects its agent).
 */
export function moreTiles(tiles = [], tab = 'connected', { q = '' } = {}) {
  if (tab === 'agents') {
    return grouped(tiles.filter((t) => matches(t, q) && !isOn(t)
      && t.parts.some((p) => p.kind === 'agent' && !p.row && p.state === 'available')
      && !t.parts.some((p) => p.kind === 'agent' && p.row)))
  }
  if (tab === 'connected') return tabTiles(tiles, 'browse', { q })
  return []
}

/** A tile by its id, an integration id it holds, or compliance:<tool>. */
export function findTile(tiles = [], id) {
  if (!id) return null
  return tiles.find((t) => t.id === id) || tiles.find((t) => t.parts.some((p) => p.row?.integrationId === id)) || null
}

/** The tab a tile lives on when nothing else says. */
export const ownerTab = (tile) => {
  if (!tile) return 'connected'
  if (isOn(tile)) return 'connected'
  if (tile.category === 'compliance') return 'compliance'
  return 'browse'
}

/** Which tabs show: Recipes only where recipes are on, Compliance only where something can be sent. */
export function visibleTabs({ recipesOn = false, complianceOn = false } = {}) {
  return TABS.filter((t) => (t.id !== 'recipes' || recipesOn) && (t.id !== 'compliance' || complianceOn))
}

export const tabOr = (tab, visible = TABS, fallback = 'connected') => (visible.some((t) => t.id === tab) ? tab : fallback)

/**
 * The tab /integrations opens on when its address names none: the one this person picked last
 * (where it shows here), else Connected once something is connected, else Browse all, so a person
 * with nothing connected yet lands on every integration's name.
 */
export function defaultTab({ connected = 0, remembered = null, visible = TABS } = {}) {
  if (typeof remembered === 'string' && visible.some((t) => t.id === remembered)) return remembered
  return Number(connected) > 0 ? 'connected' : 'browse'
}

/** Where the page keeps the last tab a person picked (this browser's localStorage, one per person). */
export const tabMemoryKey = (userId) => (typeof userId === 'string' && userId ? `slatebox.integrations.tab.${userId}` : null)

/** A remembered tab read back: a known tab id or null (anything else in storage is ignored). */
export const rememberedTab = (value) => (TAB_IDS.has(value) ? value : null)

// ---------- the address ----------

const HASH_TILES = new Set(['google', 'linear', 'vanta'])
const HASH_TABS = new Set(['agents', 'recipes', 'compliance'])
// the tabs with a search box: Browse all, and Connected's "More to connect"
const SEARCHED = new Set(['browse', 'connected'])
const clean = (value) => (typeof value === 'string' && value.length <= 200 ? value : null)

/**
 * What the address asks for, in this order: ?connect= (the walkthrough, Agents behind it), ?open=
 * (a tile's sheet), the older #fragments, ?q= (Browse all, searched; Connected's "More to connect"
 * with ?tab=connected), ?tab=. No tab named (or an unknown one) is tab null: the page picks
 * (defaultTab). Nothing here throws.
 * → { tab, open, q, connect } (tab null with open: the tile's own tab)
 */
export function parseLocation({ search = '', hash = '' } = {}) {
  let params
  try {
    params = new URLSearchParams(typeof search === 'string' ? search : '')
  } catch {
    params = new URLSearchParams()
  }
  const out = { tab: null, open: null, q: '', connect: null }
  const asked = params.get('tab')
  const tab = TAB_IDS.has(asked) ? asked : null
  const connect = clean(params.get('connect'))
  if (connect) return { ...out, tab: 'agents', connect }
  const open = clean(params.get('open'))
  // a sheet opened from a search keeps the search behind it
  if (open) return { ...out, tab, open, q: SEARCHED.has(tab) ? clean(params.get('q')) || '' : '' }
  const fragment = typeof hash === 'string' ? hash.replace(/^#/, '') : ''
  if (fragment.startsWith('integration-') && clean(fragment.slice('integration-'.length))) return { ...out, tab: null, open: fragment.slice('integration-'.length) }
  if (HASH_TILES.has(fragment)) return { ...out, tab: null, open: fragment }
  if (HASH_TABS.has(fragment)) return { ...out, tab: fragment }
  const q = clean(params.get('q'))
  if (q) return { ...out, tab: tab === 'connected' ? 'connected' : 'browse', q }
  return { ...out, tab }
}

/** The address for a tab, an open sheet, a search. No tab: /integrations, where the page picks. */
export function hrefFor({ tab = null, open = null, q = '' } = {}) {
  const params = new URLSearchParams()
  if (TAB_IDS.has(tab)) params.set('tab', tab)
  if (open) params.set('open', open)
  if (q && SEARCHED.has(tab)) params.set('q', q)
  const query = params.toString()
  return `/integrations${query ? `?${query}` : ''}`
}

// The illustration kit and icons (owner AppB, A3). See docs/infographics-contract.md §4.
//
// Scenes and spot items are artwork notes (engine key `artwork`): SVG that passes the engine's
// sanitizer as written (no text, no outside references, no style or class), with
// data-sb-token-fill/-stroke/-stop slots a theme fills from theme.artTokens (themes.mjs
// artTokensFor). Icons are pinned Noun Project line icons (house rule: never hand-drawn), written
// by scripts/infographic-icons.mjs, each with its credit and license.
//
// @typedef {Object} KitScene
// @property {string} id
// @property {string} name
// @property {string[]} tags          what it can illustrate (search by the hero concept)
// @property {string} svg             sanitized markup, viewBox set
// @property {string[]} tokens        token names it uses
// @property {number} aspect          width / height
//
// @typedef {Object} KitIcon           { iconId, name, d, fillRule, aspect, credit: {text,url}, license }
//
// Pure: no Meteor, no engine import. Shared by the browser, the server and the node tests.
import { ROLE_ICONS } from '../../architecture/role-icons.mjs'
import { SCENES as SCENE_ROWS } from './scenes.mjs'
import { SPOTS as SPOT_ROWS } from './spots.mjs'
import { COURSE_SCENES as COURSE_SCENE_ROWS } from './course-scenes.mjs'
import { ICONS } from './icons.mjs'
import { KIT_DEFAULTS, KIT_TOKEN_NAMES, KIT_TOKENS } from './tokens.mjs'

export { ICONS, KIT_DEFAULTS, KIT_TOKEN_NAMES, KIT_TOKENS }

const SLOT = /data-sb-token-(fill|stroke|stop)="([a-z][a-z0-9-]{0,23})"/g

/** The token names a piece of markup uses, sorted. */
export const tokensIn = (svg) => [...new Set([...String(svg).matchAll(SLOT)].map((m) => m[2]))].sort()

const withTokens = (rows) => Object.freeze(Object.fromEntries(Object.entries(rows).map(([id, row]) => [id, Object.freeze({ ...row, tokens: Object.freeze(tokensIn(row.svg)) })])))

/** id → KitScene (13 wide hero scenes, 960 by 480). */
export const SCENES = withTokens(SCENE_ROWS)
/** id → KitScene drawn for the built-in courses (course-scenes.mjs): found by id only, never by the picker. */
export const COURSE_SCENES = withTokens(COURSE_SCENE_ROWS)
/** A wide scene by id: the picker's 13, then the courses' own. */
export const sceneById = (id) => (Object.hasOwn(SCENES, id) ? SCENES[id] : Object.hasOwn(COURSE_SCENES, id) ? COURSE_SCENES[id] : null)
/** id → KitScene (30 square spot items, 200 by 200). */
export const SPOTS = withTokens(SPOT_ROWS)

const words = (text) => String(text || '').toLowerCase().match(/[a-z0-9]+/g) || []

function rank(rows, concept, limit) {
  const want = words(concept)
  const text = String(concept || '').toLowerCase()
  const scored = Object.values(rows).map((row, order) => {
    let score = 0
    for (const tag of row.tags) {
      if (tag.includes(' ') ? text.includes(tag) : want.includes(tag)) score += 3
      else if (want.some((w) => w.length > 3 && (tag.startsWith(w) || w.startsWith(tag)))) score += 1
    }
    // the name's own words, never its small ones ("the", "and": a concept saying "the" is not about "Data in the cloud")
    for (const w of words(row.name)) if (w.length > 3 && want.includes(w)) score += 1
    return { id: row.id, score, order }
  })
  return scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || a.order - b.order).slice(0, Math.max(0, limit)).map((s) => s.id)
}

/** Best scenes for a concept → ids, best first (none when nothing matches). */
export const findScenes = (concept, limit = 3) => rank(SCENES, concept, limit)

/** Best spot items for a concept → ids, best first. */
export const findSpots = (concept, limit = 3) => rank(SPOTS, concept, limit)

/**
 * Where a scene's parts are, in its own 960 by 480 units, in the order callouts point at them (a callout's leader
 * ends there). Scenes not named here take their callouts in the hero's corners.
 */
export const SCENE_ANCHORS = Object.freeze({
  'remote-desk': Object.freeze([[150, 318], [580, 214], [839, 356]]),
  'civic-building': Object.freeze([[480, 116], [300, 336], [660, 336]]),
  'team-meeting': Object.freeze([[460, 150], [250, 300], [710, 300]]),
})

/** Other words section data may use for an icon key. */
export const ICON_ALIASES = Object.freeze({
  people: 'users', team: 'users', group: 'users', user: 'person', member: 'person', partner: 'handshake', deal: 'handshake',
  work: 'briefcase', job: 'briefcase', jobs: 'briefcase', office: 'building', company: 'building', city: 'building', home: 'house',
  date: 'calendar', schedule: 'calendar', time: 'clock', hours: 'clock', meeting: 'presentation', slides: 'presentation',
  message: 'chat', comment: 'chat', email: 'mail', call: 'phone', mobile: 'smartphone', computer: 'laptop', internet: 'wifi',
  chart: 'bar-chart', stats: 'bar-chart', share: 'pie-chart', growth: 'trend-up', increase: 'trend-up', money: 'dollar', cost: 'dollar',
  price: 'tag', savings: 'piggy-bank', shopping: 'cart', goal: 'target', award: 'trophy', win: 'trophy', favorite: 'star',
  launch: 'rocket', idea: 'lightbulb', settings: 'gear', find: 'search', file: 'document', report: 'document', list: 'clipboard',
  yes: 'check', done: 'check', no: 'close', risk: 'warning', alert: 'warning', help: 'question', repeat: 'refresh', exchange: 'swap',
  write: 'pen', sign: 'pen', password: 'key', private: 'lock', security: 'shield', safe: 'shield', software: 'code', data: 'database',
  law: 'gavel', court: 'gavel', justice: 'scale', vote: 'check', country: 'flag', world: 'globe', global: 'globe', place: 'map-pin',
  location: 'map-pin', school: 'graduation', education: 'graduation', read: 'book', science: 'flask', research: 'flask', love: 'heart',
  medical: 'health', hospital: 'health', medicine: 'pill', nature: 'leaf', environment: 'leaf', forest: 'tree', energy: 'bolt',
  power: 'bolt', weather: 'sun', climate: 'sun', rain: 'water', transport: 'bus', travel: 'plane', delivery: 'truck', shipping: 'truck',
  eat: 'food', restaurant: 'food', break: 'coffee', cafe: 'coffee', free: 'gift', bonus: 'gift', layout: 'grid', apps: 'grid',
  agent: 'sparkle', magic: 'sparkle', new: 'sparkle', announce: 'megaphone', news: 'megaphone', marketing: 'megaphone',
  // the words of a launch, a toolchain and a history (TEST v2.10.11: "Design Tools", "Development Tools" found no icon)
  tool: 'gear', tools: 'gear', toolchain: 'gear', design: 'pen', prototype: 'pen', development: 'code', develop: 'code',
  engineering: 'code', discovery: 'search', discover: 'search', strategy: 'target', planning: 'target', roadmap: 'map-pin',
  testing: 'check', qa: 'check', quality: 'check', feedback: 'chat', review: 'chat', metrics: 'bar-chart', metric: 'bar-chart',
  analytics: 'bar-chart', revenue: 'dollar', sales: 'dollar', customer: 'users', customers: 'users', beta: 'flask',
  release: 'rocket', history: 'clock', invention: 'lightbulb', classroom: 'graduation', teacher: 'graduation',
  student: 'graduation', whiteboard: 'presentation', marker: 'pen', license: 'document', privacy: 'lock', hosting: 'server',
})

/**
 * The icons an infographic draws (G2, 2026-12-03): the kit's, then the architecture roles' icons that the kit has no
 * key for (architecture/role-icons.mjs: the same pinned Noun Project path the diagrams use, each with its credit).
 */
export const DRAWN_ICONS = Object.freeze({
  ...Object.fromEntries(Object.entries(ROLE_ICONS).filter(([key]) => !Object.hasOwn(ICONS, key))),
  ...ICONS,
})

/** An icon key for a word (the key itself, or an alias), or null. */
export function iconKey(word) {
  const w = String(word || '').trim().toLowerCase()
  if (Object.hasOwn(ICONS, w)) return w
  if (Object.hasOwn(ICON_ALIASES, w)) return ICON_ALIASES[w]
  if (Object.hasOwn(DRAWN_ICONS, w)) return w
  return null
}

/**
 * An icon key for a word or a phrase ("team meeting", "hours per week", "laws"): the whole, then each word, then each
 * without a plural s, as the kit's key, an alias or an architecture role's icon. → a DRAWN_ICONS key, or null.
 */
// words too common in a phrase to stand for it ("No change", "New hires", "Free time"): matched only as the whole
const NOT_IN_PHRASES = new Set(['no', 'yes', 'new', 'free', 'share', 'sign', 'break', 'win', 'list', 'done', 'repeat', 'exchange', 'safe', 'private', 'place', 'read', 'write', 'call', 'find', 'power'])

export function iconForWords(words) {
  const whole = iconKey(words)
  if (whole && Object.hasOwn(DRAWN_ICONS, whole)) return whole
  for (const raw of (String(words || '').toLowerCase().match(/[a-z]+/g) || []).filter((w) => !NOT_IN_PHRASES.has(w))) {
    for (const w of [raw, raw.replace(/s$/, '')]) {
      const key = iconKey(w)
      if (key && Object.hasOwn(DRAWN_ICONS, key)) return key
    }
  }
  return null
}

/** One kit piece by id (scene or spot), or null. */
export const kitPiece = (id) => sceneById(id) || (Object.hasOwn(SPOTS, id) ? SPOTS[id] : null)

/**
 * The engine `artwork` value for a kit piece in a theme's tokens (themes.mjs artTokensFor), or
 * null for an unknown id. Scenes fill their panel (slice); spot items sit whole inside it (meet).
 */
export function kitArtwork(id, tokens = {}, { fit, align = 'xMidYMid' } = {}) {
  const piece = kitPiece(id)
  if (!piece) return null
  const used = Object.fromEntries(piece.tokens.filter((name) => /^#[0-9a-fA-F]{6}$/.test(String(tokens[name] || ''))).map((name) => [name, tokens[name]]))
  return { svg: piece.svg, fit: fit || (sceneById(id) ? 'slice' : 'meet'), align, tokens: used }
}

/**
 * The markup with its token slots painted from tokens, as the engine paints them on the canvas
 * (engine contract §4.3): for exports that need flat colors and for previews outside the canvas.
 * A slot whose token is missing keeps the markup's own color.
 */
export function paintTokens(svg, tokens = {}) {
  return String(svg).replace(/<[a-zA-Z][^>]*data-sb-token-[^>]*>/g, (tag) => {
    let out = tag
    for (const [, kind, name] of tag.matchAll(SLOT)) {
      const color = tokens[name]
      if (!/^#[0-9a-fA-F]{6}$/.test(String(color || ''))) continue
      const attr = kind === 'stop' ? 'stop-color' : kind
      out = out.replace(new RegExp(`(\\s${attr}=")[^"]*(")`), `$1${color}$2`)
    }
    return out
  })
}

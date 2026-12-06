// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What a spec element (spec.mjs) is drawn as: its role (roles.mjs ROLE_LOOKS: a shape of its own and
// an icon, never a plain rectangle) and, where its technology is a cloud service Slatebox carries
// icons for (AWS, Azure, Google Cloud, Kubernetes: vendor-icons), that vendor's own picture. Owner's
// standing rule: generated architecture diagrams use role shapes plus icons (Noun Project or the
// vendor packs). Pure: an element in, a role out. The vendor's picture is chosen where the vendor
// icon packs may be read (enterprise/recipes/_github-code/look.mjs elementLook): this core imports
// only itself and the Mermaid core.
import { ROLE_LOOKS } from './roles.mjs'
import { BRAND_ICONS } from './brand-icons.mjs'

// An element whose role is not one the views draw takes its kind's.
const KIND_ROLES = Object.freeze({ person: 'actor', system: 'system', external: 'external', store: 'store', container: 'server', component: 'service' })
// The service map's roles, as the Containers view draws a deploy unit or shipped package.
const CONTAINER_ROLES = Object.freeze({ frontend: 'web-app', gateway: 'proxy', database: 'store', container: 'server', worker: 'job', service: 'server', package: 'library', function: 'server' })
// A component's capability from its name (what it is for), first match wins; else its own role.
const CAPABILITIES = [
  ['billing', /\b(billing|metering|payments?|stripe|wallet|pricing|invoices?|credits?)\b/i],
  ['agent', /\b(agents?|ai|assistant|chat|models?|prompts?)\b/i],
  ['admin', /\b(admin|audit|governance|licen[cs]ing|settings)\b/i],
  ['auth', /\b(auth|sign[- ]?in|sso|oauth|accounts?|identity|passkeys?|scim)\b/i],
  ['integration', /\b(integrations?|connectors?|recipes?|webhooks?|vendors?|imports?)\b/i],
  ['api', /\b(api|mcp|actions|exec|methods|endpoints?|routes?)\b/i],
  ['storage', /\b(storage|files|media|uploads?|assets)\b/i],
  ['ui', /\b(interface|pages?|ui|components|views?|style ?bar|client)\b/i],
]
const COMPONENT_ROLES = Object.freeze({ frontend: 'ui', worker: 'job', database: 'storage' })
const RELAY = /\b(relay|collab|realtime|websocket|socket|sync)\b/i

/**
 * The role an element is drawn as: its kind's view role, from its own role, tags and name. A part of a
 * library repository carries the role its library words gave it (drawAs, libraryParts below).
 */
export function elementRole(element) {
  const kind = element?.kind
  const own = element?.role
  if ((kind === 'container' || kind === 'component') && element.drawAs && ROLE_LOOKS[element.drawAs]) return element.drawAs
  if (kind === 'system') return 'system'
  if (kind === 'person') return 'actor'
  if (kind === 'component') {
    const cap = CAPABILITIES.find(([, re]) => re.test(element.name || ''))?.[0]
    if (cap) return cap
    const mapped = COMPONENT_ROLES[own] || own
    return ROLE_LOOKS[mapped] ? mapped : 'service'
  }
  if (kind === 'container' || kind === 'store') {
    if (element.tags?.includes('mcp')) return 'api'
    if (RELAY.test(`${element.name} ${element.tech}`)) return 'relay'
    const mapped = CONTAINER_ROLES[own] || own
    if (kind === 'store' && !['store', 'cache', 'search', 'objectstore', 'queue', 'stream'].includes(mapped)) return 'store'
    return ROLE_LOOKS[mapped] ? mapped : KIND_ROLES[kind]
  }
  if (kind === 'external') return ROLE_LOOKS[own] && own !== 'service' ? own : 'external'
  return ROLE_LOOKS[own] ? own : KIND_ROLES[kind] || 'service'
}

/** The view role a cloud service's own role is drawn as on a container or store (S3 object storage stays objectstore). */
export function viewRoleOfService(element, serviceRole) {
  if (!serviceRole || !ROLE_LOOKS[serviceRole]) return null
  return element?.kind === 'container' || element?.kind === 'store' ? CONTAINER_ROLES[serviceRole] || serviceRole : serviceRole
}

// ─── A library's parts ─────────────────────────────────────────────────────────────────────────
// A repository that only ships code for other code (no service, no endpoint, no store, no app: a
// rendering engine, an SDK) has parts that are neither servers nor services (2026-12-02: the engine's
// Containers view was ten identical racks). Each part is drawn as what it does for the code that uses
// it, from its name and the folders it owns, first match wins; one that matches nothing is a library
// module (the folded page). Pure and deterministic: no agent, the same spec draws the same.
const LIBRARY_WORDS = [
  ['plugin', /\b(plugins?|extensions?|add ?ons?|hooks?|registry|sdk|facade|compat\w*|entry ?points?|public api)\b/i],
  ['api', /\b(operations?|commands?|actions?|invoker|contracts?|api|apis|methods?)\b/i],
  ['export', /\b(exports?|exporters?|exporting|imports?|importers?|print(ing)?|pdf|png|downloads?)\b/i],
  ['shapes', /\b(shapes?|catalog|icons?|symbols?|stencils?|glyphs?|line ends?|markers?)\b/i],
  ['layout', /\b(layouts?|grids?|nest(ing)?|arrange\w*|align\w*|geometry|positions?|placement|routing)\b/i],
  ['relay', /\b(presence|collab\w*|real ?time|multiplayer|sync\w*|cursors|comments?|sharing)\b/i],
  ['agent', /\b(agents?|ai|assistants?|suggest\w*|copilot|chat)\b/i],
  ['model', /\b(models?|schemas?|types?|state|data|documents?|nodes?|delta|serializ\w*|relationships?|graph|parser|parsing)\b/i],
  ['renderer', /\b(render\w*|canvas|draw(ing)?|svg|paint\w*|graphics|scenes?|camera|viewport|display|ink|animations?|fonts?|images?|media)\b/i],
  ['interaction', /\b(drag\w*|drop|pan|zoom|select\w*|keyboard|keys|mouse|pointer|touch|gestures?|editor|editing|tools?|menus?|input|undo|redo|history)\b/i],
  ['ui', /\b(boards?|kits?|templates?|workshops?|themes?|styles?|widgets?|views?|pages?|ui|panels?|toolbars?|dialogs?|components)\b/i],
]
const libraryText = (element) => {
  const dirs = (element.owns || []).map((g) => (g.endsWith('/**') ? g.slice(0, -3) : g.split('/').slice(0, -1).join('/')))
  return ` ${[element.name, ...new Set(dirs)].join(' ')} `.replace(/[/_.-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')
}

/** The role a part of a library is drawn as, from its name and folders (a library module when none matches). */
export function libraryRole(element) {
  const text = libraryText(element || {})
  return LIBRARY_WORDS.find(([, re]) => re.test(text))?.[0] ?? 'library'
}

/**
 * Whether a repository only ships code for other code: its scan found no service and no endpoint
 * (model: { services, endpoints }), and its spec has no store and no container that runs (each is a
 * shipped package, or code in a folder with no technology and no deploy unit of its own).
 */
export function libraryRepo(spec, model) {
  if (!spec || !model || (model.services || []).length || (model.endpoints || []).length) return false
  const parts = (spec.elements || []).filter((e) => e.kind === 'container' || e.kind === 'store')
  return parts.length > 0 && parts.every((e) => e.kind === 'container' && !e.service && (e.role === 'package' || (e.role === 'service' && !e.tech)))
}

/**
 * A library repository's spec with each code part marked with the role it is drawn as (drawAs); a
 * shipped package keeps its own look. Any other spec is returned as it is.
 */
export function libraryParts(spec, model) {
  if (!libraryRepo(spec, model)) return spec
  const code = new Set(spec.elements.filter((e) => e.kind === 'container' && e.role === 'service').map((e) => e.key))
  return {
    ...spec,
    elements: spec.elements.map((e) => (code.has(e.key) || (e.kind === 'component' && code.has(e.parent)) ? { ...e, drawAs: libraryRole(e) } : e)),
  }
}

// ─── Products drawn by their own icon ──────────────────────────────────────────────────────────
// A few products Slatebox's own diagrams show everywhere are drawn with their own icon (brand-icons.mjs,
// Simple Icons, CC0), named by their technology, image or name: MongoDB, Docker, GitHub Actions,
// Caddy (owner 2026-12-05). Anything else keeps its role's Noun Project icon, Keycloak included: its icon
// is not CC0 (scripts/architecture-brand-icons.mjs writes none for it, so brandOf finds no icon).
const BRANDS = [
  ['mongodb', /\bmongo(db)?\b/i],
  ['keycloak', /\bkeycloak\b/i],
  ['caddy', /\bcaddy\b/i],
  ['githubactions', /\bgithub actions\b/i],
  ['docker', /\bdocker\b/i],
]
/** The brand icon key a product's words name ("mongo:7", "Keycloak SSO", "caddy"), or null. */
export function brandOf(...words) {
  const text = words.filter(Boolean).join(' ').replace(/[/:@_-]+/g, ' ')
  const hit = BRANDS.find(([, re]) => re.test(text))?.[0]
  return hit && BRAND_ICONS[hit] ? hit : null
}
/** The brand icon an element is drawn with: a container, store or outside system whose technology or name names one. */
export const elementBrand = (element) => (['container', 'store', 'external'].includes(element?.kind) ? brandOf(element.tech, element.name) : null)

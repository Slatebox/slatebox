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

/** The role an element is drawn as: its kind's view role, from its own role, tags and name. */
export function elementRole(element) {
  const kind = element?.kind
  const own = element?.role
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

// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// How the GitHub recipes' notes look: each part drawn by its role (roleLook: the shape, colors, size
// and Noun Project icon of /imports/api/common/architecture/roles.mjs: a database a cylinder, a cache a
// short one, a queue a parallelogram, a way in an arrow), tiers for the layered service map, owner
// colors, and the change colors of a PR's impact.
import { isTool, ROLE_LOOKS, roleIcon, roleOf, roleShape } from '/imports/api/common/architecture/roles.mjs'
import { serviceNamed, vendorIconFor } from '/imports/api/common/vendor-icons/services.mjs'
import { vendorIcon, vendorPackInfo, vendorPhoto } from '/imports/api/common/vendor-icons/index.mjs'
import { elementBrand, elementRole, viewRoleOfService } from '/imports/api/common/architecture/element-look.mjs'
import { BRAND_ICONS } from '/imports/api/common/architecture/brand-icons.mjs'
import { vendorById, vendorDrawing } from '/imports/api/common/architecture/vendor-catalog.mjs'

export { isTool, roleOf }

export const TIERS = Object.freeze({ ingress: 0, service: 1, function: 1, queue: 2, store: 3, external: 4 })

const look = (backgroundColor, borderColor, foregroundColor = '#0f172a') => Object.freeze({ backgroundColor, borderColor, foregroundColor })
export const KIND_COLORS = Object.freeze({
  service: look('#dbeafe', '#2563eb'),
  function: look('#e0f2fe', '#0284c7'),
  store: look('#dcfce7', '#16a34a'),
  queue: look('#fef3c7', '#d97706'),
  external: look('#f1f5f9', '#64748b'),
  ingress: look('#ede9fe', '#7c3aed'),
})
export const OWNER_COLORS = Object.freeze([
  look('#dbeafe', '#2563eb'), look('#dcfce7', '#16a34a'), look('#fce7f3', '#db2777'), look('#fef3c7', '#d97706'),
  look('#ede9fe', '#7c3aed'), look('#cffafe', '#0891b2'), look('#ffedd5', '#ea580c'), look('#e2e8f0', '#475569'),
])
export const MODULE_COLOR = look('#f8fafc', '#334155')
export const IMPACT = Object.freeze({
  added: look('#dcfce7', '#16a34a'),
  touched: look('#fef3c7', '#d97706'),
  removed: look('#fee2e2', '#dc2626'),
  blast: look('#f1f5f9', '#94a3b8', '#475569'),
})
export const LINE = Object.freeze({
  cycle: { lineColor: '#dc2626', lineWidth: 4 },
  added: { lineColor: '#16a34a', lineWidth: 5 },
  removed: { lineColor: '#dc2626', lineWidth: 3, lineOpacity: 0.6 },
})
/** A line's width for how many imports it stands for: 2 for one, up to 8. */
export const weightWidth = (weight) => Math.min(8, Math.round((2 + Math.log2(Math.max(1, weight)) * 1.5) * 10) / 10)

/** The same owner always gets the same color (ordered by name). */
export function ownerColors(owners) {
  const sorted = [...new Set(owners.filter(Boolean))].sort()
  return new Map(sorted.map((o, k) => [o, OWNER_COLORS[k % OWNER_COLORS.length]]))
}

/**
 * The graph-node fields a role is drawn with: its shape, colors (with a 2px border, dashed where the
 * role says, and the words at the bottom under its icon), its least size, and its icon. colors
 * overrides the role's own (an owner's, or a pull request's change colors). service: the scanned
 * part; when its vendor is known and Slatebox carries that vendor's icons (an Azure Terraform
 * resource, a Kubernetes workload: vendor-icons/services.mjs), the icon is the vendor's own picture
 * (a photo note: the official art, unchanged) instead of the role's outline.
 */
export function roleLook(role, { colors, service, vendorIconId, brand } = {}) {
  const look = ROLE_LOOKS[role] || ROLE_LOOKS.service
  const vendor = vendorIconId ? vendorIcon(vendorIconId) : service ? vendorIcon(vendorIconFor(service, role)) : null
  // a product drawn by its own icon (brand-icons.mjs: MongoDB, Docker, GitHub Actions, Keycloak, Caddy)
  const own = !vendor && brand && BRAND_ICONS[brand] ? BRAND_ICONS[brand] : null
  const icon = vendor ? null : own ? { name: own.name, d: own.d, fillRule: own.fillRule, aspect: own.aspect, brand } : roleIcon(role)
  return {
    role: ROLE_LOOKS[role] ? role : 'service',
    shape: roleShape(role),
    colors: { ...look.colors, ...colors, borderWidth: 2, ...(look.dashed && { borderStyle: 'dashed' }), ...((icon || vendor) && { textYAlign: 'middle' }) },
    minSize: { ...look.size },
    ...(icon && { icon: { name: icon.name, d: icon.d, fillRule: icon.fillRule, aspect: icon.aspect, ...(icon.brand && { brand: icon.brand }) } }),
    ...(vendor && { icon: { name: vendor.name, photo: vendorPhoto(vendor), aspect: vendor.aspect, vendor: vendor.id } }),
  }
}

/**
 * The legend note crediting the icons on a slate, or null: the Noun Project icons (public domain,
 * credited all the same), and each vendor set shown (its credit and trademark notice, which the
 * Kubernetes set's CC BY 4.0 asks for and Microsoft's terms expect).
 */
export function iconCredits(nodes) {
  const seen = new Map()
  const vendors = new Set()
  const brands = new Set()
  for (const n of nodes) {
    if (n.icon?.vendor) {
      vendors.add(n.icon.vendor.replace(/^pack:/, '').split('/')[0])
      continue
    }
    if (n.icon?.brand && BRAND_ICONS[n.icon.brand]) {
      brands.add(n.icon.brand)
      continue
    }
    const icon = n.role && roleIcon(n.role)
    if (n.icon && icon && !seen.has(icon.key)) seen.set(icon.key, icon.credit.text.replace(/ from Noun Project$/, ''))
  }
  if (!seen.size && !vendors.size && !brands.size) return null
  const lines = []
  if (seen.size) lines.push(`Icons from Noun Project (public domain): ${[...seen.values()].sort().join(', ')}.`)
  // each product's own icon: Simple Icons (CC0); the names and logos stay their owners' trademarks
  if (brands.size) lines.push(`${[...brands].sort().map((b) => BRAND_ICONS[b].name).join(', ')} icons from Simple Icons (CC0 1.0); each is its owner's trademark.`)
  for (const pack of [...vendors].sort()) {
    const info = vendorPackInfo(pack)
    if (info) lines.push(`${info.credit} (${info.licenseUrl}). ${(/^(.*?\.)\s+[A-Z]/.exec(info.trademark)?.[1] ?? info.trademark)}`)
  }
  return { key: 'icons', text: lines.join('\n'), link: { url: seen.size ? 'https://thenounproject.com' : vendors.size ? vendorPackInfo([...vendors].sort()[0]).sourceUrl : 'https://simpleicons.org' }, anchor: 'legend' }
}

export const shortSha = (sha) => `${sha ?? ''}`.slice(0, 7)
export const blobUrl = (repo, sha, file, line) => `https://github.com/${repo}/blob/${sha}/${file.split('/').map(encodeURIComponent).join('/')}${line ? `#L${line}` : ''}`
export const commitUrl = (repo, sha) => `https://github.com/${repo}/commit/${sha}`
export const pullUrl = (repo, number) => `https://github.com/${repo}/pull/${number}`

/**
 * The vendor icon ("<pack>/<key>", an id vendorIcon knows) a spec element is drawn with, or null:
 *  1. a scanned service of a carried vendor (a Terraform resource, a Kubernetes workload)
 *  2. the vendor catalog's pack for the one vendor it stands for (AWS, Azure, Google Cloud)
 *  3. a cloud service its technology or name says ("Amazon S3", "AWS Lambda", "Azure Cosmos DB", "GKE")
 */
export function elementVendorIcon(element, role = elementRole(element)) {
  if (!element) return null
  const found = (id) => (id && vendorIcon(id) ? id : null)
  if (element.service) {
    const id = found(vendorIconFor(element.service, element.service.role || role))
    if (id) return id
  }
  const drawing = element.drawing || (element.vendors?.length === 1 ? vendorDrawing(vendorById(element.vendors[0])) : null)
  if (drawing?.pack && found(drawing.pack)) return drawing.pack
  for (const words of [element.tech, element.name]) {
    const svc = words ? serviceNamed(words) : null
    if (svc?.icon && found(svc.icon)) return svc.icon
  }
  return null
}

/** The role a cloud service named by an element's technology or name says (S3 object storage, Lambda a function), or null. */
export function elementServiceRole(element) {
  for (const words of [element?.tech, element?.name]) {
    const role = viewRoleOfService(element, words ? serviceNamed(words)?.role : null)
    if (role) return role
  }
  return null
}

/**
 * The graph-node fields a spec element (architecture/spec.mjs) is drawn with: its role's shape, colors
 * and icon (element-look.mjs elementRole; a cloud service its technology names gives the role, S3
 * object storage), and the vendor's own picture where Slatebox carries one (AWS, Azure, Google Cloud,
 * Kubernetes). Never a plain rectangle. colors: as roleLook.
 */
export function elementLook(element, { colors } = {}) {
  const role = elementServiceRole(element) || elementRole(element)
  return roleLook(role, { colors, vendorIconId: elementVendorIcon(element, role), brand: elementBrand(element) })
}

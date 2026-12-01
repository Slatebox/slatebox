// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
// (This file is MIT. The icons are not: see info.mjs, THIRD_PARTY.md and /credits.)
//
// The vendor icon packs (AWS, Azure, Google Cloud, Kubernetes): every icon as the shape packs answer it, found by
// words, and put on a note as its picture, never redrawn: the file is served as it came
// (server/vendor-icons.js), so the art is the vendor's own, unchanged. The browser loads this module
// only when someone opens a vendor set or searches (a dynamic import: the icon list is not in the
// page's first download); the server reads it directly.
import { VENDOR_ICON_ROWS } from './manifest.mjs'
import { VENDOR_ICON_BASE, VENDOR_PACK_IDS, VENDOR_PACK_INFO, vendorPackInfo } from './info.mjs'
import { VENDOR_SERVICES } from './services.mjs'

export { VENDOR_ICON_BASE, VENDOR_PACK_IDS, VENDOR_PACK_INFO, vendorPackInfo }

/** The address an icon is served at: /sbimages/icons/<pack>/<key>.<svg|png> (the file's own kind). */
export const vendorIconUrl = (pack, key, ext = 'svg') => `${VENDOR_ICON_BASE}/${pack}/${key}.${ext}`

// The names people use for a service ("s3", "gke"), as search words for its icon.
const ALIASES = new Map()
for (const s of VENDOR_SERVICES) if (s.icon) ALIASES.set(`pack:${s.icon}`, [...(ALIASES.get(`pack:${s.icon}`) || []), ...s.words])

function entryOf(pack, [key, name, file, width, height, words, hash]) {
  const info = vendorPackInfo(pack)
  const ext = file.endsWith('.png') ? 'png' : 'svg'
  const aliases = ALIASES.get(`pack:${pack}/${key}`) || []
  return Object.freeze({
    id: `pack:${pack}/${key}`,
    key,
    name,
    pack,
    kind: 'picture',
    file,
    hash,
    src: vendorIconUrl(pack, key, ext),
    ext,
    aliases: Object.freeze(aliases),
    width,
    height,
    aspect: Math.round((width / height) * 1000) / 1000,
    words: Object.freeze([...(words ? words.split(' ') : []), ...aliases]),
    // The credit each icon carries (Kubernetes: CC BY 4.0 asks for it; Azure: Microsoft's terms).
    credit: Object.freeze({ text: `${name}: ${info.credit}`, url: info.sourceUrl }),
    license: info.license,
    licenseUrl: info.licenseUrl,
  })
}

export const VENDOR_PACKS = Object.freeze(VENDOR_PACK_INFO.map((info) => Object.freeze({
  id: info.id,
  name: info.name,
  describe: info.describe,
  icons: Object.freeze((VENDOR_ICON_ROWS[info.id] || []).map((row) => entryOf(info.id, row))),
})))

const BY_ID = new Map(VENDOR_PACKS.flatMap((p) => p.icons.map((e) => [e.id, e])))
const BY_SRC = new Map(VENDOR_PACKS.flatMap((p) => p.icons.map((e) => [e.src, e])))

/** One vendor icon by its id ("pack:azure-icons/storage-accounts") or "<pack>/<key>", or null. */
export function vendorIcon(id) {
  if (typeof id !== 'string') return null
  const value = id.trim()
  return BY_ID.get(value) ?? BY_ID.get(`pack:${value}`) ?? null
}

/** The vendor icon an address names (exactly /sbimages/icons/<pack>/<key>.svg, a path on this app), or null. */
export function vendorIconAt(url) {
  return typeof url === 'string' ? BY_SRC.get(url) ?? null : null
}

/** Vendor icons whose name is exactly this (any case), in pack order. */
export function vendorIconsNamed(name) {
  const want = `${name ?? ''}`.trim().toLowerCase()
  return want ? VENDOR_PACKS.flatMap((p) => p.icons.filter((e) => e.name.toLowerCase() === want)) : []
}

const fold = (text) => `${text ?? ''}`.toLowerCase().replace(/[^\p{L}\p{N}/]+/gu, ' ').trim()

/**
 * Vendor icons for some words, best first: a name that is the words, then a name that starts with
 * them, then every word found from a word's start in the name, its words or the pack. pack: one
 * pack only. No words: the pack's icons (or all) in order. Each answer has a score (4, 3 or 1).
 */
export function searchVendorIcons(q, { pack, limit = 100 } = {}) {
  const packs = pack ? VENDOR_PACKS.filter((p) => p.id === pack) : VENDOR_PACKS
  const all = packs.flatMap((p) => p.icons.map((e) => ({ e, p })))
  const words = fold(q)
  if (!words) return all.slice(0, limit).map(({ e }) => ({ ...e, score: 0 }))
  const terms = words.split(' ')
  const starts = (text, t) => ` ${text}`.includes(` ${t}`)
  const scoreOf = ({ e, p }) => {
    const name = fold(e.name)
    const hay = [name, ...e.words.map(fold), fold(p.name)].join(' | ')
    if (name === words || e.aliases.some((w) => fold(w) === words)) return 4
    if (starts(name, words)) return 3
    return terms.every((t) => starts(hay, t)) ? 1 : 0
  }
  const scored = all.map((item, order) => ({ e: item.e, score: scoreOf(item), order })).filter((x) => x.score)
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).slice(0, limit).map(({ e, score }) => ({ ...e, score }))
}

/** A vendor icon as shapes.list, search_icons and the style bar answer it (no file path, no hash). */
export function vendorIconOut(e) {
  return { id: e.id, name: e.name, pack: e.pack, kind: 'picture', src: e.src, width: e.width, height: e.height, aspect: e.aspect, credit: { ...e.credit }, license: e.license, licenseUrl: e.licenseUrl }
}

/** The photo value an add_nodes operation takes for an icon: the served file, its size, its name. */
export function vendorPhoto(e) {
  const scale = 100 / Math.max(e.width, e.height)
  return { url: e.src, width: Math.max(1, Math.round(e.width * scale)), height: Math.max(1, Math.round(e.height * scale)), alt: e.name }
}

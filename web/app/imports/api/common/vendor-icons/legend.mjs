// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The icon credit legend: one note on a slate that names every vendor icon set the slate shows (AWS,
// Azure, Google Cloud, Kubernetes), each with its credit, its license address and its trademark
// notice, as CC BY-ND 2.0 and CC BY 4.0 ask ("the URI for this License with every copy") and as
// Living architecture's legend already does. Plain data and functions, read by the style bar (an
// icon picked by hand), shapes.apply (an agent's) and the slate's settings panel.
//
// One note a slate, by its own id: made the first time a set appears, its words brought up to date
// when another set appears, never made twice. A person who deletes it keeps it deleted: the
// record (who keeps it: the server's iconCredits store) says the legend was made, so a legend that
// is gone was deleted on purpose; the settings panel still lists the credits.
import { VENDOR_PACK_IDS, vendorPackInfo } from './info.mjs'

export const CREDIT_NOTE_ID = 'vendor-icon-credits'
export const CREDIT_NOTE_STYLE = Object.freeze({ backgroundColor: '#fff8db', borderColor: '#e0c35a', foregroundColor: '#3d3418', fontSize: 13, textXAlign: 'left', textYAlign: 'top' })
const ICON_PATH = /^\/sbimages\/icons\/([a-z0-9-]+)\/[a-z0-9-]+\.(?:svg|png)$/

const optionsOf = (n) => (n && typeof n === 'object' && n.options && typeof n.options === 'object' ? n.options : n) || {}
const ordered = (packs) => VENDOR_PACK_IDS.filter((id) => packs.includes(id))

/** The vendor icon sets a slate's notes show (stored notes or the engine's), in pack order. */
export function vendorPacksOn(nodes = []) {
  const seen = new Set()
  for (const n of nodes || []) {
    const pack = ICON_PATH.exec(String(optionsOf(n).image ?? ''))?.[1]
    if (pack) seen.add(pack)
  }
  return ordered([...seen])
}

const trademarkSentence = (text) => /^(.*?\.)\s+[A-Z]/.exec(text)?.[1] ?? text

/** One line a set: its credit, its license address and its trademark notice. */
export function creditLines(packs = []) {
  return ordered(packs).map((id) => {
    const info = vendorPackInfo(id)
    return `${info.credit}. License: ${info.licenseUrl}. ${trademarkSentence(info.trademark)}`
  })
}

/** The legend note's words. */
export const creditText = (packs) => ['Icon credits', ...creditLines(packs)].join('\n')

function boxOf(nodes) {
  const boxes = (nodes || []).map(optionsOf)
    .map((o) => ({ x: Number(o.xPos ?? o.x), y: Number(o.yPos ?? o.y), width: Number(o.width) || 0, height: Number(o.height) || 0 }))
    .filter((b) => Number.isFinite(b.x) && Number.isFinite(b.y))
  if (!boxes.length) return null
  const left = Math.min(...boxes.map((b) => b.x))
  const top = Math.min(...boxes.map((b) => b.y))
  const right = Math.max(...boxes.map((b) => b.x + b.width))
  return { left, top, right }
}

/** The legend's size for its words: 380 wide, tall enough for its lines at 13 points. */
export function creditSize(text) {
  const lines = text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 52)), 0)
  return { width: 380, height: Math.max(60, lines * 18 + 20) }
}

/**
 * What the legend needs now. nodes: the slate's notes; record: { created, deleted, sets } or null;
 * add: sets just put on the slate (their notes may not be saved yet). → { kind: 'add' | 'update' |
 * 'none', text, box?, record } (record: what to keep after the change is made).
 */
export function creditLegend({ nodes = [], record = null, add = [] } = {}) {
  const known = (list) => (Array.isArray(list) ? list.filter((id) => VENDOR_PACK_IDS.includes(id)) : [])
  const packs = ordered([...new Set([...known(record?.sets), ...vendorPacksOn(nodes), ...known(add)])])
  const text = creditText(packs)
  if (!packs.length) return { kind: 'none', text, record }
  const note = (nodes || []).map(optionsOf).find((o) => o.id === CREDIT_NOTE_ID)
  // Made once and gone since: a person deleted it. It stays deleted.
  if (record?.deleted || (record?.created && !note)) return { kind: 'none', text, record: { created: true, deleted: true, sets: packs } }
  const next = { created: true, deleted: false, sets: packs }
  if (note) return { kind: String(note.text ?? '') === text ? 'none' : 'update', text, record: next }
  const size = creditSize(text)
  const around = boxOf(nodes)
  const box = around ? { x: Math.round(around.right + 60), y: Math.round(around.top), ...size } : { x: 10000, y: 10000, ...size }
  return { kind: 'add', text, box, record: next }
}

/** The operations an add or update is, for an operation plan (shapes.apply). */
export function creditOperations(legend) {
  if (legend.kind === 'add') {
    const { x, y, width, height } = legend.box
    return [{ kind: 'add_nodes', count: 1, ids: [CREDIT_NOTE_ID], shape: 'rectangle', text: legend.text, x, y, width, height, style: { ...CREDIT_NOTE_STYLE } }]
  }
  if (legend.kind === 'update') return [{ kind: 'update_nodes', target: { ids: [CREDIT_NOTE_ID] }, changes: { text: legend.text } }]
  return []
}

/** A record as a client sends it, checked: { created, deleted, sets } with known sets only, or null. */
export function cleanRecord(value) {
  if (!value || typeof value !== 'object') return null
  return {
    created: Boolean(value.created),
    deleted: Boolean(value.deleted),
    sets: ordered(Array.isArray(value.sets) ? value.sets.filter((id) => typeof id === 'string') : []),
  }
}

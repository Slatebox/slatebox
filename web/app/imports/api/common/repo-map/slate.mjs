// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// "Edit a copy": a map as ordinary notes and lines on a slate, in the places the picture has them. Each note opens the
// file that shows it (its link), its icon moves with it, and a note at the foot says where the map came from. Plain
// canvas operations, checked and applied by the engine as any edit is. Pure.
import { ROLE_LOOKS, roleIcon } from '../architecture/roles.mjs'
import { MAP_SIGNATURE } from '../agent-starters.mjs'
import { cutTo, layoutOf, widthOf } from './layout.mjs'
import { WAY, colorsOf, engineRoomOf, mapShape } from './shapes.mjs'
import { plain } from './svg.mjs'
import { folderUrl, sourceUrl } from './address.mjs'

const LINE = { uses: '#64748b', connects: '#2563eb', keeps: '#16a34a', client: '#0d9488', calls: '#7c3aed' }
// a note that is only its words: what is under it shows
const CLEAR = { backgroundColor: 'transparent', opacity: 0, borderWidth: 0, borderOpacity: 0 }
// a linked note shows its link's mark top right, and the slate's face is a little wider than the picture's: the words stop
// before both
const LINK_ROOM = 44
const FACE = 1.06
const clear = (p) => Math.max(0.8, Math.min(1, (p.x + p.width - LINK_ROOM - p.title.x) / Math.max(1, ...p.title.lines.map((l) => widthOf(l, p.title.font, true) * FACE))))
const short = (sha) => String(sha).slice(0, 7)

/** Where a box's proof is on GitHub: its folder when it is one, else the file and line that show it. */
export function boxUrl(map, box) {
  if (box.whole && box.dir) return folderUrl(map.repo, map.sha, box.dir)
  const at = box.at?.[0]
  return at ? sourceUrl(map.repo, map.sha, at.file, at.line > 1 ? at.line : null) : folderUrl(map.repo, map.sha, box.dir || '')
}

/** The operations that draw a map on an empty slate, and the slate's name. */
export function slateOperations(map, { origin = 'https://app.slatebox.com', layout = layoutOf(map, 'wide') } = {}) {
  const boxes = new Map(map.boxes.map((b) => [b.id, b]))
  const ids = new Map()
  const idOf = (id) => ids.get(id) || ids.set(id, `map-${ids.size + 1}`).get(id)
  const ops = []
  const links = []
  const note = (id, { link, ...o }, style) => {
    ops.push({ kind: 'add_nodes', count: 1, ids: [id], ...o, style })
    if (link) links.push({ kind: 'update_nodes', target: { ids: [id] }, changes: { link } })
  }
  // a frame's words are its title, top left: the frame is drawn first, so it lies under what it holds
  for (const f of [...layout.frames].sort((a, b) => b.width * b.height - a.width * a.height)) {
    note(idOf(f.id), { shape: 'roundedrectangle', text: plain(f.name), x: f.x, y: f.y, width: f.width, height: f.height, link: folderUrl(map.repo, map.sha, f.dir) },
      { backgroundColor: '#f8fafc', borderColor: '#cbd5e1', foregroundColor: '#334155', borderWidth: 1.5, fontSize: 18, fontWeight: 600, textXAlign: 'left', textYAlign: 'top', textOffset: { x: 14, y: 8 } })
  }
  for (const s of layout.strips) {
    const b = boxes.get(s.id)
    note(idOf(s.id), { shape: 'roundedrectangle', text: plain(s.lines.map((l) => cutTo(l.replace(/…$/, ''), s.font * FACE, s.width - (s.inFrame ? 16 : LINK_ROOM + 10), l.endsWith('…'))).join('\n')), x: s.x - (s.inFrame ? 5 : 0), y: s.y, width: s.width + (s.inFrame ? 5 : 0), height: s.height, ...(!s.inFrame && { link: boxUrl(map, b) }) }, s.inFrame
      ? { ...CLEAR, backgroundColor: '#f8fafc', foregroundColor: '#475569', fontSize: s.font, textXAlign: 'left' }
      : { backgroundColor: '#ffffff', borderColor: '#cbd5e1', foregroundColor: '#475569', borderWidth: 1, borderStyle: 'dashed', fontSize: s.font, textXAlign: 'left', textOffset: { x: 10, y: 0 } })
  }
  // on top of each box and moving with it: its icon, what it is in its own words, its step on the main path
  const icons = []
  for (const p of layout.boxes) {
    const b = boxes.get(p.id)
    const look = ROLE_LOOKS[b.role] || ROLE_LOOKS.library
    const colors = colorsOf(b.role)
    const id = idOf(p.id)
    const start = engineRoomOf(b.role, p)
    note(id, { shape: mapShape(b.role), text: plain(p.title.lines.join('\n')), x: p.x, y: p.y, width: p.width, height: p.height, link: boxUrl(map, b) },
      { ...colors, ...(p.step && { borderColor: WAY.line }), borderWidth: p.step ? 3 : 2, ...(look.dashed && { borderStyle: 'dashed' }), fontSize: Math.round(p.title.font * clear(p) * 10) / 10, fontWeight: 600, textXAlign: 'left', textYAlign: 'top', textOffset: { x: Math.round(p.title.x - start.x - 5), y: Math.round(p.title.y - start.y - 5) }, groupId: id })
    const icon = roleIcon(b.role)
    // the engine's smallest note is 20 across: a narrow icon grows about its middle, keeping its shape
    const { x, y, width, height } = p.icon
    const grow = Math.max(1, 20.01 / Math.min(width, height))
    const place = { x: x - (width * (grow - 1)) / 2, y: y - (height * (grow - 1)) / 2, width: width * grow, height: height * grow }
    icons.push({ kind: 'add_nodes', count: 1, ids: [`${id}-icon`], text: '', shape: { name: icon.name, d: icon.d, fillRule: icon.fillRule === 'evenodd' ? 'evenodd' : 'nonzero' }, ...place, style: { backgroundColor: b.role === 'library' ? '#64748b' : look.colors.borderColor, borderColor: look.colors.borderColor, borderWidth: 0, groupId: id } })
    icons.push({ kind: 'add_nodes', count: 1, ids: [`${id}-about`], text: plain(p.under.lines.join('\n')), shape: 'rectangle', x: p.under.x - 5, y: p.under.y - 5, width: Math.max(60, p.x + p.width * 0.97 - p.under.x + 5), height: Math.max(24, Math.ceil(p.under.lines.length * p.under.lead + 10)),
      style: { ...CLEAR, foregroundColor: '#475569', fontSize: p.under.font, textXAlign: 'left', textYAlign: 'top', groupId: id } })
    if (p.step) icons.push({ kind: 'add_nodes', count: 1, ids: [`${id}-step`], text: String(p.step), shape: 'ellipse', x: p.x - 13, y: p.y - 13, width: 34, height: 34, style: { backgroundColor: WAY.line, borderColor: '#ffffff', foregroundColor: WAY.ink, borderWidth: 2, fontSize: 15, fontWeight: 700, textXAlign: 'middle', textYAlign: 'middle', groupId: id } })
  }
  ops.push(...icons)
  layout.lines.forEach((l, i) => {
    ops.push({
      kind: 'connect_nodes', from: { ids: [idOf(l.from)] }, to: { ids: [idOf(l.to)] }, ids: [`map-line-${i + 1}`],
      style: { lineType: 'orthogonal', lineColor: l.way ? WAY.line : LINE[l.kind] || LINE.uses, lineWidth: l.way ? 4 : 2, lineOpacity: l.way ? 1 : 0.55, showParentArrow: Boolean(l.both && !l.way), showChildArrow: true, ...(l.kind === 'calls' && !l.way && { lineDash: 'dashed' }) },
    })
  })
  const foot = `Made from the public source of github.com/${map.repo} at ${short(map.sha)}. Not made or endorsed by its owners. ${layout.boxes.some((b) => b.step) ? 'The numbers follow its main path. ' : ''}Each note opens the code that shows it.`
  note(MAP_SIGNATURE, { shape: 'roundedrectangle', text: foot, x: layout.x, y: layout.y + layout.height + 40, width: Math.max(560, Math.min(900, layout.width)), height: 64, link: `${origin}/map/${map.repo}` },
    { backgroundColor: '#ffffff', borderColor: '#e2e8f0', foregroundColor: '#64748b', borderWidth: 1, fontSize: 15, textXAlign: 'left' })
  return { name: `${map.repo} architecture`.slice(0, 100), operations: [...ops, ...links] }
}

/** The slate's content, its operations applied by the engine (apply: applyPlanToJSON) in plans it takes. */
export function slateContent(map, { apply, origin, layout, perPlan = 50 }) {
  const { name, operations } = slateOperations(map, { origin, ...(layout && { layout }) })
  let slate = { options: { name, description: `Architecture of github.com/${map.repo}, drawn from its source.` }, nodes: [] }
  for (let i = 0; i < operations.length; i += perPlan) {
    slate = apply(slate, { message: `Drew ${map.repo}.`, operations: operations.slice(i, i + perPlan) }, { requireMatches: true }).slate
  }
  return { options: slate.options, nodes: slate.nodes, nativeCanvasDrawing: true }
}

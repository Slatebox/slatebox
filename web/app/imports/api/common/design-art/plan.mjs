// Where a piece of art goes on a slate, as one plan (one undo step): into a slot or in place of a drawing, onto the page
// in view, or beside what the slate holds. The canvas, Ask Slatebox and drawings.place all place art with this.
import { NODE_KEYS } from 'slateboxjs/operations'
import { artIntoPlan, artPlan, recolorPlan, recolorTokens } from 'slateboxjs/art'
import { contrast } from '../note-style.mjs'
import { besideExisting } from '../conversation-preview.mjs'
import { LOOK_COLORS, boxOf, designAt, holdsArt, isBorder, onPage, pageUnder, placeOnPage, wornArt } from './brief.mjs'

const optionsOf = (nodes) => (nodes || []).map((node) => node?.options).filter((o) => o && typeof o.id === 'string')
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0)

// Whether this engine's plans know pages (the `design` key). Its list says so in a browser too, where a plan that names
// one is refused until the engine's design part is there (executeSlateOperations waits for it).
export const knowsPages = () => 'design' in NODE_KEYS

/**
 * Art that covers its page goes over what already covers it (its background, an older scene) and under everything else:
 * the page's other notes come to the front in the order they have. Locked notes stay where they are. A border runs round
 * whatever covers the page, so it stays above that, and under what stands inside it, where its open middle hides nothing.
 */
function overTheRest(all, page, box, kind) {
  const covers = (o) => num(o.width) * num(o.height) >= box.width * box.height * 0.9 && (kind === 'border' || !isBorder(o))
  const above = all.filter((o) => o.pageId === page && !o.isLocked && !covers(o)).map((o) => o.id)
  return above.length ? [{ kind: 'update_nodes', target: { ids: above }, changes: { order: 'front' } }] : []
}

const COVERS = new Set(['scene', 'pattern', 'border'])
const HEX = /^#[0-9a-f]{6}$/i
const HIDDEN = new Set(['', 'transparent', 'none'])
const round = (n) => Math.round(n * 10) / 10
const tokenOf = (design) => (name) => (HEX.test(design?.look?.[name] ?? '') ? design.look[name] : design?.colors?.find((c) => c.name === name)?.hex)

/** How large a design's words are in a box, and the room they take. At most `tall` high a line. */
function sizeWords(words, { width, tall }) {
  const size = Math.max(12, Math.min(tall, (width * 1.45) / Math.max(6, words.length)))
  const lines = Math.max(1, Math.ceil((words.length * size * 0.58) / (width - size)))
  return { size, width: Math.min(width, (words.length / lines) * size * 0.62 + size * 2), height: size * (1.25 * lines + 0.8) }
}
const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
/** The words under a thing cut out are the page's, so they are as large as a page's words are, not as a small drawing's. */
const captionOf = (words, box, page) => (page ? sizeWords(words, { width: page.width * 0.74, tall: page.height * 0.045 }) : sizeWords(words, { width: box.width, tall: box.height * 0.12 }))

/**
 * What the design says beside its art: a note of real text, in the design's ink and font. Over art that covers its box, or
 * a page that something covers, it stands on a panel of the design's paper, so it can be read whatever is behind it;
 * inside a border, and on a card of its own (`card`), it is plain. Under a thing cut out it goes below; in a slot with no
 * room below, along the slot's foot. It wears the look's tokens, so a new look changes it too.
 */
function wordsNote(words, { box, art, design, page, into, id, over = false, card = false, taken = [] }) {
  const token = tokenOf(design)
  const covers = COVERS.has(art.kind) && art.kind !== 'border'
  const cut = !COVERS.has(art.kind)
  const sheet = design?.page
  let { size, width, height } = cut ? captionOf(words, box, sheet) : sizeWords(words, { width: box.width * 0.86, tall: box.height * 0.12 })
  let y = covers ? box.y + box.height * 0.08 : art.kind === 'border' ? box.y + (box.height - height) / 2 : box.y + box.height + size * 0.4
  let x = box.x + (box.width - width) / 2
  if (cut && sheet) x = Math.min(Math.max(x, sheet.x + sheet.width * 0.05), sheet.x + sheet.width * 0.95 - width)
  const clear = !into || (sheet && y + height <= sheet.y + sheet.height * 0.98 && !taken.some((o) => x < o.x + o.width && o.x < x + width && y < o.y + o.height && o.y < y + height))
  if (cut && !clear) {
    ({ size, width, height } = sizeWords(words, { width: box.width * 0.86, tall: box.height * 0.12 }))
    x = box.x + (box.width - width) / 2
    y = box.y + box.height * 0.96 - height
  }
  const panel = !card && (covers || (cut && !clear) || over)
  // on its panel or its card the design's paper is under it, else the page's color
  const paper = token('paper') ?? '#ffffff'
  const under = panel || card ? paper : design?.fill ?? paper
  const ink = [token('ink'), token('paper'), '#1d1a16', '#ffffff'].find((hex) => hex && contrast(hex, under) >= 4.5) ?? '#1d1a16'
  const font = design?.look?.headFont
  const wears = page && design?.look && { ...(['ink', 'paper'].filter((name) => design.look[name] && token(name) === ink).slice(0, 1).map((name) => ({ text: name }))[0]), ...(panel && design.look.paper && { fill: 'paper' }), ...(font && { font: 'headFont' }) }
  return {
    kind: 'add_nodes', count: 1, ids: [id], shape: panel ? 'roundedrectangle' : 'rectangle', text: words,
    x: round(x), y: round(y), width: round(width), height: round(height),
    style: {
      backgroundColor: panel ? paper : 'transparent', foregroundColor: ink,
      borderWidth: 0, textXAlign: 'middle', textYAlign: 'middle', fontWeight: 700, fontSize: Math.round(size),
      ...(page && { design: { page, ...(Object.keys(wears || {}).length && { wears }) } }),
    },
  }
}

/** The card of the design's paper that a thing cut out, and its words, stand on where the page is covered by a picture. */
function cardFor(boxes, { design, page, id }) {
  const pad = Math.min(design.page.width, design.page.height) * 0.05
  const x1 = Math.max(design.page.x, Math.min(...boxes.map((b) => b.x)) - pad), y1 = Math.max(design.page.y, Math.min(...boxes.map((b) => b.y)) - pad)
  const x2 = Math.min(design.page.x + design.page.width, Math.max(...boxes.map((b) => b.x + b.width)) + pad), y2 = Math.min(design.page.y + design.page.height, Math.max(...boxes.map((b) => b.y + b.height)) + pad)
  return {
    kind: 'add_nodes', count: 1, ids: [id], shape: 'roundedrectangle', text: '', x: round(x1), y: round(y1), width: round(x2 - x1), height: round(y2 - y1),
    style: { backgroundColor: tokenOf(design)('paper') ?? '#ffffff', borderWidth: 0, ...(page && { design: { page, ...(design.look?.paper && { wears: { fill: 'paper' } }) } }) },
  }
}

/** A drawing made for another design takes this one's colors, where both have a color of that name. */
const inColorsOf = (design, art) => {
  const colors = (design?.colors ?? []).filter(({ name }) => !/^color\d$/.test(name))
  const wear = (one) => (one.tokens ? { ...one, tokens: recolorTokens(one.tokens, colors) } : one)
  return colors.length ? { ...wear(art), ...(art.parts && { parts: art.parts.map(wear) }) } : art
}

/**
 * drawn: a candidate or a kept drawing { svg, title, width, height, kind?, tokens?, fit?, parts?, words? }
 * where: { noteId, pageId, x, y, width } any of them; words: false leaves the design's words out; newId: ids for new notes
 * A place given with no page is on the page it lands on.
 * → { plan, noteId } noteId: the note filled, or the first new one
 */
export function placeArt(nodes, drawn, { noteId = null, pageId = null, x, y, width, words, newId = () => `art-${Math.random().toString(36).slice(2, 12)}` } = {}) {
  const all = optionsOf(nodes)
  const given = Number.isFinite(x) || Number.isFinite(y)
  const free = () => ({ ...besideExisting(all.map(boxOf)), ...(Number.isFinite(x) && { x }), ...(Number.isFinite(y) && { y }), ...(width && { width }) })
  const wide = width ?? drawn.width
  const design = designAt(nodes, { noteId, pageId: pageId ?? (given && !noteId ? pageUnder(nodes, { ...free(), width: wide, height: (wide * drawn.height) / drawn.width }) : null) })
  const art = inColorsOf(design, drawn)
  const target = noteId ? all.find((o) => o.id === noteId && holdsArt(o)) : null
  const say = words === false ? null : words ?? art.words ?? null
  const page = design?.pageId && knowsPages() ? design.pageId : undefined
  const box = target && boxOf(target)
  const here = design?.pageId ? onPage(nodes, design.pageId) : { over: [], rest: [] }
  const hidden = (o) => HIDDEN.has(String(o.backgroundColor ?? '').toLowerCase()) && !o.svgContent && !o.image
  const over = here.over.some((o) => o.id !== noteId && !hidden(o))
  const taken = here.rest.filter((o) => o.id !== noteId).map(boxOf)
  if (target && !art.parts?.length && !target.photo) {
    const plan = artIntoPlan(art, target)
    // the words a slot shows while it waits ("Your picture") are not the design's
    if (target.slot && target.text) plan.operations[0].changes.text = ''
    if (say) plan.operations.push(wordsNote(say, { box, art, design, page, into: true, over, taken, id: newId() }))
    return { plan, noteId: target.id }
  }
  const at = box ?? (design?.page && !given ? placeOnPage(art.kind, design.page, art, { taken, below: say ? captionOf(say, design.page, design.page).height * 1.3 : 0 }) : free())
  const id = newId()
  const plan = artPlan(art, { ...at, id, ...(page && { pageId: page }) })
  if (design?.page && !art.parts?.length && (COVERS.has(art.kind) || target?.photo)) plan.operations.push(...overTheRest(all, design.pageId, design.page, art.kind).map((op) => ({ ...op, target: { ids: op.target.ids.filter((one) => one !== target?.id) } })).filter((op) => op.target.ids.length))
  const drawnAt = { ...at, width: at.width ?? art.width, height: at.height ?? ((at.width ?? art.width) * art.height) / art.width }
  // a sticker has its own white edge; anything else cut out would be lost on a picture
  const card = over && !target && !COVERS.has(art.kind) && art.kind !== 'sticker'
  const caption = say && wordsNote(say, { box: drawnAt, art, design, page, into: Boolean(target), over, card, taken, id: newId() })
  if (caption) plan.operations.push(caption)
  // on a full page it lies over something: the page's words stay in front of it, so they are still read
  else if (!target && design?.page && !COVERS.has(art.kind)) {
    const read = all.filter((o) => o.pageId === design.pageId && String(o.text ?? '').trim() && !o.isLocked && !o.image && !o.svgContent && meets(boxOf(o), drawnAt)).map((o) => o.id)
    if (read.length) plan.operations.push({ kind: 'update_nodes', target: { ids: read }, changes: { order: 'front' } })
  }
  if (card) plan.operations.unshift(cardFor([drawnAt, ...(caption ? [caption] : [])], { design, page, id: newId() }))
  // a slot that held a photo, or that a set of six takes the place of, is replaced: one undo brings it back
  if (target) plan.operations.push({ kind: 'delete_nodes', target: { ids: [target.id] } })
  // what takes a slot's place is that slot, to fill again
  if (target?.slot && page && !art.parts?.length) plan.operations[0].style.design = { page, slot: target.slot, ...(target.partName && { part: target.partName }) }
  return { plan, noteId: art.parts?.length ? null : id }
}

/** The plan that gives a design's drawings the design's colors as they are now. null when they have them all. */
export function recolorArt(nodes, { pageId = null, colors } = {}) {
  const design = designAt(nodes, { pageId })
  const to = colors?.length ? colors : design?.colors ?? []
  return to.length ? recolorPlan(wornArt(nodes, { pageId }), to) : null
}

const said = (hex) => String(hex ?? '').trim().toLowerCase()

/**
 * A plan that changes a design's look, with the design's drawings recolored in it, so the look and its art change in the
 * same undo step whoever asked. A color someone gave a drawing by hand (it is not the one the old look gave it) stays, as
 * does a drawing the plan paints itself. A plan with no look in it comes back as it is.
 * named(op): the ids of the notes an operation is about, for one that finds them another way than by their ids.
 */
export function withArtRecolored(nodes, plan, { named = (op) => op.target?.ids ?? [] } = {}) {
  const looks = (plan?.operations || []).filter((op) => op?.kind === 'update_nodes' && op.changes?.page?.look?.tokens)
  if (!looks.length) return plan
  const all = optionsOf(nodes)
  const painted = new Set(plan.operations.filter((op) => op?.changes?.artwork).flatMap((op) => op.target?.ids ?? []))
  const more = looks.flatMap((op) => (Array.isArray(op.target?.ids) ? op.target.ids : named(op)).flatMap((id) => {
    const { look } = op.changes.page
    const old = all.find((o) => o.id === id)?.look?.tokens ?? {}
    const page = all.find((o) => o.page && (o.pageSet === id || o.id === id))
    if (!page) return []
    const next = LOOK_COLORS.filter((name) => look.tokens[name]).map((name) => ({ name, hex: look.tokens[name] }))
    return wornArt(nodes, { pageId: page.id }).filter((art) => !painted.has(art.id) && painted.add(art.id)).flatMap((art) =>
      recolorPlan([art], next.filter(({ name }) => !old[name] || !art.tokens[name] || said(art.tokens[name]) === said(old[name])))?.operations ?? [])
  }))
  return more.length ? { ...plan, operations: [...plan.operations, ...more] } : plan
}

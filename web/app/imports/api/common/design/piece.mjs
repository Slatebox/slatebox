// Which pages of a design are only another size of one piece: the story of an invitation, the A4 of a flyer. Whoever opens its link
// gets the piece once, in the size that fits their screen (presentations/designPlay.mjs); everything else stays a page of its own.
//
// Nothing is left out by a guess. Where Slatebox makes another size it says so on that page ("Size of Invitation", in the name the
// engine keeps for a part of a design, which a page has no other use for), with a short print of the drawings that size was given and
// the ones it went without. It counts for as long as the page says and shows nothing of its own, so no edit has to take it off: with a
// line or a picture somebody gave to it alone, it is a page again. A page made before this counts only when it has the same words and
// the same pictures in another size.
import { readPages, wordsOf } from './pages.mjs'

/** What Slatebox itself lays under words for one shape of page (act.mjs): no part of what a page shows. */
export const PANEL = 'Panel'
export const VEIL = 'Color over the photo'

const FIRST = 'Size of '
const called = ({ name }) => name.slice(0, 20).trim()
const said = (o) => wordsOf(o).toLowerCase().replace(/[\s:,.;·–—-]+/gu, ' ').trim()
const linkOf = (o) => (o.link?.show && o.link.data ? ` ${JSON.stringify(o.link.data)}` : '')
// (a color is no other picture: "make it green" may reach one size only by the look of it)
const drawn = (svg) => String(svg).replace(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi, '').replace(/\s+/g, ' ')
const sourceOf = (o) => o.photo?.url ?? (typeof o.image === 'string' ? o.image : o.image?.url)
const picturesIn = (o) => [sourceOf(o) && `photo ${sourceOf(o)}`, o.svgContent && `drawing ${drawn(o.svgContent)}`].filter(Boolean)

/** What a page says and shows. */
function shownOn(page) {
  const parts = page.parts.filter((o) => o.partName !== PANEL && o.partName !== VEIL)
  return {
    words: new Set(parts.filter(said).map((o) => said(o) + linkOf(o))),
    pictures: [...picturesIn(page.options), ...(linkOf(page.options) ? [`page${linkOf(page.options)}`] : []), ...parts.flatMap((o) => { const pictures = picturesIn(o); return pictures.length || said(o) ? pictures : [`shape ${o.partName ?? ''}${linkOf(o)}`] })].sort(),
  }
}
const less = (all, others) => { const left = [...others]; return all.filter((one) => { const at = left.indexOf(one); if (at < 0) return true; left.splice(at, 1); return false }) }
const print = (list) => { if (!list.length) return '-'; let hash = 5381; for (const letter of list.join('\n')) hash = (Math.imul(hash, 33) ^ letter.codePointAt(0)) >>> 0; return (hash % 36 ** 5).toString(36).padStart(5, '0') }
const sameSize = (a, b) => Math.abs(a.box.width - b.box.width) < 1 && Math.abs(a.box.height - b.box.height) < 1

/** What stands on a page that Slatebox makes as another size of one: { name, box, options, parts } each, as readPages gives them. Null when it is no such thing. */
export function sizeMark(page, main) {
  const its = shownOn(page), all = shownOn(main)
  if (sameSize(page, main) || [...its.words].some((words) => !all.words.has(words))) return null
  const own = less(its.pictures, all.pictures), without = less(all.pictures, its.pictures)
  return `${FIRST}${called(main)}${own.length || without.length ? ` ${print(own)}${print(without)}` : ''}`
}

/** The page this one is a size of, with whether it leaves nothing of it out, or null. */
function mainOf(page, mates) {
  const mark = page.options.partName, its = shownOn(page)
  if (!page.parts.length) return null
  for (const main of mates) {
    if (main.id === page.id || !main.parts.length || sameSize(page, main)) continue
    const all = shownOn(main), own = less(its.pictures, all.pictures), without = less(all.pictures, its.pictures)
    if ([...its.words].some((words) => !all.words.has(words))) continue
    const whole = [...all.words].every((words) => its.words.has(words))
    if (!own.length && !without.length && whole) return { main, whole }
    const start = `${FIRST}${called(main)}`
    if (mark !== start && !mark?.startsWith(`${start} `)) continue
    const [had, went] = mark === start ? ['-', '-'] : [mark.slice(start.length + 1).match(/^(-|[0-9a-z]{5})(-|[0-9a-z]{5})$/)].flatMap((found) => (found ? [found[1], found[2]] : []))
    if (!own.length || print(own) === had) return { main, whole: whole && (!without.length || print(without) === went) }
  }
  return null
}

/** The page a new size of this one is a size of: itself, or what it is a size of already. */
export const pieceOf = (pages, page) => (page.set ? mainOf(page, mainsOf(pages, page))?.main ?? page : page)
/** The sizes of a page that gets another name go on naming it. */
export const sizesRenamed = (pages, page, name) => pages.filter((mate) => page.set && mate.set === page.set && mate.options.partName && mainOf(mate, mainsOf(pages, mate))?.main === page).flatMap(({ id, options }) => {
  const was = `${FIRST}${called(page)}`
  return options.partName.startsWith(was) ? [{ kind: 'update_nodes', target: { ids: [id] }, changes: { design: { part: `${FIRST}${called({ name })}${options.partName.slice(was.length)}` } } }] : []
})
const mainsOf = (pages, page) => { const mates = pages.filter((mate) => mate.set === page.set); return mates.filter((mate, i) => mate.id !== page.id && !String(mate.options.partName ?? '').startsWith(FIRST) && (i < mates.indexOf(page) || String(page.options.partName ?? '').startsWith(FIRST))) }

/**
 * The pieces of a design that are there in several sizes: [{ page, sizes: [ids], upright? }], none for a design whose pages all say or
 * show something of their own. page: the one a visitor sees; upright: the one for a phone held upright, when it leaves nothing out.
 */
export function piecesIn(nodes) {
  const pages = readPages(nodes).filter(({ real }) => real), pieces = new Map(), sized = new Set()
  for (const page of pages) {
    const found = page.set && mainOf(page, mainsOf(pages, page))
    if (!found || sized.has(found.main.id)) continue
    const piece = pieces.get(found.main.id) ?? { page: found.main.id, sizes: [], boxes: [] }
    // (two of one size: the second is there because somebody wanted it there)
    if (piece.boxes.some((box) => sameSize({ box }, page))) continue
    piece.sizes.push(page.id); piece.boxes.push(page.box); sized.add(page.id)
    if (!piece.upright && found.whole && tall(page.box) && !tall(found.main.box)) piece.upright = page.id
    pieces.set(found.main.id, piece)
  }
  return [...pieces.values()].map(({ boxes: _boxes, ...piece }) => piece)
}
const tall = ({ width, height }) => height / width > 1.7

/** The parts of a page as a plan gives them, read as stored ones are. */
export const partsAsStored = (notes) => notes.map(({ text, style = {} }) => ({ text, partName: style.design?.part, svgContent: style.artwork?.svg, image: style.image }))
/** The parts of a page after these changes, read as stored ones are. */
export const partsChanged = (parts, operations, idOf = (id) => id) => {
  const by = new Map(operations.filter(({ kind }) => kind === 'update_nodes').flatMap(({ target, changes }) => target.ids.map((id) => [id, changes])))
  return parts.map((o) => ({ ...o, svgContent: by.get(idOf(o.id))?.artwork?.svg ?? o.svgContent }))
}

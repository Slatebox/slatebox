// Which pages of a design are only another size of one piece: the story of an invitation, the A4 of a flyer. Whoever opens its link
// gets the piece once, in the size that fits their screen (presentations/designPlay.mjs); everything else stays a page of its own.
//
// Nothing is left out by a guess. Where Slatebox makes another size it says so on that page ("Size of Invitation", in the name the
// engine keeps for a part of a design, which a page has no other use for), with a short print of the drawings that size was given and
// the ones it went without. It counts for as long as the page says and shows nothing of its own, so no edit has to take it off: with
// words, an arrow or a picture somebody gave to it alone, it is a page again. A page made before this counts only when it has the same words and
// the same pictures in another size.
import { optionsOf, readPages, wordsOf } from './pages.mjs'

/** What Slatebox itself lays under words for one shape of page (act.mjs): no part of what a page shows. */
export const PANEL = 'Panel'
export const VEIL = 'Color over the photo'

const FIRST = 'Size of '
const called = ({ name }) => name.slice(0, 20).trim()
const said = (o) => wordsOf(o).toLowerCase().replace(/[\s:,.;·–—-]+/gu, ' ').trim()
const linkOf = (o) => (o.link?.show && o.link.data ? ` ${JSON.stringify(o.link.data)}` : '')
// (a color is no other picture: "make it green" may reach one size only by the look of it)
const drawn = (svg) => { const text = String(svg).replace(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi, '').replace(/\s+/g, ' '); return `${text.length} ${hashed(text)}${hashed(text, 7)}` }
const sourceOf = (o) => o.photo?.url ?? (typeof o.image === 'string' ? o.image : o.image?.url)
const picturesIn = (o) => [sourceOf(o) && `photo ${sourceOf(o)}`, o.svgContent && `drawing ${drawn(o.svgContent)}`].filter(Boolean)
// (a shape drawn by hand, by the strokes it is made of: a path is written anew for another size)
const strokes = (o) => { const path = [o.vectorPath, o.shape].find((value) => typeof value === 'string' && value.trim()); return /^\s*m[\s\d.,-]/i.test(path ?? '') ? ` ${path.replace(/[^a-z]/gi, '')}` : '' }

/** The pages with the lines and arrows drawn on them, which are kept with the notes they start from: `lines`, each with its words and what it joins. */
export function linesOn(nodes, pages) {
  const on = new Map(pages.flatMap((page) => [page.options, ...page.parts].map((o) => [o.id, page.id]))), by = new Map(optionsOf(nodes).map((o) => [o.id, o])), lines = new Map()
  const end = (id, page) => (!by.has(id) ? 'a free end' : on.get(id) === page ? `${by.get(id).partName ?? ''} ${said(by.get(id))}` : `elsewhere ${id}`)
  for (const node of nodes || []) for (const line of node?.relationships?.associations || []) {
    const from = line?.parentId ?? node.options?.id, to = line?.childId
    for (const page of new Set([on.get(from), on.get(to)].filter(Boolean))) {
      if (!lines.has(page)) lines.set(page, [])
      lines.get(page).push(`line ${String(line.label ?? '').trim()} | ${end(from, page)} > ${end(to, page)}`)
    }
  }
  return pages.map((page) => ({ ...page, lines: lines.get(page.id) ?? [] }))
}

/** What a page says and shows, read once for each page. */
const READ = new WeakMap()
function shownOn(page) {
  if (READ.has(page)) return READ.get(page)
  const parts = page.parts.filter((o) => o.partName !== PANEL && o.partName !== VEIL)
  const its = {
    words: new Set([...parts.filter(said).map((o) => said(o) + linkOf(o)), ...(page.lines ?? [])]),
    pictures: [...picturesIn(page.options), ...(linkOf(page.options) ? [`page${linkOf(page.options)}`] : []), ...parts.flatMap((o) => { const pictures = picturesIn(o); return pictures.length ? pictures.map((one) => one + (said(o) ? '' : linkOf(o))) : said(o) ? [] : [`shape ${o.partName ?? ''}${strokes(o)}${linkOf(o)}`] })]
  }
  its.all = JSON.stringify([[...its.words].sort(), [...its.pictures].sort()])
  READ.set(page, its)
  return its
}
const less = (all, others) => { const left = [...others]; return all.filter((one) => { const at = left.indexOf(one); if (at < 0) return true; left.splice(at, 1); return false }) }
const hashed = (text, start = 5381) => { let hash = start; for (let i = 0; i < text.length; i += 1) hash = (Math.imul(hash, 33) ^ text.charCodeAt(i)) >>> 0; return hash.toString(36) }
const print = (list) => (list.length ? (parseInt(hashed(list.join('\n')), 36) % 36 ** 5).toString(36).padStart(5, '0') : '-')
const markOn = (page) => (typeof page.options.partName === 'string' && page.options.partName.startsWith(FIRST) ? page.options.partName : null)
const sameSize = (a, b) => Math.abs(a.box.width - b.box.width) < 1 && Math.abs(a.box.height - b.box.height) < 1

/** What stands on a page that Slatebox makes as another size of one: { name, box, options, parts } each, as readPages gives them. Null when it is no such thing. */
export function sizeMark(page, main) {
  const its = shownOn(page), all = shownOn(main)
  if (sameSize(page, main) || [...its.words].some((words) => !all.words.has(words))) return null
  const own = less(its.pictures, all.pictures), without = less(all.pictures, its.pictures)
  return `${FIRST}${called(main)}${own.length || without.length ? ` ${print(own)}${print(without)}` : ''}`
}

/** The page this one is a size of, with whether it leaves nothing of it out, or null. mates: the pages of its design, in order. */
function mainOf(page, mates) {
  const mark = markOn(page), its = shownOn(page)
  if (!page.parts.length) return null
  let named = null, other = null
  for (const main of mates) {
    // (an unmarked page is a size of one before it, never of one that is marked)
    if (main.id === page.id) { if (mark) continue; break }
    if (markOn(main) || !main.parts.length) continue
    const start = `${FIRST}${called(main)}`, byName = mark === start || mark?.startsWith(`${start} `)
    named ||= byName
    if (sameSize(page, main)) continue
    const all = shownOn(main)
    if (its.all === all.all) return { main, whole: true }
    if (!mark || [...its.words].some((words) => !all.words.has(words))) continue
    const own = print(less(its.pictures, all.pictures)), without = print(less(all.pictures, its.pictures)), whole = [...all.words].every((words) => its.words.has(words))
    const [had, went] = byName ? printsIn(mark.slice(start.length)) : printsIn(mark)
    if (byName && (own === '-' || own === had)) return { main, whole: whole && (without === '-' || without === went) }
    // (its page was given another name since: it is the one with these very drawings)
    if (own === had && without === went) other ??= { main, whole }
  }
  return named ? null : other
}
const printsIn = (mark) => mark.match(/ (-|[0-9a-z]{5})(-|[0-9a-z]{5})$/)?.slice(1) ?? ['-', '-']
const matesOf = (pages, page) => pages.filter((mate) => mate.set === page.set)

/** The page a new size of this one is a size of: itself, or what it is a size of already. */
export const pieceOf = (pages, page) => (page.set ? mainOf(page, matesOf(pages, page))?.main ?? page : page)
/** The sizes of a page that gets another name go on naming it. */
export const sizesRenamed = (pages, page, name) => pages.filter((mate) => page.set && mate.set === page.set && markOn(mate) && mainOf(mate, matesOf(pages, mate))?.main.id === page.id).flatMap(({ id, options }) => {
  const was = `${FIRST}${called(page)}`
  return options.partName.startsWith(was) ? [{ kind: 'update_nodes', target: { ids: [id] }, changes: { design: { part: `${FIRST}${called({ name })}${options.partName.slice(was.length)}` } } }] : []
})

/**
 * The pieces of a design that are there in several sizes: [{ page, sizes: [ids], upright? }], none for a design whose pages all say or
 * show something of their own. page: the one a visitor sees; upright: the one for a phone held upright, when it leaves nothing out.
 */
export function piecesIn(nodes) {
  const pages = linesOn(nodes, readPages(nodes).filter(({ real }) => real)), pieces = new Map(), sized = new Set(), sets = new Map()
  for (const page of pages) { if (!sets.has(page.set)) sets.set(page.set, []); sets.get(page.set).push(page) }
  for (const page of pages) {
    const found = page.set && mainOf(page, sets.get(page.set))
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
/** The pages people are shown of a design: each piece in its main size, and in the one for a phone held upright. */
export function pagesSeen(nodes) {
  const pieces = piecesIn(nodes), unseen = new Set(pieces.flatMap(({ sizes, upright }) => sizes.filter((id) => id !== upright)))
  return readPages(nodes).filter(({ id, real }) => real && !unseen.has(id))
}

/** The parts of a page as a plan gives them, read as stored ones are. */
export const partsAsStored = (notes) => notes.map(({ text, shape, style = {} }) => ({ text, shape, partName: style.design?.part, svgContent: style.artwork?.svg, image: style.image }))
/** The parts of a page after these changes, read as stored ones are. */
export const partsChanged = (parts, operations, idOf = (id) => id) => {
  const by = new Map(operations.filter(({ kind }) => kind === 'update_nodes').flatMap(({ target, changes }) => target.ids.map((id) => [id, changes])))
  return parts.map((o) => ({ ...o, svgContent: by.get(idOf(o.id))?.artwork?.svg ?? o.svgContent }))
}

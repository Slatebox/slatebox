// A template and its content → pages of notes. The one way in, for the bench and for the app.
import { lay } from './flow.mjs'
import { pour } from './pour.mjs'
import { colors } from './theme.mjs'

export const SIZES = {
  letter: { width: 816, height: 1056, unit: 'in', w: 8.5, h: 11 }, a4: { width: 793.7, height: 1122.5, unit: 'mm', w: 210, h: 297 }, booklet: { width: 528, height: 816, unit: 'in', w: 5.5, h: 8.5 },
  '5x7': { width: 480, height: 672, unit: 'in', w: 5, h: 7 }, poster: { width: 1728, height: 2304, unit: 'in', w: 18, h: 24 }, half: { width: 528, height: 816, unit: 'in', w: 5.5, h: 8.5 }, wide11: { width: 1056, height: 816, unit: 'in', w: 11, h: 8.5 }, a4wide: { width: 1122.5, height: 793.7, unit: 'mm', w: 297, h: 210 },
  'business-card-us': { width: 336, height: 192, unit: 'in', w: 3.5, h: 2 }, 'business-card-eu': { width: 321.3, height: 207.9, unit: 'mm', w: 85, h: 55 },
  'voucher-us': { width: 816, height: 352, unit: 'in', w: 8.5, h: 3.67 }, voucher: { width: 793.7, height: 374.2, unit: 'mm', w: 210, h: 99 },
  post: { width: 1080, height: 1350, unit: 'px' }, square: { width: 1080, height: 1080, unit: 'px' }, story: { width: 1080, height: 1920, unit: 'px' }, wide: { width: 1920, height: 1080, unit: 'px' },
}
const SMALLER = new Set(['label', 'small', 'body', 'line', 'labelX', 'smallX', 'fact', 'factX', 'place', 'placeX', 'address', 'lead', 'leadX', 'act', 'item', 'foot', 'call'])
// (on a list what is there and what it costs grow together, whatever a template calls them)
const ON_A_LIST = new Set(['price', 'itemX', 'priceX', 'dish', 'big', 'bigMore', 'more'])
const size = (item) => 1 + (item.more ? 0.8 : 0) + (item.time || item.room ? 0.5 : 0), long = (sections) => sections.reduce((sum, { items }) => sum + 1.5 + items.reduce((s, item) => s + size(item), 0), 0)
/** Whole groups over `many` pages, the fullest page as little full as can be; null when that leaves a page half as full as another. */
function apart(sections, many) {
  const best = (from, pages) => {
    if (pages === 1) return { most: long(sections.slice(from)), cuts: [] }
    let found = null
    for (let to = from + 1; to <= sections.length - pages + 1; to += 1) { const rest = best(to, pages - 1), most = Math.max(long(sections.slice(from, to)), rest.most); if (!found || most < found.most) found = { most, cuts: [to, ...rest.cuts] } }
    return found
  }
  if (sections.length < many || sections.length > 14) return null
  const cuts = [0, ...best(0, many).cuts, sections.length], pages = cuts.slice(1).map((to, i) => sections.slice(cuts[i], to)), full = pages.map(long)
  return Math.min(...full) < Math.max(...full) * 0.55 ? null : pages
}
/** Groups of lines over `many` pages, about the same on each; a group that does not fit whole goes on under its name. */
function over(sections, many) {
  const all = long(sections), pages = [[]]
  let left = all / many
  for (const section of sections) {
    if (left < 3.5 && pages.at(-1).length && pages.length < many) { pages.push([]); left += all / many }
    let part = { ...section, items: [] }
    pages.at(-1).push(part)
    left -= 1.5
    for (const [i, item] of section.items.entries()) {
      if (left < size(item) * 0.5 && part.items.length > 1 && i < section.items.length - 1 && pages.length < many) { part = { ...section, items: [] }; pages.push([part]); left += all / many }
      part.items.push(item)
      left -= size(item)
    }
  }
  return pages
}
/** content → { pages: [{ notes, name, t, over, under }], c } */
export function fill(template, content, { size = template.sizes[0], theme = null, pair = null, keep = [], big = 1, prices = null, large = false } = {}) {
  const page = typeof size === 'string' ? SIZES[size] : size, print = page.unit !== 'px', scene = template.scenes ? template.scenes[content.scene] ? content.scene : Object.keys(template.scenes)[0] : null
  const themes = template.themes, theirs = typeof theme === 'object' && theme ? theme : themes[theme] ?? themes[template.scenes?.[scene]?.theme] ?? Object.values(themes)[0]
  // (more: colors of the template's own, made from theirs, by names its words and bars go by)
  const base = colors(theirs), roles = template.pairs[pair] ?? Object.values(template.pairs)[0], u = print ? Math.sqrt((page.width * page.height) / (816 * 1056)) : template.pxUnit?.(page) ?? page.width / 470
  // (a phone shows a post small: the smallest types are larger there)
  const drawn = print || template.pxUnit ? roles : { ...roles, label: { ...roles.label, size: [12.2, 12.6, 13.4] }, small: { ...roles.small, size: [13, 14, 16] }, body: { ...roles.body, size: [13.4, 15, 17.5] } }
  // ("big letters!": what is small on the page grows, the headline is as large as it goes already)
  const type = big > 1 ? Object.fromEntries(Object.entries(drawn).map(([name, role]) => [name, SMALLER.has(name) || (template.family === 'list' && ON_A_LIST.has(name)) ? { ...role, size: role.size.map((one) => one * big) } : role])) : { ...drawn }
  // (one price for all of a set menu: half as large as the name over it and never smaller than a dish, in the letters of the dishes)
  const dish = type.dish ?? type.itemX ?? type.item
  if (template.family === 'list' && dish) type.whole = { ...dish, size: roles.head.size.map((one, i) => Math.max(one * 0.5, dish.size[i])), lines: 2, balance: true, keep: false }
  // (prices: no price of a list is set larger than this. large: they asked for large letters, so the drawing gives way to them. letters: of two arrangements the one with the larger letters)
  const c = { page, u, prices, large, letters: large || (template.family === 'list' && content.oneprice === true), floor: print, margin: (template.margin ?? 46) * Math.max(u, print ? 0.78 : 0), color: { ...base, ...template.more?.(base) }, type, ...(content.theirs && { most: 0.6 }) }, d = { labels: {}, stories: [], dates: [], facts: [], ...content, scene, narrow: page.width < 600 }
  const paper = { id: 'page', page: true, x: 0, y: 0, w: page.width, h: page.height, style: { backgroundColor: c.color.paper } }, done = (...laid) => ({ c, page, pages: laid.map((one) => ({ ...one, notes: [paper, ...one.notes] })) })
  // (a card: a page for each of its sides)
  // (a week goes on over as many sheets as it needs, its days in their order)
  if (template.sides && print && d.days) for (let many = 1; many <= Math.max(1, d.days.length); many += 1) { const laid = template.sides(d, c, many).map((side, i) => ({ ...lay(side.ways, c, keep[i]), side: side.name })); if (many === d.days.length || !laid.some((page) => page.over)) return done(...laid) }
  if (template.sides && print) return done(...template.sides(d, c).map((side, i) => ({ ...lay(side.ways, c, keep[i]), side: side.name })))
  // (a program on a phone: its pages one after the other, the running order over as many as it can be read on)
  if (template.screens && !print) {
    // (what goes on over the pages: the groups of a program, the days of a week)
    const run = d.days ? d.days.map((day) => ({ ...day, items: day.items ?? [] })) : d.sections
    let held = null
    for (const order of [[run], ...[2, 3, 4, 5, 6, 7, 8].flatMap((many) => (d.days ? [many <= run.length + 1 && Array(many).fill(run)] : [apart(run, many), over(run, many)]))]) {
      const laid = order && template.screens(d, c, order).map((side, i) => ({ ...lay(side.ways, c, keep[i]), side: side.name }))
      if (!laid || laid.some((page) => page.over)) continue
      held ??= laid
      // (what goes on is read on a phone held in a hand: smaller than this, it takes a page more)
      const read = laid.every(({ notes }) => notes.every((note) => !/^(?:item.*_name|d\d+_\d+_(?:name|time))$/.test(note.id) || note.size >= page.width * 0.032))
      if (read && laid.slice(0, order.length).every(({ t }) => t > 0.3)) return done(...laid)
    }
    return done(...(held ?? template.screens(d, c, d.days ? Array(run.length + 1).fill(run) : over(run, 7)).map((side, i) => ({ ...lay(side.ways, c, keep[i]), side: side.name }))))
  }
  const ways = template.one(d, c), one = ways.length ? lay(ways, c, keep[0]) : null
  if (one && !one.over) return done(one)
  // (a long menu goes on: its groups over as many pages as they need, each with the name at its top)
  if (template.family === 'list') for (const pages of [2, 3, 4, 5, 6].flatMap((many) => [apart(d.sections, many), over(d.sections, many)])) {
    const laid = (pages ?? []).map((sections, i, all) => { const some = template.one({ ...d, sections, special: i ? null : d.special, notes: i < all.length - 1 ? null : d.notes }, c); return some.length ? lay(some, c, keep[i]) : null })
    if (laid.length > 1 && laid.every((page) => page && !page.over)) return done(...laid)
  }
  if (!template.two || !print) return done(one ?? lay(template.one({ ...d, narrow: false }, c), c))
  const best = template.two(d, c).map(([a, b]) => [lay(a, c, keep[0]), lay(b, c, keep[1])]).sort((a, b) => a[0].cost + a[1].cost - b[0].cost - b[1].cost)[0]
  // (a resume they pasted that two do not hold goes on over as many as it needs)
  if (content.theirs && (!best || best.some(({ over }) => over))) return done(...pour(template, d, c, keep))
  return best ? done(...best) : done(one)
}

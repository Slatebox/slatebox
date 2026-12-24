// The finished designs a pick shows at once, in a person's own words: which ones a kind has, each fetched only when it is
// asked for (their drawings are 430 KB of source), filled by rule (said.mjs) and laid out as real pages of a design, so the page's
// bar, exact sizes, Duplicate and every download work on them from the first moment. The page draws them as they type, and the
// server and an open slate make them from the same call, so what was picked is what opens. No agent, nothing counted.
import { fillStarter, onPage, pagePlaces, r1 } from '../library-designs/kit.mjs'
import { makeOf } from './list.mjs'
import { dayDoubt } from './read.mjs'
import { OCCASIONS, saidOf } from './said.mjs'
import { LOOK_NAMES, looksFor, looksOf, yourWords } from './your-words.mjs'

// occasion: the one it is drawn for; who: the part it says largest, without which it says nothing; when: anything else it needs
const file = (load, occasion = null, who = null, when = null) => Object.freeze({ load, occasion, who, when })
const KIDS = new Set(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'])
const isKid = ({ parts: { age } }) => !age || KIDS.has(String(age).toLowerCase()) || Number(age) <= 12
const FILES = Object.freeze({
  'reef-knot': file(() => import('../library-designs/reef-knot.mjs'), 'wedding', 'names'),
  'full-bloom': file(() => import('../library-designs/full-bloom.mjs'), 'wedding', 'names'),
  'two-brushes': file(() => import('../library-designs/two-brushes.mjs'), 'wedding', 'names'),
  toasted: file(() => import('../library-designs/toasted.mjs'), 'birthday', 'name'),
  'hat-dinosaur': file(() => import('../library-designs/hat-dinosaur.mjs'), 'birthday', 'name', isKid),
  'one-more-peg': file(() => import('../library-designs/one-more-peg.mjs'), 'shower', 'name'),
  'ruin-the-cloth': file(() => import('../library-designs/ruin-the-cloth.mjs'), 'dinner', 'host'),
  unzipped: file(() => import('../library-designs/unzipped.mjs'), 'open'),
  'empty-seat': file(() => import('../library-designs/empty-seat.mjs'), 'hiring'),
  'gym-planets': file(() => import('../library-designs/gym-planets.mjs'), 'school', 'school'),
  'one-skewer': file(() => import('../library-designs/one-skewer.mjs'), null, 'dishes', ({ parts }) => (parts.dishes?.length ?? 0) <= 6),
  'wont-forget': file(() => import('../library-designs/wont-forget.mjs'), null, 'to', ({ parts }) => Boolean(parts.why || /thank/i.test(parts.title ?? ''))),
  'long-leash': file(() => import('../library-designs/long-leash.mjs'), null, 'name', ({ text }) => /(?<!\p{L})(?:dogs?|pupp(?:y|ies)|pets?|walks?)(?!\p{L})/iu.test(text)),
  'house-number': file(() => import('../library-designs/house-number.mjs'), null, 'number'),
  'first-bowls': file(() => import('../library-designs/first-bowls.mjs')),
  'did-the-thing': file(() => import('../library-designs/did-the-thing.mjs')),
  'pistachio-bar': file(() => import('../library-designs/pistachio-bar.mjs')),
  'long-lunch': file(() => import('../library-designs/long-lunch.mjs')),
  'a-lot': file(() => import('../library-designs/a-lot.mjs')),
  bunday: file(() => import('../library-designs/bunday.mjs')),
})
const SOCIAL = ['first-bowls', 'did-the-thing', 'pistachio-bar', 'long-lunch', 'a-lot', 'bunday']
// each kind's designs, and the page of each that is the thing asked for
const HAS = Object.freeze({
  invitation: ['invitation', ['reef-knot', 'full-bloom', 'two-brushes', 'toasted', 'hat-dinosaur', 'one-more-peg', 'ruin-the-cloth']],
  flyer: ['letter', ['unzipped', 'empty-seat', 'gym-planets']],
  poster: ['poster', ['gym-planets', 'unzipped']],
  menu: ['letter', ['one-skewer']],
  card: ['front', ['wont-forget']],
  'business-card': ['us_front', ['long-leash', 'house-number']],
  post: ['post', SOCIAL],
  story: ['story', SOCIAL],
})
const drawnFor = (kind) => HAS[kind]?.[1] ?? []
/** Every design a kind has: the drawn ones, then the looks made of nothing but their own words (your-words.mjs). */
export const starterNames = (kind) => (HAS[kind] ? [...HAS[kind][1], ...looksOf(kind)] : [])
/** Whether a name is one this kind has: what the server lets a page ask for. */
export const isStarter = (kind, name) => starterNames(kind).includes(name)
const kept = new Map()
export async function loadStarter(name) {
  if (LOOK_NAMES.includes(name)) { if (!kept.has(name)) kept.set(name, yourWords(name)); return kept.get(name) }
  if (!FILES[name]) return null
  if (!kept.has(name)) kept.set(name, (await FILES[name].load()).default)
  return kept.get(name)
}

const THREE = 3 // and a fourth card for one drawn from their words, so a row is full
/**
 * A kind's designs in the order they fit what was said. One drawn for an occasion comes first when that is the occasion, and is
 * never shown for another: the rest are looks made of their own words. Nothing said yet: every drawn one, with its example words.
 */
export function startersFit(kind, text, now = new Date()) {
  const said = saidOf(text, now, kind), drawn = drawnFor(kind)
  const looks = looksFor(kind, said.occasion, said.parts)
  const fill = (names, least = THREE) => ({ said, names: [...names, ...looks.slice(0, Math.max(0, least - names.length))] })
  if (!says(said, kind)) {
    const fits = said.occasion ? drawn.filter((name) => FILES[name].occasion === said.occasion) : drawn
    return fill(fits.length || said.occasion ? fits : drawn, !said.occasion && drawn.length > THREE ? 7 : THREE)
  }
  // (another language: only a design none of whose words are ours in English once ours are left off)
  const fits = drawn.filter((name) => { const { occasion, who, when } = FILES[name]; return !SOCIAL.includes(name) && (!occasion || occasion === said.occasion) && (!who || said.parts[who]) && (!when || when(said)) && (!said.tongue || occasion === 'wedding') })
  return fill(fits)
}
/** Whether they said anything a page can hold. */
const says = ({ parts }, kind) => Object.keys(parts).some((id) => !['what', 'team', 'host', 'hours', 'sign'].includes(id)) && Boolean(parts.title || parts.names || parts.name || kind !== 'post' && kind !== 'story')

/** What a slate made from these words is named, "Wren and Otis, invitation": who it is for and what it is. Null when they do not say. */
export function calledFrom(kind, said) {
  const { names, name, title } = said.parts, speaks = kind === 'post' || kind === 'story'
  const who = (speaks ? null : names ? names.slice(0, 2).join(` ${said.tongue?.and ?? 'and'} `) : name) ?? title?.replace(/[.!?]+$/, '')
  return who ? `${who.length > 60 ? `${who.slice(0, 60).replace(/\s+\S*$/, '')}…` : who}, ${makeOf(kind).label.toLowerCase()}`.slice(0, 80) : null
}

// ---- what of their words is not on it ---------------------------------------------------------------------------------------
const SMALL = new Set('a an the and or & of for to at in on by with from is are am be been will was were we our ours us my me i you your they their he she his her it its this that these those there please make create design draw print build write need want like would let lets can could some one new turning turns starts starting start begins getting get come join have has o clock oclock sharp pm am about saying says say called named hosted held featuring where when who what time date day place location address party ceremony celebration invitation invitations invite invites save flyer flyers flier fliers leaflet handout poster posters card cards menu menus logo post posts story sign ad announcement business visiting greeting social instagram facebook linkedin letter small large big square printed simple nice beautiful x inch inches size'.split(' '))
const plainWord = (word) => word.toLowerCase().replace(/[’']s?$/u, '').replace(/[’']/g, '').replace(/[.\-_]+$/, '')
const wordsOf = (text) => [...String(text ?? '').matchAll(/[\p{L}\p{N}&](?:[\p{L}\p{N}@_+’'./-]*[\p{L}\p{N}])?/gu)]
const TH = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth', twenty: 'twentieth', thirty: 'thirtieth', forty: 'fortieth', fifty: 'fiftieth', sixty: 'sixtieth', seventy: 'seventieth', eighty: 'eightieth', ninety: 'ninetieth' }
/** What they said that a page does not say, in their own words: ["Black tie", "Parking at the church"]. */
export function leftOff(said, shown, { occasion = null } = {}) {
  const on = new Set(shown.flatMap((text) => wordsOf(text).map(([word]) => plainWord(word))))
  if (said.parts.age && on.has(plainWord(said.parts.age))) for (const word of [TH[said.parts.age] ?? `${said.parts.age}th`, `${said.parts.age}st`, `${said.parts.age}nd`, `${said.parts.age}rd`, 'years', 'old', 'birthday']) on.add(word)
  if (said.day && wordsOf(said.parts.day).every(([word]) => on.has(plainWord(word)))) for (const [word] of wordsOf(`${said.day.said} ${said.day.other ?? ''} ${said.day.line}`)) on.add(plainWord(word))
  const pictured = occasion ? [...said.text.matchAll(new RegExp(OCCASIONS[occasion].source, 'giu'))].map(({ index, 0: found }) => [index, index + found.length]) : []
  const missing = wordsOf(said.text).filter((match) => { const word = plainWord(match[0]); return !SMALL.has(word) && !on.has(word) && !/^(?:20\d\d)$/.test(word) && !pictured.some(([from, to]) => match.index >= from && match.index < to) })
  const runs = []
  for (const match of missing) {
    const last = runs.at(-1), end = match.index + match[0].length
    // two words with only small ones between them are one thing they said
    if (last && !/[,;:.!?\n]\s/.test(said.text.slice(last.end, match.index)) && wordsOf(said.text.slice(last.end, match.index)).every(([word]) => SMALL.has(plainWord(word)))) last.end = end
    else runs.push({ start: match.index, end })
  }
  return [...new Set(runs.map(({ start, end }) => said.text.slice(start, end)))]
}
/** The parts a page of their own words goes without, and what somebody who made one would miss. */
function wants(kind, { occasion, parts, text }) {
  if (kind === 'business-card') return ['work', 'phone']
  if (kind === 'menu') return ['dishes']
  if (['card', 'post', 'story'].includes(kind)) return []
  if (occasion === 'hiring' || /(?<!\p{L})(?:lost|missing|found|for (?:rent|sale)|tutoring|lessons)(?!\p{L})/iu.test(text)) return ['reply']
  return parts.place || kind !== 'poster' ? ['day', 'time', 'place'] : ['day', 'place']
}

/**
 * One design in these words. → { starter, page, called, filled, missing: [what it was not told, in words], added: [ours that stayed],
 * left: [theirs that it has no room for], doubt: what does not add up, or null }
 * page: the shape to show and open on. called: what its slate is named, "Wren and Otis, invitation", or the design's own name. Told nothing it can use, it keeps its own example words (filled: false).
 */
export function wordStarter(starter, kind, said) {
  const page = HAS[kind]?.[0], none = { missing: [], added: [], left: [], doubt: null }
  const parts = starter.plain ? starter.partsOf(kind) : starter.parts ?? []
  if (!says(said, kind) || !parts.some(({ id }) => said.parts[id])) return { starter: starter.plain ? starter.example(kind) : starter, page, called: starter.title, filled: false, ...none }
  const called = calledFrom(kind, said) ?? starter.title, doubt = said.parts.day ? dayDoubt(said.day) : null
  // (a card says it over four sides, a business card over two)
  const shownOn = ({ pages }) => pages.filter(({ shape }) => kind === 'card' || shape.id === page || (kind === 'business-card' && shape.id === 'us_back')).flatMap(({ notes }) => notes.map(({ text }) => text).filter(Boolean))
  if (starter.plain) {
    const made = starter.draw(kind, said.parts, said.occasion)
    return { starter: made, page, called, filled: true, added: [], doubt, left: leftOff(said, shownOn(made)), missing: parts.filter(({ id }) => wants(kind, said).includes(id) && !said.parts[id]).map(({ is }) => is) }
  }
  // "Open day at Alder & Finch": who it is and where it is are one, so the page says it once
  const { place, ...rest } = said.parts
  const once = place && parts.some(({ id }) => rest[id] === place)
  const { starter: filled, missing, added } = fillStarter(starter, once ? rest : said.parts, { ours: !said.tongue })
  const { occasion } = FILES[nameOf(starter)] ?? {}
  return { starter: filled, page, called, filled: true, added, doubt, left: leftOff(said, shownOn(filled), { occasion }), missing: missing.filter(({ id }) => !(once && id === 'place')).map(({ is }) => is) }
}
const nameOf = ({ slug }) => String(slug).replace(/^design-/, '')

/**
 * What was said after a design was opened ("reply to 555 0100 by October 1"), put where its designer has room for it: the design in
 * the words before and in both, compared. made: { make, starter, text }; pages: readPages'. → { plans, words, pages, text } or
 * null when it says nothing the design was still without. A note somebody has changed since is left as they have it.
 */
export async function moreSaid(made, more, pages, now = new Date()) {
  const starter = made && HAS[made.make] && await loadStarter(made.starter)
  const said = String(more ?? '').trim().replace(/^(?:(?:and|also|please|oh)[, ]+)*(?:(?:can|could) you )?(?:(?:add|put(?: on)?|write|say) (?:that )?(?!["“]))?(?:(?:it['’]?s|it is) (?=(?:on|at|in|from) ))?(?:(?:the |our )?(?:date|day|time|place|address|location|venue|reply(?: line)?|rsvp|phone(?: number)?|number|email) is )?/iu, '')
  if (!starter || !said || said.length > 300 || /\?\s*$/.test(said) || /^(?:make|change|turn|set|move|delete|remove|draw|try|give|show|find|create|build|start|open|send|share|undo|use|replace|swap|what|who|how|why|can|could|do|does|is|are|i|let['’]?s|plan|schedule|vote|invite|remind)(?![\p{L}])/iu.test(said)) return null
  const text = [made.text?.trim().replace(/[.\s]+$/, ''), said].filter(Boolean).join('. ')
  const [was, next] = [made.text ?? '', text].map((words) => { const { said: read } = startersFit(made.make, words, now); return { read, one: wordStarter(starter, made.make, read) } })
  if (!next.one.filled) return null
  const fills = Object.keys(next.read.parts).filter((id) => !was.read.parts[id] && ASKED.has(id))
  // only when it adds: what was read before is read the same, and all of what they say now is on it
  if (!fills.length || Object.entries(was.read.parts).some(([id, value]) => id !== 'about' && JSON.stringify(next.read.parts[id]) !== JSON.stringify(value)) || next.one.left.length > was.one.left.length) return null
  const page = pages.find(({ id }) => next.one.starter.pages.some(({ shape }) => id.endsWith(`${shape.id}_page`)))
  if (!page) return null
  const prefix = page.id.slice(0, page.id.length - next.one.starter.pages.map(({ shape }) => `${shape.id}_page`).find((end) => page.id.endsWith(end)).length)
  const drawn = [was, next].map(({ one }) => new Map(pagedPlans(one.starter, { first: one.page, prefix }).plans.flatMap(({ operations }) => operations).map((op) => [op.ids[0], op])))
  const operations = [], words = [], on = []
  for (const here of pages) {
    const at = drawn[1].get(here.id)
    if (!at || Math.abs(at.width - here.box.width) > 1 || Math.abs(at.height - here.box.height) > 1) continue
    const parts = new Map(here.parts.map((o) => [o.id, o])), dx = here.box.x - at.x, dy = here.box.y - at.y, before = operations.length
    const mine = ([, op]) => op.style.design?.page === here.id && Boolean(String(op.text ?? '').trim())
    for (const [id, op] of [...drawn[1]].filter(mine)) {
      const old = drawn[0].get(id), now_ = parts.get(id)
      if (!now_ && old) continue // they took it out
      if (!now_) { operations.push({ ...op, x: r1(op.x + dx), y: r1(op.y + dy) }); words.push(op.text); continue }
      if (!old || String(now_.text) !== String(old.text) || now_.isLocked) continue
      const changes = { ...(op.text !== old.text && { text: op.text }), ...Object.fromEntries(['x', 'y', 'width', 'height'].filter((key) => op[key] !== old[key]).map((key) => [key, r1(op[key] + (key === 'x' ? dx : key === 'y' ? dy : 0))])), ...(op.style.fontSize !== old.style.fontSize && { fontSize: op.style.fontSize }) }
      if (Object.keys(changes).length) operations.push({ kind: 'update_nodes', target: { ids: [id] }, changes })
      if (changes.text) words.push(op.text)
    }
    const gone = [...drawn[0]].filter(mine).filter(([id, op]) => !drawn[1].has(id) && parts.has(id) && String(parts.get(id).text) === String(op.text) && !parts.get(id).isLocked).map(([id]) => id)
    if (gone.length) operations.push({ kind: 'delete_nodes', target: { ids: gone } })
    if (operations.length > before) on.push(here)
  }
  if (!words.length) return null
  const plans = []
  for (let k = 0; k < operations.length; k += OPS) plans.push(operations.slice(k, k + OPS))
  return { plans, words: [...new Set(words)], pages: on, text }
}
const ASKED = new Set(['names', 'name', 'day', 'time', 'place', 'reply', 'phone', 'work', 'from', 'dishes', 'hours', 'jobs', 'age', 'school', 'team', 'to', 'why'])

const OPS = 50
/**
 * The plans that put a design on a slate as pages. at: where its first page goes; prefix: keeps ids apart on a slate that has
 * notes; first: the shape to put first (what was asked for), the others in their own order after it.
 * → { plans, pages: [page ids], open: the id of the page to show }
 */
export function pagedPlans(starter, { at = { x: 0, y: 0 }, prefix = '', first = null, title = starter.title } = {}) {
  const order = [...starter.pages].sort((a, b) => (b.shape.id === first) - (a.shape.id === first))
  const places = pagePlaces(order)
  const operations = [], pages = []
  order.forEach(({ shape, notes }, i) => {
    const place = places[i], pageId = `${prefix}${shape.id}_page`
    pages.push(pageId)
    const size = shape.print ? { unit: shape.print.unit, w: shape.print.w, h: shape.print.h, bleed: shape.print.bleed, margin: shape.print.margin } : { unit: 'px', w: shape.width, h: shape.height, ...(shape.id === 'story' && { safe: 'story' }) }
    for (const { one: _one, beside: _beside, ...note } of notes) {
      const { locked: _locked, groupId: _group, ...style } = note.style
      const [id] = note.ids
      const isPage = id === 'page', words = Boolean(String(note.text || '').trim())
      // a sticker keeps its round outline and the room it has for its words; plain words are plain notes, fitted on the page
      const plain = words && style.role !== 'badge'
      const box = plain ? onPage(note) : note
      operations.push({
        ...note, ...(plain && { shape: 'rectangle' }), ids: [`${prefix}${shape.id}_${id}`], x: r1(box.x + place.x + at.x), y: r1(box.y + place.y + at.y), width: r1(box.width), height: r1(box.height),
        style: { ...style, ...(isPage ? { page: { ...size, name: shape.name, index: i, ...(order.length > 1 && { set: i ? pages[0] : {} }) } } : { design: { page: pageId, part: partName(id), ...(words && { fit: 'shrink' }) } }) },
      })
    }
  })
  const plans = []
  for (let k = 0; k < operations.length; k += OPS) plans.push({ message: `Opened ${title}`, operations: operations.slice(k, k + OPS) })
  return { plans, pages, open: pages[0] }
}
const partName = (id) => id.replace(/_/g, ' ').replace(/^./, (letter) => letter.toUpperCase()).slice(0, 40)

const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0])
export const ALL_THERE = 'Every word you gave me is on it.'
/**
 * What Slatebox says beside a design it filled: a day that does not add up, which of their words are not on it, what they did not
 * say, and which words are its own. Plain sentences, and never that all of it is there when it is not.
 */
export function toldOf({ filled, missing, added, left = [], doubt = null }) {
  if (!filled) return 'These are example words. Double-click any of them, or tell me what it should say.'
  const out = doubt ? [doubt] : [], some = left.slice(0, 2).map((words) => `“${words}”`)
  if (left.length) out.push(`I left off ${left.length > 2 ? `${some.join(', ')} and ${left.length - 2 === 1 ? 'one more thing' : `${left.length - 2} more things`}` : list(some)}: say add “${left[0]}” and I will.`)
  if (missing.length) out.push(left.length ? `I did not find ${list(missing)} in your words.` : `You did not say ${list(missing)}, so ${missing.length > 1 ? 'they are' : 'it is'} not on there. Tell me and I will add ${missing.length > 1 ? 'them' : 'it'}.`)
  if (!left.length && !missing.length) out.push(ALL_THERE)
  const ours = added.filter((words) => /\p{L}{3}/u.test(words)).slice(0, 2)
  if (ours.length) out.push(`I kept “${list(ours)}”. The rest is yours.`)
  return out.join(' ')
}

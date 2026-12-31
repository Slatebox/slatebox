// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// How the words of a design are cut and what leads. The model cuts them; what it cuts badly is put right here with their own words and
// nothing else, so no fact can change: a piece is split, two are joined, or two change places.
//
//   listsOf(design)               the lists they wrote: [{ heading, items }], heading '' where they gave none
//   priceIn(text)                 { item, price } of a thing on a list, or null
//   asList(words, design)         "Tacos: al pastor $4" as a heading and a thing, and every thing with its group and price (kinds.mjs has the shape)
//   together(words, design)       "Noor", "16", "Has first aid" as "Noor, 16, has first aid"
//   greet(words, design, greeting)  what a page of its kind says of itself, where nobody said it
//   leading(words, design)        the event, the offer or the thing leads a page people walk past, and is never its smallest line
//   detailAlone(words, design)    a headline that is a detail and that nothing here can put right, or null: words.mjs sends that back once
//   plainMarks(text, design)      "Grandparents'' 50th" with one apostrophe
//
// Each leaves a page that is right as it is, and is done once: what comes out goes through again unchanged. Pure.
import { DESIGN_LABELS } from '../../imports/api/common/design/request.mjs'
import { monthsIn, weekdaysIn } from './given.mjs'
import { isKin } from './asides.mjs'
import { EVENT, greets } from './sayings.mjs'
import { WORD, fold, looksNamed } from './spelling.mjs'

const spaced = (text) => fold(text).replace(/\s+/g, ' ').trim()
const wordsIn = (text) => (String(text ?? '').replace(/[’‘`´]/g, "'").match(WORD) ?? []).map((word) => fold(word).replace(/'/g, ''))
const flat = (text) => wordsIn(text).join(' ')
const upper = (text) => text.replace(/^(["“'¡¿(]*)(\p{Ll})/u, (_, mark, letter) => mark + letter.toUpperCase())
const next = (words) => Math.max(0, ...words.map(({ n }) => n)) + 1
const named = new RegExp(`(?<![\\p{L}-])(?:${DESIGN_LABELS.join('|')}|flier|invite|leaflet|men[uú]|cardápio|speisekarte)s?(?![\\p{L}-])`, 'iu')

// ---- lists ---------------------------------------------------------------------------------------------------------------

// a word before a colon that says what follows, and is over no list
const NO_HEADING = /^(?:when|where|what|who|why|how|time|times|date|dates|day|days|place|venue|location|address|contact|phone|tel|call|text|email|mail|web|website|site|rsvp|reply|note|notes|ps|p s|nb|me|from|to|by|subtitle|title|headline|tagline|saying|says|size|colou?rs?|style|theme|bring|please|soloists?|conductors?|starring|with|featuring|hosted by|speakers?|lost|found|missing|wanted|new address|cost|price|fee|tickets?|entry|doors?|hours|open|wifi|wi-fi|code|cu[aá]ndo|d[oó]nde|fecha|hora|lugar|wann|wo|quand|o[uù]|quando|onde|sign|post|flyer|poster)$/
const PRICE = '(?:from\\s+|ab\\s+|desde\\s+)?(?:[$€£¥]\\s?\\d{1,5}(?:[.,]\\d{1,3})*|\\d{1,3}(?:[.,]\\d\\d)?\\s?[$€£¥円]|\\d{0,3}[.,]\\d\\d(?!\\d)|\\d{1,3}(?:\\s?(?:dollars?|bucks?|euros?|pesos|reais|usd|eur|c|¢)(?!\\p{L}))?)'
const PER = "(?:\\s?(?:/\\s?\\p{L}{1,10}|each|ea|apiece|obo|pp|per \\p{L}+|an? \\p{L}+|for \\d{1,2}|la pieza|c\\/u|cada uno|cada una|stück|pièce))?"
const ITEM = new RegExp(`^(?<item>.*\\p{L}[\\p{L}\\p{N})!'’%"”]*)(?:\\s*[:–—-]+\\s*|\\s*\\.{2,}\\s*|\\s+)(?<price>${PRICE}${PER})[.;,]?$`, 'iu')
// "doors 6", "ages 5", "room 4", "from 10": a number that is no price
const NOT_PRICED = /(?:^|\s)(?:doors?|show|film|music|starts?|ends?|begins?|opens?|closes?|room|rm|apt|suite|unit|stall|booth|lot|gate|dock|table|no|number|ages?|at|from|under|over|for|to|since|by|until|til|till|pier|route|highway|chapter|vol|volume|part|level|grade|year|team|troop|post|class|hall|studio|page|floor|top|formula|and|or|of|the|a|an|is|now|then|act|phase|week|weeks|day|lane|street|st|ave|bus|line|platform|a las|um|à|às)$/i
export function priceIn(text) {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim(), match = line.length <= 90 && ITEM.exec(line)
  if (!match) return null
  const { item, price } = match.groups, marked = /[$€£¥円¢]|[.,]\d\d(?!\d)|\b(?:dollars?|bucks?|euros?|pesos|reais|c)\b/iu.test(price)
  // ("May 3")
  if (/(?:^|\s)(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?$/i.test(item) && !marked) return null
  if (NOT_PRICED.test(item.trim()) || /[.!?]$/.test(item) || (!marked && (weekdaysIn(item).size || monthsIn(item).size || /@|\d\s*$/.test(item)))) return null
  return { item: item.trim(), price: price.trim() }
}

const reading = new WeakMap()
export function listsOf(design) {
  if (reading.has(design)) return reading.get(design)
  const lists = [], open = { heading: '', items: [] }, lines = String(design.words ?? '').split(/\.(?=\s|$)|[;!?\n]/u).map((line) => line.trim())
  const cut = (text) => whole((/\s\/\s/.test(text) ? text.split(/\s\/\s/) : text.split(/,\s+/)).flatMap((part) => { const both = /^(.+\d\S*)\s+(?:and|&|y|e|et|und)\s+(.+\d\S*)$/iu.exec(part); return both && priceIn(both[1]) && priceIn(both[2]) ? [both[1], both[2]] : [part] }).map((part) => part.trim()).filter(Boolean))
  // "Mussels, cider 16, Green salad 6": where things have prices, one without is the first half of the next
  const whole = (parts) => (parts.filter(priceIn).length < 2 ? parts : parts.reduce((out, part) => { const last = out.at(-1); if (last && !priceIn(last)) out[out.length - 1] = `${last}, ${part}`; else out.push(part); return out }, []))
  lines.forEach((line, i) => {
    // "A menu for Tolliver: Small: leeks 9, …", "wine list: Reds: …": what it is for is no heading
    const [, first, rest] = /^([^:]*):\s+(\S.*)$/u.exec(line) ?? []
    if (rest && (((named.test(first) || first.split(/\s+/).length > 3) && /:/.test(rest)) || /^\p{L}[^:,;]{1,28}:\s/u.test(rest))) line = rest
    const head = /^(\p{L}[\p{L}\p{M}'’& -]{1,28}?)\s*(?::|\s[-–—])\s*(\S.*)$/u.exec(line), under = head && cut(head[2])
    const heads = head && head[1].split(/\s+/).length <= 3 && !NO_HEADING.test(spaced(head[1])) && !named.test(head[1]) && !weekdaysIn(head[1]).size && !monthsIn(head[1]).size
    if (heads && (under.filter(priceIn).length > 1 || (/^[^–—-]*:/.test(head[0]) && under.length > 0))) return lists.push({ heading: head[1].trim(), items: under })
    // a heading on a line of its own, with the things below it
    if (line && !/\d|[,:]/.test(line) && line.split(/\s+/).length <= 3 && !named.test(line) && !NO_HEADING.test(spaced(line)) && lines[i + 1] && priceIn(lines[i + 1]) && lines[i + 2] && priceIn(lines[i + 2])) return lists.push({ heading: line, items: [] })
    return open.items.push(...cut(line.replace(/^[^:]*:\s+(?=.*\d)/u, '')).filter(priceIn))
  })
  // things on lines of their own below a heading belong to it, until the next one or an empty line
  for (const list of lists.filter(({ items }) => !items.length)) {
    const from = lines.indexOf(list.heading) + 1
    for (let i = from; i < lines.length && lines[i] && priceIn(lines[i]); i += 1) { list.items.push(lines[i]); open.items = open.items.filter((item) => item !== lines[i]) }
  }
  const many = lists.filter(({ items }) => items.length > 1), sure = many.length > 1 ? lists.filter(({ items }) => items.length) : many, priced = [...sure, open].flatMap(({ items }) => items).filter(priceIn).length
  // one heading alone is one only over prices or on a menu
  const headed = sure.length > 1 || priced > 2 || design.id === 'menu' ? sure : []
  const out = [...headed, ...(open.items.length ? [open] : [])]
  reading.set(design, out)
  return out
}

/** Their lists on the page, whatever the model glued together. Nothing changes where there is no list. */
export function asList(words, design) {
  const lists = listsOf(design), headings = lists.filter(({ heading }) => heading)
  const under = (text) => { const item = flat(text); return headings.find(({ items }) => items.some((each) => flat(each) === item || flat(priceIn(each)?.item ?? each) === flat(priceIn(text)?.item ?? text))) }
  const headOf = (text) => headings.find(({ heading }) => flat(heading) === flat(text))
  let n = next(words), moved = false
  const out = []
  for (const word of words) {
    if (word.by !== 'them' || word.level === 'headline' && !/\d.*\d/.test(word.text)) { out.push(word); continue }
    const parts = pieces(word.text)
    if (parts.length < 2) { out.push(word); continue }
    moved = true
    parts.forEach((text, i) => out.push(i ? { ...word, n: n++, level: word.level === 'headline' ? 'small' : word.level, text } : { ...word, text }))
  }
  /** "Tacos: al pastor $4, carnitas $4" → three pieces; one that is no list stays one. */
  function pieces(text) {
    const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
    const cut = lines.flatMap((line) => {
      const [, first, rest] = /^([^:]{2,30}):\s*(\S.*)$/u.exec(line) ?? []
      const head = first && headOf(first), body = head ? rest : line
      const things = things_(body)
      return head ? [first, ...things] : things
    })
    return cut.length > 1 && (cut.some((part) => headOf(part)) || cut.every((part) => priceIn(part) || under(part))) ? cut : [text]
  }
  function things_(body) {
    const cut = (/\s\/\s/.test(body) ? body.split(/\s\/\s/) : body.split(/[,;]\s+/)).map((part) => part.trim()).filter(Boolean)
    return cut.length > 1 && (cut.every((part) => priceIn(part)) || cut.every((part) => under(part) && !priceIn(part))) ? cut : [body]
  }
  const isThing = (word) => word.by === 'them' && word.level !== 'headline' && !headOf(word.text) && (priceIn(word.text) || under(word.text))
  const things = out.filter(isThing), priced = things.filter(({ text }) => priceIn(text))
  if (priced.length < 3 && !(things.length > 2 && things.some(({ text }) => under(text)))) return { words: words.map(bare), moved: false }
  // the heading a thing stands under is on the page, once
  for (const list of headings) {
    const its = things.filter(({ text }) => under(text) === list)
    if (its.length && !out.some((word) => word.level !== 'headline' && flat(word.text) === flat(list.heading))) { out.splice(out.indexOf(its[0]), 0, { n: n++, text: upper(list.heading), by: 'them', level: its[0].level }); moved = true }
  }
  // in the order they gave them, a heading before its own; the block stands where its first line stood
  const typed = ` ${flat(design.words)} `, at = (text) => { const i = typed.indexOf(` ${flat(text)} `); return i < 0 ? typed.indexOf(` ${flat(priceIn(text)?.item ?? text)} `) : i }
  const heads = out.filter((word) => word.level !== 'headline' && word.by === 'them' && headOf(word.text) && things.some(({ text }) => under(text) === headOf(word.text)))
  const block = [...things, ...heads], first = out.findIndex((word) => block.includes(word))
  const list = []
  for (const word of [...things].sort((a, b) => { const [x, y] = [at(a.text), at(b.text)]; return x < 0 || y < 0 ? 0 : x - y })) {
    const head = heads.find((each) => headOf(each.text) === under(word.text))
    if (head && !list.includes(head)) list.push(head)
    const same = head && list.findLastIndex((each) => each === head || (each !== word && under(each.text) === headOf(head.text)))
    if (head) list.splice(same + 1, 0, word); else list.push(word)
  }
  const capital = list.some(({ text }) => /^\P{L}*\p{Lu}/u.test(text))
  const set = list.map((word) => {
    if (heads.includes(word)) { const text = (capital ? upper(word.text) : word.text).replace(/\s*:$/, ''); return { ...bare(word), text, group: text } }
    const own = priceIn(word.text), item = own?.item ?? word.text, name = capital && /^\p{Ll}+(?:[\s'’-]|$)/u.test(item) ? upper(item) : item, head = heads.find((each) => headOf(each.text) === under(word.text))
    return { ...bare(word), text: own ? `${name} ${own.price}` : name, group: head ? (capital ? upper(head.text) : head.text).replace(/\s*:$/, '') : '', item: name, price: own?.price ?? '' }
  })
  const rest = out.filter((word) => !block.includes(word)).map(bare), before = out.slice(0, first).filter((word) => !block.includes(word)).length
  return { words: [...rest.slice(0, before), ...set, ...rest.slice(before)], moved }
}
const bare = ({ group: _g, item: _i, price: _p, ...word }) => word

// ---- short facts about one ------------------------------------------------------------------------------------------------

const ABOUT_ONE = /^(?:has|is|speaks|plays|loves|knows|certified|trained|experienced|licensed)\b/i
/** An age and what somebody is or has, on the line with their name. Their own order, their own words. */
export function together(words, design) {
  if (design.id === 'card') return words
  const typed = ` ${flat(design.words)} `
  let out = words
  const small = ({ by, level }) => by === 'them' && level !== 'headline'
  const join = (one, two) => {
    const text = `${one.text.replace(/[.,;]+$/, '')}, ${/^\p{Lu}\p{Ll}/u.test(two.text) ? two.text[0].toLowerCase() + two.text.slice(1) : two.text}`
    if (text.length > 48) return one
    const both = { ...one, text }
    out = out.filter((word) => word !== two).map((word) => (word === one ? both : word))
    return both
  }
  for (const age of words.filter((word) => small(word) && /^\d{1,2}\.?$/.test(word.text.trim()))) {
    const number = age.text.trim().replace('.', '')
    const said = new RegExp(` (?:she|he|they|shes|hes|theyre|is|turning|aged?)(?: is| are)? ${number} `).test(typed)
    const who = said && out.find((word) => small(word) && word !== age && looksNamed(word.text, design) && new RegExp(` ${flat(word.text)}(?: \\w+){0,4} ${number} `).test(typed))
    if (!who) continue
    const line = join(who, { ...age, text: number })
    if (line === who) continue
    out = out.filter((word) => word !== age)
    for (const more of out.filter((word) => small(word) && word !== line && ABOUT_ONE.test(word.text) && word.text.split(/\s+/).length < 5 && typed.includes(` ${number} ${flat(word.text)} `))) { join(line, more); break }
  }
  return out
}

// ---- what leads ------------------------------------------------------------------------------------------------------------

/** Read by people who walk past, or scroll past. */
const PASSED = new Set(['flyer', 'poster', 'sign', 'banner', 'ticket', 'announcement', 'door-hanger', 'post', 'story', 'ad', 'program'])
const OFFERS = /%|\bturn(?:s|ing) \d|\bhalf\b|\bfree \p{L}|\bsale\b|\bhiring\b|\bwanted\b|\bneeded\b|\b(?:lost|missing|found|moving|moved|closed|closing|open|opening|reopening|sold|back|reward|cancel\p{L}*|postponed|thank|welcome|now)\b|^new\b|\d[\d,.]{2,}/iu
const clock = /\b\d{1,2}(?::\d\d)?\s?(?:am|pm|a\.m|p\.m|h|uhr)\b|\bnoon\b|\bmidnight\b/i
// ("Second Cup Sunday" is a name: it has no number, and more in it than a day)
const onlyWhen = (text) => (/\d/.test(text) ? weekdaysIn(text).size > 0 || monthsIn(text).size > 0 || clock.test(text) : wordsIn(text).length > 0 && wordsIn(text).every((word) => weekdaysIn(word).size || monthsIn(word).size || /^(?:and|to|on|this|next|every|till?|noon|midnight)$/.test(word))) && !EVENT.test(text)
const onlyPrice = (text) => /^\W*(?:free|gratis|[$€£]\s?\d[\d.,]*|\d[\d.,]*\s?[$€£])\W*$/iu.test(text)
/** The words of the event they ask it for: "Yard sale flyer", "poster for a chess night". null: they name none. */
export function eventOf(design) {
  const words = String(design.words ?? ''), lead = '^(?:(?:please|pls|can you|could you|i need|we need|need|make|create|design|draw|do|me|us|an?|the|my|our|insta|instagram|facebook)\\s+)*'
  const label = '(?:flyer|flier|poster|sign|banner|ticket|announcement|post|story|ad|program|leaflet|invitation|invite)'
  const phrase = '((?:[\\p{L}\\p{N}\'’&-]+\\s+){0,4}?[\\p{L}\'’-]+)'
  const before = new RegExp(`${lead}${phrase}\\s+${label}(?![\\p{L}-])`, 'iu').exec(words)?.[1]
  const after = new RegExp(`(?<![\\p{L}-])${label}(?:\\s+(?:for|about|to|announcing)\\s+|\\s*[:–—-]\\s*)(?:(?:an?|the|my|our|this)\\s+)?([^.,;:!?\\n]{3,60})`, 'iu').exec(words)?.[1]?.split(/\s(?:on|at|in|with|from|to|by|this|next|every|of the|of)\s/i)[0]
  for (const one of [before, after]) { const event = one && lastEvent(one); if (event) return event }
  return null
}
const lastEvent = (phrase) => { const all = [...String(phrase).matchAll(new RegExp(EVENT.source, 'giu'))]; return all.length ? { phrase: phrase.trim(), head: fold(all.at(-1)[0]).split(' ').at(-1) } : null }

// what has a title of its own is said by it: "Why bees matter"
const TITLED = new Set(['talk', 'lecture', 'reading', 'show', 'musical', 'screening', 'conference'])
const names = (text, { head }) => wordsIn(text).some((word) => word === head || word === `${head}s` || `${word}s` === head)
/** Whether a headline is a title or a name: typed with capitals, or written with them by the model. */
const titled = (text, design) => { const all = (text.match(WORD) ?? []).filter((word) => word.length > 3 || /^\p{Lu}/u.test(word)); return looksNamed(text, design) || (all.length > 1 && all.every((word) => /^[\p{Lu}\d]/u.test(word))) || (design.quoted ?? []).some((words) => flat(words).includes(flat(text)) || flat(text).includes(flat(words))) }
const isDetail = (head, event, design) => !TITLED.has(event.head) && !names(head, event) && !titled(head, design) && !OFFERS.test(head)

export function leading(words, design) {
  const event = eventOf(design), head = words.find(({ level }) => level === 'headline')
  // ("Winter coats 40% off" is the sale)
  if (!event || !head || head.by !== 'them' || names(head.text, event) || (event.head === 'sale' && /%|\bhalf\b|\boff\b/i.test(head.text))) return { words, moved: false }
  let out = words, moved = false
  const at = out.find((word) => word.by === 'them' && word !== head && word.group === undefined && names(word.text, event))
  if (!at) return { words, moved }
  // "Yard sale Saturday and Sunday Feb 6 and 7": what it is, and when, are two lines
  const when = /^(.{3,40}?)(?:\s*[,:–—-]\s*|\s+)((?:(?:on|this|next|every)\s+)?(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?s?\b.*|(?:(?:on|from)\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\p{L}*\.? \d.*)$/iu.exec(at.text)
  const what = when && names(when[1], event) && !/\d/.test(when[1]) ? when[1] : at.text
  const swap = (onlyWhen(head.text) || onlyPrice(head.text) || (PASSED.has(design.id) && isDetail(head.text, event, design))) && what.split(/\s+/).length <= 6 && !/\d/.test(what)
  if (swap) {
    // they change places, so what was laid out for a headline holds one
    const follows = ` ${flat(design.words)} `, told = out.find((word) => word !== head && word !== at && word.by === 'them' && word.group === undefined && /\p{L}/u.test(word.text) && follows.includes(` ${flat(head.text)} ${flat(word.text)} `) && !/\d/.test(word.text) && titled(word.text, design))
    const second = told && head.text.length + told.text.length < 72 ? `${head.text}, ${told.text}` : head.text
    out = out.flatMap((word) => (word === head ? [{ ...head, text: upper(what) }] : word === at ? [{ ...at, level: 'second', text: second }] : word === told && second !== head.text ? [] : [word]))
    const lead = out.find(({ n }) => n === head.n), then = out.find(({ n }) => n === at.n), day = what === at.text ? [] : [{ n: next(out), text: upper(when[2]), by: 'them', level: 'second' }]
    moved = day.length > 0
    out = [lead, then, ...day, ...out.filter((word) => word !== lead && word !== then)]
  } else if (at.level === 'small') {
    // what it is comes right after the name it has
    const raised = { ...at, level: 'second' }
    out = [head, raised, ...out.filter((word) => word !== head && word !== at)]
  }
  return { words: out, moved }
}
export const hasTitle = (event) => TITLED.has(event.head)
export function detailAlone(words, design) {
  const head = words.find(({ level }) => level === 'headline')
  if (!head || head.by !== 'them' || words.length < 2) return null
  const event = eventOf(design)
  if (onlyPrice(head.text) || (onlyWhen(head.text) && !/closed|open|back|hours/i.test(head.text)) || (event && PASSED.has(design.id) && isDetail(head.text, event, design))) return head.text
  return null
}

// ---- a greeting -----------------------------------------------------------------------------------------------------------

/** What a page of its kind says of itself (sayings.mjs), where neither they nor the model said it. */
export function greet(words, design, greeting) {
  if (!greeting?.must || greets(words.map(({ text }) => text), greeting)) return { words, moved: false }
  const all = words.some(({ level }) => level === 'headline') ? words : words.map((word, i) => (i ? word : { ...word, level: 'headline' }))
  const head = all.find(({ level }) => level === 'headline'), line = greeting.line, n = next(all)
  const beside = (text) => [...all.slice(0, all.indexOf(head) + 1), { n, text, by: 'them', level: 'second' }, ...all.slice(all.indexOf(head) + 1)]
  if (!head) return { words: [{ n, text: line, by: 'them', level: 'headline' }], moved: true }
  if (greeting.wed && /\p{L} (?:and|&|y|e|et|und|\+) \p{L}/iu.test(head.text)) return { words: beside(greeting.wed), moved: true }
  if (greeting.event || greeting.id === 'memorial') return { words: beside(line), moved: true }
  // "Birthday" and "Grandparents' 50th anniversary" name the day: "Happy 50th anniversary"
  const day = line.split(' ').at(-1).toLowerCase(), says = /^Happy /.test(line) && all.find(({ by, text }) => by === 'them' && dayAlone(text, day))
  const happy = says ? `Happy ${dayAlone(says.text, day)}` : line, [, who, age] = /^(\p{Lu}[^\d,!?]{0,28}?)(?:,?\s+(\d{1,3}))?[.!]?$/u.exec(head.text) ?? []
  if (says && says !== head && !(who && titled(who, design) && happy.length + who.length < 32)) return { words: [head, { ...says, text: happy, level: 'second' }, ...all.filter((word) => word !== head && word !== says)], moved: false }
  if (says && says === head) return { words: all.map((word) => (word === head ? { ...head, text: happy } : word)), moved: false }
  // ("For Mr. Abernathy" is greeted without its "for")
  if (who && who.split(/\s+/).length < 6 && titled(who, design)) {
    // (the line that named the day has done its work: its place holds the number, or goes)
    const greeted = all.flatMap((word) => (word === head ? [{ ...head, text: `${happy}, ${who.trim().replace(/^(?:for|to|dear|para|pour|für)\s+(?=\p{Lu})/iu, '')}` }] : word !== says ? [word] : age ? [{ ...says, text: age, level: 'second' }] : []))
    if (says) { const first = greeted.filter((word) => word.n === head.n || (age && word.n === says.n)).sort((a) => (a.n === head.n ? -1 : 1)); return { words: [...first, ...greeted.filter((word) => !first.includes(word))], moved: false } }
    return age ? { words: [...greeted.slice(0, greeted.findIndex(({ n: at }) => at === head.n) + 1), { n, text: age, by: 'them', level: 'second' }, ...greeted.slice(greeted.findIndex(({ n: at }) => at === head.n) + 1)], moved: true } : { words: greeted, moved: false }
  }
  return { words: beside(line), moved: true }
}
/** "Grandparents' 50th anniversary" → "50th anniversary"; null where there is more to it than the day. */
function dayAlone(text, day) {
  const match = new RegExp(`^(.*?)((?:\\d+(?:st|nd|rd|th)\\s+)?${day})[.!]*$`, 'iu').exec(text.trim())
  return match && wordsIn(match[1]).every((word) => isKin(word) || word === 'a' || word === 'my' || word === 'our') ? match[2][0].toLowerCase() + match[2].slice(1) : null
}

// ---- marks ------------------------------------------------------------------------------------------------------------------

const LINES_FOR = /\b(?:leave|add|with|put|include|have|need)\b[^.\n]{0,24}\b(?:lines?|blanks?|spaces?|room)\s+(?:for|to (?:write|fill in))\b([^.\n]*)/i
/** "leave lines for the name and the date": whether this word is one of those that are written in by hand. */
export function isBlank(text, design) {
  const asked = LINES_FOR.exec(design.words ?? '')?.[1].toLowerCase(), word = String(text).toLowerCase().replace(/[:_\s]+$/, '')
  return Boolean(asked) && word.length > 1 && word.length <= 16 && !/\d/.test(word) && asked.includes(word)
}
/** One mark where two were set, unless they typed it so. Three points and "!!" are theirs to use. */
export function plainMarks(text, design) {
  if (design.quoted?.some((words) => fold(text).includes(fold(words)))) return text
  const typed = design.words ?? ''
  // (the line to write on is drawn beside its word: "Name ______" would have two)
  if (/_\s*$/.test(text) && !typed.includes('__') && isBlank(text, design)) return String(text).replace(/[:_\s]+$/, '')
  return String(text)
    .replace(/(?<!\d)(['’‘`´])['’‘`´]+/gu, '$1')
    .replace(/,(?:\s*,)+/g, ',').replace(/\s+,(?=\s|$)/g, ',').replace(/([.!?])\s*,(?=\s)/g, '$1').replace(/(?<!\.)\.\.(?!\.)/g, (two) => (typed.includes(two) ? two : '.'))
}

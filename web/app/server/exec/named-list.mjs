// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A person's own list comes out whole. "Three cards in a kanban: buy paint, sand the door, call the electrician" names three things, so
// the drawing holds those three, each once, whatever the model wrote: one it left out is put with the others, one it wrote twice stands once.
//
//   namedLists(message)                       the plain lists in a request: [[{ text, key, sure }]], [] when none is surely one
//   listOperations(message, { before, nodes }) the operations that put the drawing right, or [] when it is, or when anything is in doubt
//
// Shy on purpose. A list is read by its commas, lines or bullets; an entry that may be an instruction ("all in the first lane") is never
// made a card; and nothing is added unless most of the list already stands on the slate word for word, which shows that the agent wrote
// their entries as entries. A drawing that words them anew, sums them up or picks among them stays as it is. Pure.
import { notePos } from 'slateboxjs/operations'
import { weekdaysIn } from '../design/given.mjs'

const MOST = 40
const WORD = /[\p{L}\p{N}]+/gu
const wordsIn = (text) => String(text ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(WORD) ?? []
const any = (words) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, 'iu')
// they change their mind, leave something out or want a choice made: then the list is not simply what goes on the slate
const NOT_ALL = any("no wait|wait|actually|scratch that|sorry|instead|except|without|skip|drop|remove|delete|but not|leave out|don'?t|do not|not|only|best|top|most|pick|choose|which|rank|merge|combine|group|shorten|summari[sz]e|translate|rename"
  + '|nicht|kein(?:e|en)?|ohne|außer|statt|nur|beste[nr]?|wähle?|welche[rs]?|übersetze|doch|sin|excepto|salvo|solo|sólo|mejor(?:es)?|elige|cuál(?:es)?|traduce|sauf|sans|pas|seulement|meilleure?s?|choisi[srt]?|quel(?:le)?s?|traduis|sem|exceto|menos|só|apenas|melhor(?:es)?|escolh[ae]|qua(?:l|is)|traduz[ai]?')
// words an instruction holds and the name of a card seldom does
const TELLS = any('all|each|every|please|with|in|into|as|use|using|make|put|keep|show|add|etc|lanes?|columns?|cards?|colou?rs?|notes?|boards?|kanban|and so on|bitte|alle|jede[rs]?|mit|als|spalten?|karten?|farben?|usw|por favor|todos?|todas?|cada|con|columnas?|tarjetas?|colores|etcétera|s\'il (?:vous|te) plaît|tous|toutes|chaque|avec|colonnes?|cartes?|couleurs?|com|colunas?|cart(?:ão|ões)|cores')
const BOARD = any('kanban|scrum|sprint|backlog|(?:task|project|to-?do) ?boards?|aufgabenboard|tablero|quadro')
const WITH = /^.*(?<![\p{L}])(?:with|mit|con|avec|com)\s+(\S.*)$/iu
const ARTICLE = /^(?:the|a|an|der|die|das|den|ein|eine|el|la|los|las|un|una|le|les|une|o|os|um|uma)$/
const AND = /^(.*\S)\s+(?:and|&|und|y|e|et)\s+(\S.*)$/iu
const NUMBERS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, deux: 2, trois: 3, quatre: 4, cinq: 5, huit: 8, neuf: 9, dix: 10 }

const keyOf = (text) => { const words = wordsIn(text); return (words.length > 1 && ARTICLE.test(words[0]) ? words.slice(1) : words).join(' ') }
const holds = (key, part) => ` ${key} `.includes(` ${part} `)
/** How often a text says these words; two in a row share no space. */
const times = (key, part) => ` ${key.replaceAll(' ', '  ')} `.split(` ${part.replaceAll(' ', '  ')} `).length - 1
// sure: it is surely an entry; loose: the sentence it stands in may still hang on it
const entry = (text, sure, loose = false) => ({ text: text.trim().replace(/[.,;:!?]+$/, '').trim(), key: keyOf(text), sure, loose })

/** What stands between the commas, those within brackets and numbers left alone. */
function parted(text, mark) {
  const out = ['']
  let deep = 0
  ;[...text].forEach((letter, i, all) => {
    if (letter === '(') deep += 1
    if (letter === ')') deep = Math.max(0, deep - 1)
    if (mark.includes(letter) && !deep && !(/\d/.test(all[i - 1] ?? '') && /\d/.test(all[i + 1] ?? ''))) out.push('')
    else out[out.length - 1] += letter
  })
  return out.map((part) => part.trim()).filter(Boolean)
}
function inline(text) {
  const parts = parted(text, text.includes(';') ? ';' : ',，、')
  if (parts.length < 2) return []
  const last = parts.pop().replace(/^(?:and|&|und|y|e|et)\s+/iu, (all) => (parts.length > 1 ? '' : all)), two = AND.exec(last)
  return [...parts, ...(two && !(parts.length > 1 && /,\s*(?:and|&|und|y|e|et)\s+[^,]*$/iu.test(text)) ? [two[1], two[2]] : [last])]
}
// (thirty entries of sixty letters and the words before them: a longer sentence is no list, and a file may hold one of any length)
const LONGEST = 2400
const short = (text) => text.length <= 60 && wordsIn(text).length > 0 && wordsIn(text).length <= 8
const plain = (text) => !TELLS.test(text) && wordsIn(text).length <= 5

export function namedLists(message) {
  const lines = String(message ?? '').replace(/\r/g, '').split('\n').map((line) => line.trim())
  if (NOT_ALL.test(message)) return []
  const lists = [], bullet = BULLET
  let below = '', seen = 0
  for (let i = 0; i < lines.length; i += 1) {
    for (; seen < i; seen += 1) below = lines[seen] || below
    // things on lines of their own: bulleted, or below a line that says what follows
    const marked = bullet.test(lines[i]), run = []
    if (marked || (lines[i] && below && (/[:：]$/.test(below) || i === 1))) for (let j = i; j < lines.length && lines[j] && bullet.test(lines[j]) === marked; j += 1) run.push(lines[j].replace(bullet, ''))
    if (run.length > 2 && run.every((line) => short(line) && !/[,;:：]/.test(line))) {
      lists.push(run.map((line) => entry(line, plain(line))))
      i += run.length - 1
      continue
    }
    if (run.length > 2) { i += run.length - 1; continue }
    for (const sentence of lines[i].split(/(?<=[.!?。])\s+/u)) {
      if (sentence.length > LONGEST) continue
      const [, lead, rest] = /^(.*?\p{L}[\p{L}\p{M})"”'’ ]*)[:：]\s*(\S.*)$/u.exec(sentence) ?? []
      if (rest && /[:：]\s/.test(rest)) continue
      const parts = inline((rest ?? sentence).replace(/[.!?。]+$/u, ''))
      if (parts.length < (rest ? 3 : 4) || !parts.slice(rest ? 0 : 1).every(short)) continue
      const said = rest && [...lead.toLowerCase().matchAll(/\d{1,2}|\p{L}+/gu)].map(([word]) => NUMBERS[word] ?? Number(word)).find((n) => n > 1)
      if (said && said !== parts.length) continue
      if (rest) { lists.push(parts.map((part) => entry(part, plain(part)))); continue }
      // without a colon the first entry still has the sentence before it ("a kanban with buy paint, …"): what follows its last "with"
      const first = WITH.exec(parts[0])?.[1], brief = (part) => plain(part) && wordsIn(part).length <= 4
      lists.push(parts.map((part, n) => (n ? entry(part, n === parts.length - 1 ? brief(part) : plain(part), n === parts.length - 1 && !brief(part)) : entry(first ?? part, Boolean(first), !first || !brief(first)))))
    }
  }
  // ("Acme renewal, 12,000 dollars, owner Lena" on line after line is a table)
  const rows = lists.filter((list) => list[0].loose).length > 1
  return lists.filter((list) => list.every(({ key }) => key) && new Set(list.map(({ key }) => key)).size === list.length && list.length <= 30 && !(rows && list[0].loose))
}

const BULLET = /^(?:[-*•–—·]|\d{1,2}[.)]|\[[ x]?\])\s+/i
/** The lines and the cells of what their files say (chat-files/prompt.mjs `own`). */
const linesOf = (files) => (files ? files.split('\n').flatMap((line) => [line, ...(line.length <= LONGEST ? line.split(/[\t|,;]/) : [])]).map((one) => one.trim().replace(BULLET, '')).filter(short).map(keyOf) : [])
/** What the person listed themselves in these texts, or has on a line or in a cell of a file they attached, as isListed(words) reads it. */
export function listedIn(texts, files = '') {
  const keys = new Set([...texts.flatMap((text) => namedLists(text).flat().map(({ key }) => key)), ...linesOf(files)])
  return (words) => keys.has(keyOf(words))
}

const boxOf = ({ options: o = {} }) => { const { x, y } = notePos(o), box = { x, y, width: Number(o.width), height: Number(o.height) }; return Object.values(box).every(Number.isFinite) ? box : null }
const near = (a, b, by = 12) => Math.abs(a - b) <= by
const over = (a, b) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1
const within = (a, b) => a.x >= b.x - 2 && a.y >= b.y - 2 && a.x + a.width <= b.x + b.width + 2 && a.y + a.height <= b.y + b.height + 2
/** Side by side: a row of a table, where a name may well stand twice below the other. */
const beside = (a, b) => a.height < b.height * 1.7 && Math.abs(a.y + a.height / 2 - b.y - b.height / 2) < Math.min(a.height, b.height) / 2 && (a.x >= b.x + b.width - 1 || b.x >= a.x + a.width - 1)
const middle = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)]
// a word of an entry somewhere else on the drawing: it may stand there in other words ("Electrician: phone her")
const alike = (key, one) => { const has = key.split(' '); return one.split(' ').some((word) => (word.length > 3 || /[^\p{Script=Latin}\p{N}]/u.test(word)) && has.some((other) => other === word || (word.length > 5 && other.slice(0, 5) === word.slice(0, 5)))) }

/** before: the notes on the slate; nodes: those there once the drawing is kept. */
export function listOperations(message, { before = [], nodes = [] } = {}) {
  const had = new Set(before.map(({ options }) => options?.id))
  const all = nodes.map((node) => ({ id: node.options?.id, text: String(node.options?.text ?? ''), key: keyOf(node.options?.text), box: boxOf(node), isNew: !had.has(node.options?.id), links: (node.relationships?.associations ?? []).map(({ childId }) => childId) }))
  const drawn = all.filter((note) => note.isNew && note.box)
  if (drawn.length < 2 || drawn.length > 200) return []
  const lined = new Set(all.flatMap(({ id, links }) => (links.length ? [id, ...links] : [])))
  const operations = [], said = keyOf(message), taken = new Set(all.map(({ id }) => id))
  const lists = namedLists(message), named = new Set(lists.flat().map(({ key }) => key))
  for (const list of lists) {
    const found = new Map(list.map((one) => [one, drawn.filter(({ text, key }) => key === one.key || keyOf(text.split('\n')[0]) === one.key)]))
    const stand = list.filter((one) => found.get(one).length), cards = stand.flatMap((one) => found.get(one))
    // most of the list has to be there word for word: then what is not is left out, and not said otherwise
    const lost = list.filter((one) => !one.loose && !found.get(one).length).length
    if (stand.length < 2 || lost > Math.max(1, Math.floor(list.length / 3))) continue
    const size = { width: middle(cards.map(({ box }) => box.width)), height: middle(cards.map(({ box }) => box.height)) }
    const like = ({ box }) => near(box.width, size.width, 4) && box.height > size.height - 2 && box.height < size.height * 1.7
    const top = Math.min(...cards.map(({ box }) => box.y))
    const others = drawn.filter((note) => note.key && !cards.includes(note))
    const heads = others.filter((note) => note.box.y + note.box.height <= top + 2 && others.some((other) => other !== note && near(other.box.y, note.box.y)))
    // a card like theirs that is no entry may be one in other words (a title is lower; a card grows with its words);
    // above all of theirs it can only be the first of them
    const reworded = others.filter((note) => like(note) && !heads.includes(note) && !named.has(note.key) && (note.box.y >= top || !found.get(list[0]).length))
    const missing = reworded.length ? [] : list.filter((one, n) => !one.loose && !found.get(one).length
      // (instructions come at the end: what stands before an entry that is on the slate is one too)
      && (one.sure || list.slice(n + 1).some((later) => found.get(later).length))
      // (they say more of it elsewhere, "Tom left last week": it may be left out for that)
      && times(said, one.key) < 2
      && !all.some(({ key }) => holds(key, one.key)) && !others.some((note) => alike(note.key, one.key)))

    // the same card twice: never right in one column, nor on a board, where a card stands in one lane, nor among notes with nothing
    // over them. A week may well hold it three times
    const days = others.some(({ text }) => weekdaysIn(text).size), titled = heads.length || others.some((note) => cards.some(({ box }) => within(box, note.box)))
    const board = !days && (BOARD.test(message) || !titled)
    const once = list.filter((one) => found.get(one).length < 2).length * 2 >= list.length
    const extra = []
    for (const one of stand) {
      const same = drawn.filter(({ key }) => key === one.key).sort((a, b) => (near(a.box.x, b.box.x) ? a.box.y - b.box.y : a.box.x - b.box.x))
      if (same.length < 2 || !once || said.split(one.key).length > 2 || /\(/.test(one.text) || same.some(({ id, box }) => lined.has(id) || others.some((note) => beside(note.box, box) || within(note.box, box)))) continue
      if (same.some(({ box }) => !near(box.width, same[0].box.width, 4))) continue
      same.slice(1).forEach((note, i) => { if (board || same.slice(0, i + 1).some(({ box }) => near(box.x, note.box.x))) extra.push(note) })
    }
    if (!missing.length && !extra.length) continue

    const kept = cards.filter((note) => !extra.includes(note)), left = Math.min(...kept.map(({ box }) => box.x))
    const holders = drawn.filter((note) => !cards.includes(note) && cards.some(({ box }) => within(box, note.box) && note.box.height > box.height))
    const row = kept.length > 1 && !heads.length && !holders.length && kept.every(({ box }) => near(box.y, kept[0].box.y))
    const spare = [...extra], moved = new Map(), fresh = []
    const make = (one) => { const old = spare.shift(); const note = { id: old?.id ?? null, one, box: { ...size } }; fresh.push(note); return note }
    const gone = () => spare.map(({ id }) => id)
    const solid = drawn.concat(all.filter(({ isNew, box }) => !isNew && box)).filter((note) => !extra.includes(note) && !holders.includes(note))
    const free = (box, but) => !solid.some((note) => !but.includes(note) && over(note.box, box))

    // the card was drawn and only its words are missing: they are written into it
    const blank = drawn.filter((note) => !note.key && !holders.includes(note) && like(note) && near(note.box.x, left) && !lined.has(note.id)).sort((a, b) => a.box.y - b.box.y)
    if (missing.length && !extra.length && blank.length === missing.length) {
      missing.forEach((one, i) => fresh.push({ id: blank[i].id, one, box: blank[i].box }))
    } else if (row) {
      const line = [...kept].sort((a, b) => a.box.x - b.box.x), gap = Math.max(12, line[1].box.x - line[0].box.x - line[0].box.width)
      let x = line.at(-1).box.x + line.at(-1).box.width + gap
      for (const one of missing) {
        const note = make(one)
        note.box = { ...size, x, y: line[0].box.y }
        for (let i = 0; i < 60 && !free(note.box, []); i += 1) note.box.x += size.width + gap
        x = note.box.x + size.width + gap
      }
    } else {
      // each column with a card too many closes up; the first one takes what was left out, in the order they gave
      const columns = [...new Set([left, ...extra.map(({ box }) => box.x)].map((x) => kept.concat(extra).filter(({ box }) => near(box.x, x))))]
      const seen = new Set()
      for (const column of columns) {
        const first = column.some(({ box }) => near(box.x, left))
        if (!column.length || seen.has(column[0].id)) continue
        for (const { id } of column) seen.add(id)
        const sorted = [...column].sort((a, b) => a.box.y - b.box.y), stay = sorted.filter((note) => !extra.includes(note))
        const gaps = sorted.slice(1).map(({ box }, i) => box.y - sorted[i].box.y - sorted[i].box.height).filter((gap) => gap >= 0 && gap < size.height * 2)
        const gap = gaps.length ? middle(gaps) : 12, from = sorted[0].box, end = sorted.at(-1).box
        const between = { x: from.x, y: from.y, width: from.width, height: end.y + end.height - from.y }
        const own = stay.map((note) => list.findIndex((one) => found.get(one).includes(note)))
        const inOrder = own.every((n, i) => n >= 0 && (!i || n > own[i - 1]))
        const tidy = inOrder && free(between, stay) && !stay.some(({ id }) => lined.has(id))
        const came = first ? missing.map((one) => ({ n: list.indexOf(one), one })) : []
        if (tidy) {
          const line = [...stay.map((note, i) => ({ n: own[i], note })), ...came].sort((a, b) => a.n - b.n)
          let y = from.y
          for (const { note, one } of line) {
            const box = { ...(note?.box ?? size), x: from.x, y }
            if (note && !near(note.box.y, y, 1)) moved.set(note.id, box)
            if (one) make(one).box = box
            y += box.height + gap
          }
        } else {
          let y = Math.max(...stay.map(({ box }) => box.y + box.height)) + gap
          for (const { one } of came) {
            const note = make(one)
            note.box = { ...size, x: from.x, y }
            for (let i = 0; i < 60 && !free(note.box, []); i += 1) note.box.y += size.height + gap
            y = note.box.y + size.height + gap
          }
        }
      }
      // (a column that grew past what was below it: the added ones go below everything)
      const still = solid.filter((note) => !cards.includes(note))
      if ([...moved.values(), ...fresh.map(({ box }) => box)].some((box) => still.some((note) => over(note.box, box)))) {
        moved.clear()
        let y = Math.max(...solid.map(({ box }) => box.y + box.height)) + 24
        for (const note of fresh) { note.box = { ...size, x: left, y }; y += size.height + 12 }
      }
    }

    // the lanes grow with their cards, all of them alike
    const bottom = Math.max(0, ...[...moved.values(), ...fresh.map(({ box }) => box)].map((box) => box.y + box.height)), lane = holders.find(({ box }) => fresh.some((note) => note.box.x >= box.x && note.box.x < box.x + box.width))
    const grow = lane ? bottom + 10 - lane.box.y - lane.box.height : 0
    const grown = grow > 0 ? drawn.filter(({ box }) => near(box.y, lane.box.y, 4) && near(box.height, lane.box.height, 4)) : []
    const at = ({ x, y }) => ({ x: Math.round(x), y: Math.round(y) })
    for (const note of fresh) {
      if (!note.id) {
        let n = 1
        while (taken.has(`listed-${n}`)) n += 1
        note.id = `listed-${n}`
        taken.add(note.id)
        const model = kept.filter((card) => !card.text.includes('\n') && like(card))[0] ?? kept[0]
        operations.push({ kind: 'duplicate_nodes', target: { ids: [model.id] }, ids: [note.id] })
      }
      const capital = kept.every(({ text }) => !/^\p{Ll}/u.test(text))
      operations.push({ kind: 'update_nodes', target: { ids: [note.id] }, changes: { text: capital ? note.one.text.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()) : note.one.text, ...at(note.box) } })
    }
    for (const [id, box] of moved) operations.push({ kind: 'update_nodes', target: { ids: [id] }, changes: at(box) })
    if (grown.length) operations.push({ kind: 'update_nodes', target: { ids: grown.map(({ id }) => id) }, changes: { height: Math.round(lane.box.height + grow) } })
    if (gone().length) operations.push({ kind: 'delete_nodes', target: { ids: gone() } })
  }
  return operations.length > MOST ? [] : operations
}

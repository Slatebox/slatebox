// The credit a found picture keeps on its note (pure): who made it, whose collection it is from, its license and the page
// it came from. It is two facts of the note's `cite` (the engine's key for what a note shows and where it is from), so it
// is saved, copied, undone and exported with the note like every fact: the credit, and the stored picture it is for, by
// its address. A note that shows another picture later no longer has this credit (pictureCreditOf answers null for it).
// The address is kept whole because whatever stores the picture under a new name (a library package, a team's move to
// another server) rewrites every address of it, this one too, and the credit goes along.
// These facts are about the picture, not about what the slate says: nothing that reads a slate's facts counts them.
const CREDIT = 'slatebox-picture'
const FILE = 'slatebox-picture-file'
const MAX_FACTS = 12

// The stored file's own name, whichever address it is read at ('/files/…' or the full address).
const fileName = (url) => String(url ?? '').split(/[?#]/)[0].split('/').pop()

export const isPictureFact = (fact) => fact?.id === CREDIT || fact?.id === FILE

const cut = (value, max) => { const text = String(value ?? '').replace(/\s+/g, ' ').trim(); return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text }

// A license that asks for the maker's name (CC BY) also asks for its own address, and to say that the picture was changed: it is
// stored smaller than it was given.
export const asksForName = (license) => /^CC BY \d/.test(String(license ?? ''))
const licenseWords = (credit) => (asksForName(credit.license) && credit.licenseUrl ? `${cut(credit.license, 40)} (${cut(credit.licenseUrl, 80)}), resized` : cut(credit.license, 40))

/** "The Lighthouse at Two Lights, Edward Hopper, 1929. The Metropolitan Museum of Art. CC0 1.0." */
export function creditLine(credit) {
  const part = (text, most = 90) => cut(text, most).replace(/ · /g, ', ')
  // the collection and the license are never cut away by a long title
  const from = `${cut(credit.source, 60)}. ${licenseWords(credit)}.`
  // nor is who made it, where the license asks for the name
  if (asksForName(credit.license)) {
    const by = part(credit.by, 120)
    return `${cut(part(credit.title), 296 - from.length - by.length)}, ${by}. ${from}`
  }
  const work = [part(credit.title), part(credit.by, 120), part(credit.date)].filter(Boolean).join(', ')
  return `${cut(work, 298 - from.length)}. ${from}`
}

// A credit line taken apart: what it is, whose collection it is from, its license.
const LINE = /^(\S.*)\. ([^·]*?)\. ((?:CC0 1\.0|Public domain|CC BY \d\.\d(?: [A-Z]{2})?)(?: \(https:\/\/creativecommons\.org\/[^\s)]+\), resized)?)\.$/
const SHORTEST = 16
/**
 * The credits of several pictures shown at once, as one text (names: creditLine's lines): a collection and a license they share are said
 * once. Longer than `most` letters, the titles are shortened, the longest first, and nothing else ever is: who made it, the collection and
 * the license stay whole, however long that is. Only the words up to a line's first comma are surely its title (a maker follows a comma), so
 * only those are cut. A credit that is no such line (a web picture's) stands as it is.
 */
export function sharedCredits(names, { most = 260 } = {}) {
  const read = names.map((name) => LINE.exec(name))
  const works = read.filter(Boolean).map(([, work, source, license]) => { const at = work.indexOf(', '); return { title: at < 0 ? work : work.slice(0, at), rest: at < 0 ? '' : work.slice(at), source, license } })
  const other = names.filter((name, at) => !read[at])
  const oneLicense = new Set(works.map((work) => work.license)).size === 1
  const say = (longest) => {
    const from = new Map()
    for (const { title, rest, source, license } of works) {
      const key = oneLicense ? source : `${source}. ${license}`
      from.set(key, [...(from.get(key) ?? []), `${cut(title, longest)}${rest}`])
    }
    const said = [...from].map(([key, list]) => `${list.join('; ')}. ${key}.`)
    if (oneLicense) said.push(`${from.size > 1 ? 'All ' : ''}${works[0].license}.`)
    return [...said, ...other].join(' ')
  }
  let longest = Math.max(SHORTEST, ...works.map(({ title }) => title.length))
  while (longest > SHORTEST && say(longest).length > most) longest -= 1
  return say(longest)
}

/** What a presentation says of the pictures on one step, on the screen and in every file of it: "Pictures: …", or '' for none. */
export const stepCredit = (names) => (names?.length ? `Pictures: ${names.length > 1 ? sharedCredits(names) : names[0]}` : '')

/** The words in rows no wider than `width`. measure(text) → its width. A word that is too long alone (an address) goes on in the next row. */
export function creditRows(text, width, measure) {
  const rows = []
  let row = ''
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    if (row && measure(`${row} ${word}`) <= width) { row = `${row} ${word}`; continue }
    if (!row && measure(word) <= width) { row = word; continue }
    if (row) rows.push(row)
    row = ''
    for (const letter of word) {
      if (row && measure(row + letter) > width) { rows.push(row); row = '' }
      row += letter
    }
  }
  if (row) rows.push(row)
  return rows
}

/** The same as a presentation keeps it, one line of text with the page it came from: "<creditLine> · https://…". */
export const creditText = (credit) => `${creditLine(credit)} · ${credit.page}`

/** The one note that names who made a slate's pictures (picture-credit-note.mjs). It is a label, not one of the slate's notes: no stop of a
 *  presentation, nothing an agent reads as content, no answer on a board. It is drawn and exported with the slate. */
export const PICTURE_CREDITS_ID = 'picture-credits'
export const isPictureCredits = (id) => id === PICTURE_CREDITS_ID
/** A stored slate without it: what an agent is given to read. The slate itself where it has none. */
export const withoutPictureCredits = (slate) => (Array.isArray(slate?.nodes) && slate.nodes.some((node) => isPictureCredits(node?.options?.id))
  ? { ...slate, nodes: slate.nodes.filter((node) => !isPictureCredits(node?.options?.id)) } : slate)

const factsOf = (cite) => (Array.isArray(cite?.facts) ? cite.facts : [])

/**
 * A note's cite with the credit for the picture stored at `url` (any earlier picture's credit goes), or without one when
 * there is no credit. null: nothing left to cite. Its own facts are always kept, every one: a note that has no two places left
 * for the credit (roomForCredit) goes without it, and the credit is then in the picture's file alone.
 */
export function citeWithPicture(cite, url, credit) {
  const others = factsOf(cite).filter((fact) => !isPictureFact(fact))
  if (!credit) return others.length ? { facts: others } : null
  if (others.length > MAX_FACTS - 2) return { facts: others }
  return { facts: [...others, ...factsFor(url, { line: creditLine(credit), page: credit.page, source: credit.source, license: credit.license })] }
}

/** Whether a note with this cite has the two places a picture's credit takes. */
export const roomForCredit = (cite) => factsOf(cite).filter((fact) => !isPictureFact(fact)).length <= MAX_FACTS - 2

const factsFor = (url, { line, page, source, license }) => [
  { id: CREDIT, display: cut(license, 80), status: 'sourced', text: line, source: { kind: 'url', ref: page, title: cut(source, 200) } },
  { id: FILE, display: 'Picture', status: 'sourced', source: { kind: 'doc', ref: String(url).slice(0, 2000) } },
]

/** The cite of a picture whose credit a presentation kept as text (creditText), or null for any other text. */
export function citeFromText(url, text) {
  const [, line, source, license, page] = /^(.*\S\. ([^·]*?)\. (CC0 1\.0|Public domain|CC BY \d\.\d(?: [A-Z]{2})?)(?: \(https:\/\/creativecommons\.org\/[^\s)]+\), resized)?\.) · (https:\/\/\S+)$/.exec(String(text ?? '')) ?? []
  return line && url ? { facts: factsFor(url, { line, page, source, license }) } : null
}

/** Whether a note's options carry a picture credit, of this picture or an earlier one. */
export const hasPictureCredit = (options) => factsOf(options?.cite).some(isPictureFact)

/** The credit of the picture a note shows now: { line, page, source, license }, or null. */
export function pictureCreditOf(options) {
  if (typeof options?.image !== 'string' || !options.image) return null
  const fact = factsOf(options.cite).find((f) => f?.id === CREDIT)
  const file = factsOf(options.cite).find((f) => f?.id === FILE)
  if (!fact || !file || fileName(file.source?.ref) !== fileName(options.image) || !/^https:\/\//.test(fact.source?.ref ?? '')) return null
  return { line: String(fact.text ?? ''), page: fact.source.ref, source: String(fact.source.title ?? ''), license: String(fact.display ?? '') }
}

/** Said when a picture's credit finds no room among a note's own facts. */
export const CREDIT_IN_FILE_LINE = 'This note\'s own facts fill its list, so the picture\'s credit is kept inside the picture file only.'

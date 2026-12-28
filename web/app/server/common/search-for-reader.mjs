// The Slates page's search over the notes' words, for somebody who may look at a slate but not edit it. MongoDB's text
// search reads a slate's search fields (slate-search-fields.mjs), which hold every note, also one a board still keeps back
// (imports/api/common/waiting-notes.mjs). A slate that is found, or missing under "-word", would tell what such a note says:
// those slates are judged here instead, by the words this person may see.
import { waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { rowForCard } from './slate-for-reader.mjs'
import { searchFieldsOf } from '../slate-search-fields.mjs'
import { searchFold } from '../../imports/api/common/search-fold.mjs'

const plain = (text) => searchFold(text).normalize('NFD').replace(/\p{M}/gu, '')
const wordsIn = (text) => plain(text).match(/[\p{L}\p{N}_]+/gu) ?? []
// words a text search leaves out of what is asked (the common ones of MongoDB's list)
const SMALL = new Set('a an and are as at be but by for from has have he her his i if in into is it its me my no not of on or our she so than that the their them then there these they this to was we were what when where which who will with you your'.split(' '))
const forms = (word) => [word, ...['s', 'es', 'ed', 'ing'].filter((end) => word.endsWith(end) && word.length - end.length >= 3).map((end) => word.slice(0, -end.length))]

/** Whether a text search for `asked` finds a row by its name, its description and the text of its notes: any of the words, every "phrase", none of the -words. */
export function findsIn(row, asked) {
  const said = plain(Object.values(searchFieldsOf(row)).join(' ')), has = new Set(wordsIn(said))
  const phrases = [], without = []
  const rest = String(asked).replace(/(^|\s)(-?)"([^"]*)"/g, (_all, _gap, minus, phrase) => { if (phrase.trim()) (minus ? without : phrases).push(plain(phrase).trim()); return ' ' })
  const words = []
  for (const part of rest.split(/\s+/)) {
    const inside = wordsIn(part)
    if (/^-/.test(part)) without.push(...inside)
    else words.push(...inside.filter((word) => !SMALL.has(word)))
  }
  if (without.some((one) => (one.includes(' ') ? said.includes(one) : has.has(one)))) return false
  if (phrases.length) return phrases.every((phrase) => said.includes(phrase))
  return words.some((word) => forms(word).some((form) => has.has(form)))
}

/**
 * query: the parts of a list's query (slateFilter), one of them { $text }. find(parts, projection) → rows; mayEdit(row) of
 * the person who searches; start(row): the slate as whoever only reads it gets it (learn/check-copy.mjs). → the parts to ask instead; the same ones when no such slate is among those listed.
 */
export async function searchForReader({ query, asked, userId, find, mayEdit, start = (row) => row }) {
  const listed = query.filter((part) => !part.$text)
  if (!asked || listed.length === query.length) return query
  const boards = await find([...listed, { userId: { $ne: userId } }, { $or: [{ 'creative.model.workshop.behaviour.rules.kind': 'reveal' }, { boards: { $exists: true } }] }],
    { 'options.styleOriginal': 0, 'options.searchText': 0 })
  const judged = []
  for (const stored of boards) {
    const row = await start(stored) // eslint-disable-line no-await-in-loop
    if (waitingNotes(row).size && !await mayEdit(stored)) judged.push(row) // eslint-disable-line no-await-in-loop
  }
  if (!judged.length) return query
  const others = [...query, { _id: { $nin: judged.map((row) => row._id) } }]
  const found = judged.filter((row) => findsIn(rowForCard(row), asked)).map((row) => row._id)
  if (!found.length) return others
  return [...listed, { _id: { $in: [...(await find(others, { _id: 1 })).map((row) => row._id), ...found] } }]
}

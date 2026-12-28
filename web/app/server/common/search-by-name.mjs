// The Slates page's search reads the search fields a slate got at its last save (slate-search-fields.mjs). A slate saved before those
// held a name in plain letters too (CO₂ as CO2) is found by its name all the same: the names are compared directly, beside the search.
import { namePattern } from '../../imports/api/common/search-fold.mjs'

/** query: the parts of a list's query, a search among them; searched: the parts to ask for what it finds (searchForReader). → the parts that find the names too. */
export async function alsoByName({ query, searched = query, asked, find }) {
  const listed = query.filter((part) => !part.$text)
  const name = listed.length < query.length ? namePattern(asked) : null
  if (!name) return searched
  const ids = (await find([...listed, { 'options.name': name }], { _id: 1 })).map((row) => row._id)
  if (!ids.length) return searched
  const rest = searched.filter((part) => !listed.includes(part))
  return [...listed, { $or: [{ _id: { $in: ids } }, rest.length === 1 ? rest[0] : { $and: rest }] }]
}

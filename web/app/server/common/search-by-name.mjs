// The Slates page's search reads the search fields a slate got at its last save (slate-search-fields.mjs). A slate saved before those
// held a name in plain letters too (CO₂ as CO2) is found by its name all the same: the names are compared directly, beside the search.
import { namePattern } from '../../imports/api/common/search-fold.mjs'

/** query: the parts of a list's query, a search among them; searched: the parts to ask for what it finds (searchForReader). → the parts that find the names too. */
export async function alsoByName({ query, searched = query, asked, find }) {
  const listed = query.filter((part) => !part.$text)
  // (without a list of its own to keep to, a name would be looked for in every slate there is)
  const name = listed.length && listed.length < query.length ? namePattern(asked) : null
  if (!name) return searched
  const idsOf = async (parts) => (await find(parts, { _id: 1 })).map((row) => row._id)
  const named = await idsOf([...listed, { 'options.name': name }])
  if (!named.length) return searched
  // by their ids: MongoDB takes no $text inside $or beside a sort by name (its collation has no index)
  return [...listed, { _id: { $in: [...new Set([...named, ...await idsOf(searched)])] } }]
}

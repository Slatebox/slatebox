// sort: a field (newest first, as it always was) or a whole sort ({ 'options.name': 1, lastSaved: -1 });
// collation: names compared as people read them (a project page sorted by name).
async function rawMongoSearch(collection, query, op, sort, skip, limit, { collation = null } = {}) {
  if (op === 'count') {
    const res = await collection.rawCollection().count(query)
    return res
  }
  const cursor = collection
    .rawCollection()
    .find(query, collation ? { collation } : undefined)
  return cursor
    .sort(typeof sort === 'string' ? { [sort]: -1 } : sort)
    .skip(skip || 0)
    .limit(limit || Number.MAX_SAFE_INTEGER)
    .toArray()
}

export default rawMongoSearch

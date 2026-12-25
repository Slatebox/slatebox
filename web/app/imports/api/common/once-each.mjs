/**
 * An observer's added that acts on each row once, however often the row comes: rows the server took back and gave again
 * (web/app/server/publications.js, aiContent) are not new ones.
 */
export function onceEach(added) {
  const given = new Set()
  return (doc) => {
    if (given.has(doc._id)) return undefined
    given.add(doc._id)
    return added(doc)
  }
}

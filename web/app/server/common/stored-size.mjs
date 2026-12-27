// How large a document is as MongoDB stores it (BSON; 16 MB is the most one may be), so a save can be made smaller before it
// is refused. Never too small: a whole number counts as the 8 bytes a fraction takes (MongoDB may store it in 4), and a
// value of a kind not named here as its text. Pure (scripts/undo-size.test.mjs holds it against a real MongoDB).
function valueSize(value) {
  if (value === null || value === undefined) return 0
  if (typeof value === 'string') return 5 + Buffer.byteLength(value)
  if (typeof value === 'number' || typeof value === 'bigint') return 8
  if (typeof value === 'boolean') return 1
  if (value instanceof Date) return 8
  if (ArrayBuffer.isView(value)) return 5 + value.byteLength
  if (typeof value === 'object') return storedSize(value)
  return 5 + Buffer.byteLength(String(value))
}

/** The bytes of a document or a list, each value with its kind and its key. */
export function storedSize(document) {
  let size = 5
  for (const key of Object.keys(document)) size += 2 + Buffer.byteLength(key) + valueSize(document[key])
  return size
}

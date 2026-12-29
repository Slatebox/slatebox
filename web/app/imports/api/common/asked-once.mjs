// What this browser has asked its person already, so a reload, a second tab or a second kept copy does not ask again
// (localStorage: numbers made of what was asked, never the words).
const KEY = 'slatebox:asked'
const MOST = 200
const storage = () => { try { return globalThis.window?.localStorage ?? null } catch { return null } }
const inPage = new Set()

const numberOf = (text) => {
  let [a, b] = [0xdeadbeef, 0x41c6ce57]
  for (let i = 0; i < text.length; i += 1) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761)
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677)
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`
}

/** These may be asked about again: what was asked is no longer so. */
export function forgetAsked(names) {
  const gone = new Set(names.map(numberOf))
  gone.forEach((one) => inPage.delete(one))
  try {
    const [was, left] = [JSON.parse(storage()?.getItem(KEY) ?? '[]'), []]
    was.forEach((one) => { if (!gone.has(one)) left.push(one) })
    if (left.length < was.length) storage()?.setItem(KEY, JSON.stringify(left))
  } catch { /* it is not asked again after a reload */ }
}

/** Those of `all` this browser has not asked about yet, by `name(one)`. They count as asked from now on. */
export function notAskedYet(all, name) {
  let before = []
  try { before = JSON.parse(storage()?.getItem(KEY) ?? '[]') } catch { /* it asks as if for the first time */ }
  const asked = new Set([...(Array.isArray(before) ? before : []), ...inPage])
  const fresh = all.filter((one) => { const is = numberOf(name(one)); return !asked.has(is) && Boolean(asked.add(is)) && Boolean(inPage.add(is)) })
  if (fresh.length) try { storage()?.setItem(KEY, JSON.stringify([...asked].slice(-MOST))) } catch { /* this page remembers it */ }
  return fresh
}

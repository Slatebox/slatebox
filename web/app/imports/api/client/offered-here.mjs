// Words a notice offers that are held nowhere else (offlineCanvas.js replacedNotice): this tab keeps them until they are answered, so
// they are offered again after a reload. sessionStorage, and gone at a sign-out (common/clear-browser-storage.mjs).
export const OFFERED_KEY = 'slatebox:offered'
const store = () => { try { return globalThis.window?.sessionStorage ?? null } catch { return null } }
const read = () => { try { const all = JSON.parse(store()?.getItem(OFFERED_KEY) ?? '[]'); return Array.isArray(all) ? all : [] } catch { return [] } }
const write = (all) => { try { if (all.length) store()?.setItem(OFFERED_KEY, JSON.stringify(all)); else store()?.removeItem(OFFERED_KEY) } catch { /* no room: the browser still asks before it closes the page */ } }
const others = (key, about) => read().filter((one) => one?.key !== key || one.about !== about)

/** one: { key: the slate, of: whose words these are (null: a guest's), about: the question, notes, mine } */
export const holdHere = (one) => write([...others(one.key, one.about), one])
export function letGoHere(key, about) { const all = others(key, about); if (all.length < read().length) write(all) }
/** What waits here for an answer on this slate, whoever's it is (`of`). */
export const heldHere = (key) => read().filter((one) => one?.key === key && Array.isArray(one.notes))

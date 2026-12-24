// What a person made last, so those choices stand first next time: { id, at } newest first (list.mjs madeNext), kept on the
// account (profile.made) and, with no account yet, in this browser beside the start page's own record. Never their words.
import { STORAGE_KEY } from '../first-slate-stored.mjs'
import { madeNext, makeOf } from './list.mjs'

export const readMade = (stored) => (Array.isArray(stored) ? stored : []).filter((one) => makeOf(one?.id)).slice(0, 8)
const record = (storage) => { try { return JSON.parse(storage?.getItem(STORAGE_KEY) || '{}') || {} } catch { return {} } }
export const madeHere = (storage) => readMade(record(storage).made)
/** Kept here only beside an answer the start page already keeps: on its own it would end the first run (hasStarted). */
export function keepMade(storage, id, now) {
  const made = madeNext(madeHere(storage), id, now)
  try { storage.setItem(STORAGE_KEY, JSON.stringify({ ...record(storage), made })) } catch { /* private browsing */ }
  return made
}

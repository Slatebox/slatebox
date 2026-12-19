// The names of a person's recently opened slates, kept where a page can read them before the app has loaded
// (private board first page, 2026-12-19). The server never names a private slate in a page: it cannot know who is asking
// (the session is in localStorage, sent once the app runs). The slates themselves are already kept on this device
// (offline-slates.mjs), in IndexedDB, which answers too late for the first paint. This keeps the name, and who may see the
// slate (the header's line), of those same slates in localStorage; server/first-load/own-name-shell.mjs reads it.
//
// One record, for one person: { userId, slates: [{ key, name, visibility, at }] }, the newest first.
//   - only for a slate just kept in IndexedDB, never for a guest, never where offline copies are off;
//   - written only while that same person is signed in here (the login token and id this browser holds);
//   - at most NAME_LIMIT slates, for NAME_DAYS days since each was last opened;
//   - gone with the session: sign-out.mjs clearSession removes it with the login token, offlineDevice.js clears it with
//     the kept slates, signOut.js on any logout and when someone else signs in;
//   - one slate's goes when the server refuses the slate or it is deleted (forgetOwnName).
// A record that cannot be read, or cannot be written, is removed: no name is better than an old one.
//
// MIT, no Meteor, no React (scripts/own-name.test.mjs).
import { RECENT_LIMIT } from './offline-slates.mjs'

export const OWN_NAMES_KEY = 'slatebox:own-names'
export const NAME_LIMIT = RECENT_LIMIT
export const NAME_DAYS = 30
export const NAME_CHARS = 120
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_AGE_MS = NAME_DAYS * DAY_MS
// Kept while this device's clock was ahead: past a day it counts as too old, or a name could stay for years.
export const NAME_AHEAD_MS = DAY_MS
const fresh = (age) => age < MAX_AGE_MS && age > -NAME_AHEAD_MS
const KEY = /^[A-Za-z0-9_-]{1,80}$/

/** The session this browser holds, as Meteor stores it: the id of who is signed in, or null without a login token. */
export function storedAccount(storage) {
  try { return storage?.getItem('Meteor.loginToken') ? storage.getItem('Meteor.userId') || null : null } catch { return null }
}

const plainName = (name) => (typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, NAME_CHARS) : '')
const visibilityOf = (options) => (options?.isPrivate ? 'private' : options?.isUnlisted ? 'unlisted' : options?.isPublic ? 'public' : '')

/**
 * @param {{ storage: () => Storage | null, enabled?: () => boolean, now?: () => number }} options
 *   enabled: whether this server keeps slates on the device at all (settings.public.offline), and the browser can
 */
export function ownSlateNames({ storage, enabled = () => true, now = () => Date.now() }) {
  const store = () => { try { return storage() } catch { return null } }
  const clear = () => { try { store()?.removeItem(OWN_NAMES_KEY) } catch { /* Storage is blocked: nothing was kept. */ } }

  // The record of who is signed in here, without what is too old; null when they have none.
  function read(userId) {
    try {
      const record = JSON.parse(store()?.getItem(OWN_NAMES_KEY) || 'null')
      if (!record || record.userId !== userId || !Array.isArray(record.slates)) return null
      return record.slates.filter((entry) => entry && KEY.test(entry.key) && typeof entry.name === 'string' && fresh(now() - entry.at))
    } catch { return null }
  }
  function write(userId, slates) {
    if (!slates.length) { clear(); return false }
    try {
      store().setItem(OWN_NAMES_KEY, JSON.stringify({ userId, slates: slates.slice(0, NAME_LIMIT) }))
      return true
    } catch {
      clear()
      return false
    }
  }
  const mayKeep = (userId) => Boolean(userId && enabled() && storedAccount(store()) === userId)

  return {
    /** A slate this person just opened, and that was just kept on this device: its name comes first. */
    put({ key, userId, options }) {
      if (!mayKeep(userId) || !KEY.test(key ?? '')) return false
      const others = (read(userId) ?? []).filter((entry) => entry.key !== key)
      const name = plainName(options?.name)
      return write(userId, name ? [{ key, name, visibility: visibilityOf(options), at: now() }, ...others] : others)
    },
    /** A save of a slate whose name is kept: the name as it was saved. One whose name was forgotten stays forgotten. */
    update({ key, userId, options }) {
      if (!mayKeep(userId)) return false
      const slates = read(userId)
      const entry = slates?.find((one) => one.key === key)
      if (!entry) return false
      const next = { ...entry, name: plainName(options?.name) || entry.name, visibility: visibilityOf(options) }
      if (next.name === entry.name && next.visibility === entry.visibility) return true
      return write(userId, slates.map((one) => (one === entry ? next : one)))
    },
    /** The server refused this slate, it was deleted, or its copy is no longer kept. */
    drop(key) {
      const userId = storedAccount(store())
      const slates = userId && read(userId)
      if (!slates) { clear(); return }
      const left = slates.filter((entry) => entry.key !== key)
      if (left.length !== slates.length) write(userId, left)
    },
    /** Who signed in: another person's names go. */
    keepOnlyFor(userId) {
      if (!userId || !enabled() || !read(userId)) clear()
    },
    clear,
  }
}

// ---------- The name painted from here, in the page ----------

const SHELL_ID = 'sb-canvas'
/** The page's own-name shell (own-name-shell.mjs marks it data-own), or null. Never the server's own shell. */
const painted = (doc) => {
  const shell = doc?.getElementById?.(SHELL_ID)
  return shell?.hasAttribute?.('data-own') ? shell : null
}

/** Takes the painted name away at once; the boot splash under it shows again while the app has drawn nothing. */
export function dropPaintedName(doc = globalThis.document) {
  const shell = painted(doc)
  if (!shell) return
  shell.remove()
  const boot = doc.getElementById('sb-boot')
  if (boot) boot.style.display = ''
}

/** The server's answer for the slate at `key`: a painted name that is no longer its name is put right at once. */
export function settlePaintedName(key, options, doc = globalThis.document) {
  const shell = painted(doc)
  if (!shell) return
  const name = plainName(options?.name)
  if (shell.getAttribute('data-share') !== key || !name) { dropPaintedName(doc); return }
  shell.setAttribute('data-visibility', visibilityOf(options))
  if (shell.getAttribute('data-name') === name) return
  shell.setAttribute('data-name', name)
  const title = shell.querySelector('h1')
  if (title) title.textContent = name
}

/** The app's header names the slate now: a screen reader finds the name there, not twice. */
export function quietPaintedName(doc = globalThis.document) {
  painted(doc)?.setAttribute('aria-hidden', 'true')
}

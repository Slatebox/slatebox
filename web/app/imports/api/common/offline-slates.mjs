// Slates on this device (docs/offline.md). A person's recently opened slates are kept in the browser,
// so they open with no connection, and the edits made to one while offline are kept beside it until
// the server has them. The browser keeps them in IndexedDB (imports/api/client/offlineDevice.js);
// here is what is kept and when, with the storage passed in.
//
// Two lists, each keyed by the slate's address (the canvas route key):
//   slates:  { key, userId, name, access, slate, at }  the slate as the server last held it for this page
//   pending: { key, userId, slate, saveBase, at }      the slate as this page holds it, not yet saved;
//            saveBase is what the server held when the page last knew (slate-save-patch.mjs), so the
//            save sends only this person's changes and never writes back others' older work.
// Only the person who kept an entry gets it back, and signing out forgets them all. `names` (own-slate-names.mjs) holds the
// names of these same slates where the next page can read them at once; it never has one that is not kept here.
//
// A copy goes, but never while changes to it wait to be saved (`dropCopies`): when someone else signs in here, when the
// server refuses the slate or it is deleted, and, where a server keeps nothing (`enabled`), at the next visit. There no
// copy is made; one whose changes still wait opens, saves them first and then goes.
import { saveBaseOf, savePatch } from './slate-save-patch.mjs'

export const RECENT_LIMIT = 12
export const ACCESS = Object.freeze(['edit', 'comment', 'read'])

/** The slates a page keeps for offline use: a person's own or their team's slates, not embeds or workshops. */
export function keepsOffline({ userId, slateBase, requiresTracking, asEmbed, access }) {
  if (!userId || asEmbed || requiresTracking) return false
  if (!slateBase || typeof slateBase !== 'object' || !slateBase.options) return false
  // A workshop slate's board lives with its server-side conversation; it opens online only.
  if (slateBase.creative || slateBase.options.isEmbedded) return false
  return ACCESS.includes(access)
}

/** The access a slates.open answer gives ('edit', 'comment', 'read'), or null. */
export function accessOf(level, permissions) {
  if (!level || !permissions) return null
  if (level === permissions.edit?.id) return 'edit'
  if (level === permissions.comment?.id) return 'comment'
  if (level === permissions.read?.id) return 'read'
  return null
}

/** Whether a page holds anything the server does not (a page whose notes cannot be named counts as changed). */
export function changedSince(saveBase, exported) {
  const patch = savePatch(saveBase, exported)
  if (!patch) return true
  return Boolean(patch.changed.length || patch.added.length || patch.removed.length || patch.order || Object.keys(patch.options).length)
}

/** An in-memory store with the same shape as the browser's (for tests, and a browser with no IndexedDB). */
export function memoryBackend() {
  const stores = { slates: new Map(), pending: new Map() }
  const copy = value => (value === undefined ? undefined : structuredClone(value))
  return {
    get: async (store, key) => copy(stores[store].get(key)),
    put: async (store, value) => { stores[store].set(value.key, copy(value)) },
    delete: async (store, key) => { stores[store].delete(key) },
    all: async store => [...stores[store].values()].map(copy),
    dropCopies: async (test) => {
      for (const [key, entry] of stores.slates) if (test(entry) && !stores.pending.has(key)) stores.slates.delete(key)
    },
    clearAll: async () => { stores.pending.clear(); stores.slates.clear() },
  }
}

const plain = value => JSON.parse(JSON.stringify(value ?? null))

/**
 * @param {{ backend: object, names?: object, enabled?: () => boolean, now?: () => number }} options
 *   backend.dropCopies(test): deletes the kept slates `test(entry)` picks, except those with changes waiting, in one step
 *   enabled: whether this server keeps slates on the device (settings.public.offline)
 */
export function offlineSlates({ backend, names = null, enabled = () => true, now = () => Date.now() }) {
  const mine = (entry, userId) => (entry && userId && entry.userId === userId ? entry : null)
  // What waits counts only when it was kept after the last save the server took (a copy kept just as
  // the connection came back must not send older values again later).
  const waiting = async (key, userId) => {
    const kept = mine(await backend.get('slates', key), userId)
    const pending = mine(await backend.get('pending', key), userId)
    if (!kept || !pending) return { kept, pending: null }
    if (kept.savedAt && pending.at <= kept.savedAt) {
      await backend.delete('pending', key)
      return { kept, pending: null }
    }
    return { kept, pending }
  }

  const dropCopy = (key) => backend.dropCopies(entry => entry.key === key)

  async function trim() {
    const pending = new Set((await backend.all('pending')).map(entry => entry.key))
    const slates = (await backend.all('slates')).sort((a, b) => b.at - a.at)
    await Promise.all(slates.slice(RECENT_LIMIT).filter(entry => !pending.has(entry.key)).map((entry) => { names?.drop(entry.key); return backend.delete('slates', entry.key) }))
  }

  return {
    /** Keep a slate as the server holds it (after it loads). `named`: its name too, for the next page's first paint. */
    async remember({ key, userId, slate, access, named = false }) {
      if (!key || !userId || !slate || !ACCESS.includes(access)) return false
      if (!enabled()) { await dropCopy(key); return false }
      // another person's changes to this slate still wait here: their copy stays, or they could never be saved
      const waits = await backend.get('pending', key)
      if (waits && !mine(waits, userId)) return false
      const kept = plain(slate)
      const before = mine(await backend.get('slates', key), userId)
      await backend.put('slates', { key, userId, access, name: kept.options?.name || 'Untitled slate', slate: kept, at: now(),
        ...(before?.savedAt && { savedAt: before.savedAt }) })
      if (named) names?.put({ key, userId, options: kept.options })
      await trim()
      return true
    },
    /** The slates kept for this person, the most recently opened first. */
    async recent(userId) {
      const pending = new Set((await backend.all('pending')).filter(entry => mine(entry, userId)).map(entry => entry.key))
      return (await backend.all('slates')).filter(entry => mine(entry, userId) && (enabled() || pending.has(entry.key))).sort((a, b) => b.at - a.at)
        .map(({ key, name, access, at }) => ({ key, name, access, at, unsent: pending.has(key) }))
    },
    /**
     * What opens a slate offline: the page's unsaved slate when there is one, else the slate as the
     * server last held it, with the base its next save is measured from. Null when this person has none.
     */
    async open(key, userId) {
      const { kept, pending } = await waiting(key, userId)
      if (!kept || (!pending && !enabled())) return null
      return {
        access: kept.access,
        slateBase: pending ? { ...kept.slate, ...pending.slate, options: { ...kept.slate.options, ...pending.slate.options } } : kept.slate,
        saveBase: pending?.saveBase ?? saveBaseOf(kept.slate),
        unsent: Boolean(pending),
      }
    },
    /** Keep what the page holds now, while the server cannot be reached. */
    async keepPending({ key, userId, slate, saveBase }) {
      if (!key || !userId || !slate || !saveBase) return false
      const at = now()
      const copy = plain(slate)
      if (!mine(await backend.get('slates', key), userId)) return false
      // (a server that keeps nothing: only what already waits here is followed, so that it is not saved as it was before)
      if (!enabled() && !mine(await backend.get('pending', key), userId)) return false
      await backend.put('pending', { key, userId, slate: copy, saveBase, at })
      return true
    },
    async pending(key, userId) {
      return (await waiting(key, userId)).pending
    },
    /**
     * The server has the page's slate as it was at `at` (when the save was made): it is the kept copy
     * now, and what was kept before then no longer waits.
     */
    async saved({ key, userId, slate, at = now() }) {
      const kept = mine(await backend.get('slates', key), userId)
      const pending = await backend.get('pending', key)
      if (mine(pending, userId) && pending.at <= at) await backend.delete('pending', key)
      if (!enabled()) { await dropCopy(key); return false }
      if (!kept || !slate) return false
      const next = plain(slate)
      await backend.put('slates', { ...kept, name: next.options?.name || kept.name, slate: { ...kept.slate, ...next, options: { ...kept.slate.options, ...next.options } }, at: Math.max(kept.at, at), savedAt: Math.max(kept.savedAt ?? 0, at) })
      names?.update({ key, userId, options: { ...kept.slate.options, ...next.options } })
      return true
    },
    /**
     * Send what waits for this slate, before the page loads it from the server: the save carries only
     * this person's changes since the server last held it (a patch), so others' work made meanwhile stays.
     * `send(args)` saves (slates.update); `extra` joins its arguments (the slate's revision as the server
     * holds it now, read just before). A refusal (the slate was removed, access changed) is not retried.
     * Resolves { sent, refused? }.
     */
    async flush(key, userId, send, extra = {}) {
      const { pending: entry } = await waiting(key, userId)
      if (!entry) return { sent: false }
      const patch = savePatch(entry.saveBase, entry.slate)
      try {
        await send({ ...extra, slate: entry.slate, ...(patch && { patch }), routeKey: key, hasLocalEdit: true })
      } catch (error) {
        if (error && (error.error !== undefined || error.reason !== undefined)) {
          await backend.delete('pending', key)
          if (!enabled()) await dropCopy(key)
          return { sent: false, refused: String(error.reason || error.error || 'refused') }
        }
        throw error
      }
      await backend.delete('pending', key)
      if (!enabled()) await dropCopy(key)
      return { sent: true }
    },
    /** The server refused this person this slate, or it was deleted: its copy goes, unless their changes to it wait. */
    async forget(key, userId) {
      await backend.dropCopies(entry => entry.key === key && entry.userId === userId)
    },
    /**
     * Who is signed in here (null: nobody): the copies of anyone else go, and all of them on a server that keeps none.
     * One with changes waiting stays, and only its own person can open it.
     */
    async keepOnlyFor(userId) {
      await backend.dropCopies(entry => !enabled() || !userId || entry.userId !== userId)
    },
    async forgetAll() {
      names?.clear()
      await backend.clearAll()
    },
  }
}

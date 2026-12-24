// What the Trash page (ui/pages/Trash.jsx) shows and does, without React or Meteor: createTrashPage({ call, newKey, wait }).
//   call(name, input, options)   the server's answer, or an error with { error: its code, reason: the sentence to show }
//   newKey()                     an idempotency key; wait(ms): a pause
//
// A slate being deleted for good leaves the list at once, and the page says so in a sentence, then says how it ended. "Delete
// all" is one call: the server claims all of them together, answers when they are gone, and goes on when this page doesn't
// (server/trash/core.mjs). The state lives as long as the tab, so the person can go to another page and come back to it.
// The list is read again before anything of it is shown after a deletion, so a slate is only ever listed when the server
// has it in the trash, whole.

/** A count in words: "1 slate", "1,312 slates". */
export const slatesWord = (n) => `${n.toLocaleString('en-US')} ${n === 1 ? 'slate' : 'slates'}`

// The first call with a key is still running (sent again after a lost connection): asked again with the same key, never a
// second deletion. Five a minute is what the server takes (server/trash/meteor.js), and each waits there for ten seconds.
const ASK_AGAIN_MS = 5000
const ASK_AGAIN_TIMES = 40
// a call that stopped at its limit (more) is made again
const CALLS = 5

/** The page's sentence about the deletion that runs. */
export function deletingWords({ emptying, going }, { connected = true } = {}) {
  if (!emptying && !going.length) return ''
  const what = emptying ? slatesWord(emptying.count) : going.length === 1 ? going[0].name : slatesWord(going.length)
  if (!connected) return `Deleting ${what}. The connection is lost: keep this page open until it is back.`
  return emptying ? `Deleting ${what}. You can leave this page.` : `Deleting ${what}.`
}

/**
 * How "Delete all" of count slates ended: { text, again }. purged, failed, more: the server's answers; reason: why a call
 * was refused; unsure: a call stopped before some of its slates, so those out of the list may only be waiting; listed: what
 * the trash holds now, null when it could not be read. "Slatebox keeps trying" only of slates the server said it had begun:
 * any other may be restored elsewhere, someone else's now, or untouched.
 */
export function emptiedWords({ count, purged, failed, more, reason, unsure = false, listed }) {
  const say = []
  if (purged) say.push(`${slatesWord(purged)} deleted.`)
  if (failed) say.push(`${slatesWord(failed)} could not be deleted yet. Slatebox keeps trying until ${failed === 1 ? 'it is' : 'they are'} gone.`)
  const rest = Math.max(0, count - purged - failed)
  const stopped = more || Boolean(reason)
  const why = reason || 'Too many failed one after another, so Slatebox stopped.'
  const others = `${purged || failed ? 'other ' : ''}${rest === 1 ? 'slate is' : purged || failed ? `${slatesWord(rest)} are` : 'slates are'}`
  let again = false
  if (listed === null) {
    again = stopped && rest > 0
    if (rest) say.push(`Slatebox could not confirm that the ${others} deleted.${stopped ? ` ${why}` : ''}`)
  } else if (listed && stopped) {
    again = true
    say.push(`${slatesWord(listed)} could not be deleted and ${listed === 1 ? 'is' : 'are'} back in the list. ${why}`)
  } else if (listed && rest) say.push(`${slatesWord(listed)} ${listed === 1 ? 'is' : 'are'} still in your trash.`)
  else if (rest) say.push(`The ${others} no longer in your trash.${reason || unsure ? ` Slatebox could not confirm that ${rest === 1 ? 'it is' : 'they are'} deleted.` : ''}`)
  return { text: say.join(' '), again }
}

/** How Delete on one slate ended: { text, again }. failure: the refusal, or null; rows, total: the trash now, rows null when it could not be read. */
function removedWords(row, failure, { rows, total }) {
  if (!failure) return { text: `${row.name} is deleted.` }
  if (rows?.some((one) => one.shareId === row.shareId)) return { text: `${row.name} could not be deleted and is back in the list. ${reasonOf(failure)}`, again: row }
  // begun, here or by another deletion, and not finished (server/trash/core.mjs purge)
  if (failure.error === 'being_deleted') return { text: `${row.name} is out of the trash. Slatebox finishes deleting it by itself.` }
  // another deletion has it and has not come to it: it may still be let go
  if (failure.error === 'delete_waiting') return { text: `${row.name} is waiting to be deleted with your other slates. If that stops, it may be back in this list.` }
  // restored or deleted elsewhere, or someone else's now
  if (failure.error === 'not_found' || failure.error === 'forbidden') return { text: `${row.name} is no longer in your trash.` }
  if (!rows || total > rows.length) return { text: `Slatebox could not confirm that ${row.name} is deleted. ${reasonOf(failure)}`, again: row }
  return { text: `${row.name} is no longer in your trash. Slatebox could not confirm that it is deleted.` }
}

// Why a call was refused, in a plain sentence. Meteor's rate limiter names the wait in details.timeToReset.
function reasonOf(error) {
  if (error.error !== 'too-many-requests') return error.reason || 'Slatebox did not answer.'
  const seconds = Math.ceil(Number(error.details?.timeToReset) / 1000)
  return seconds > 0 ? `That was too many tries in a minute. Try again in ${seconds === 1 ? '1 second' : `${seconds} seconds`}.` : 'That was too many tries in a minute. Wait a minute and try again.'
}

const empty = (userId = null) => ({ userId, rows: null, total: 0, unread: '', emptying: null, going: [], restoring: [], note: null })

export function createTrashPage({ call, newKey, wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) }) }) {
  let state = empty()
  let newest = null
  const listeners = new Set()
  const set = (patch) => {
    state = { ...state, ...patch }
    listeners.forEach((fn) => fn())
  }

  // Shows how a deletion ended: words() by what the trash holds. When that could not be read, it is said again once it is.
  const tell = (words) => ({ ...words(), ...(!state.rows && { reread: words }) })

  // Reads the list. Read again meanwhile, only the newest answer counts, and both wait for it.
  function load() {
    const read = call('trash.list', {}).then(({ slates = [], total }) => {
      if (read !== newest) return
      set({ rows: slates, total: Number.isInteger(total) ? total : slates.length, unread: '' })
      if (state.note?.reread) set({ note: state.note.reread() })
    }, (error) => {
      // a list from before a deletion is not shown again
      if (read === newest) set({ unread: error.reason || 'The trash could not be read.', ...((state.emptying || state.going.length) && { rows: null, total: 0 }) })
    }).then(() => (read === newest ? undefined : newest))
    newest = read
    return read
  }

  // One request, answered once whatever happens to the connection.
  async function once(name, input) {
    const options = { idempotencyKey: newKey() }
    for (let time = 0; ; time += 1) {
      try {
        // eslint-disable-next-line no-await-in-loop -- the same request, asked again
        return await call(name, input, options)
      } catch (error) {
        const running = error.error === 'request_in_progress' || (time > 0 && error.error === 'too-many-requests')
        if (!running || time >= ASK_AGAIN_TIMES) throw error
      }
      // eslint-disable-next-line no-await-in-loop
      await wait(ASK_AGAIN_MS)
    }
  }

  return {
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    snapshot: () => state,
    load,
    /** The page opens for this person: a deletion of theirs that runs goes on being shown. */
    open(userId) {
      if (state.userId !== userId) state = empty(userId)
      return load()
    },
    /** The page closes: how a finished deletion ended was read; one that runs is kept. */
    close() {
      if (!state.emptying && !state.going.length) state = empty(state.userId)
    },
    /** Every slate in the trash, for good. The person agreed to it, for this many. */
    async empty(count = state.total) {
      if (!count || state.emptying) return
      const { userId } = state
      set({ emptying: { count }, note: null })
      const end = { purged: 0, failed: 0, more: false, reason: '', unsure: false }
      try {
        for (let time = 0; time < CALLS; time += 1) {
          // eslint-disable-next-line no-await-in-loop -- each answers whether there is more
          const answer = await once('trash.purgeAll', {})
          end.purged += answer.purged || 0
          end.failed += answer.failed || 0
          end.more = Boolean(answer.more)
          end.unsure ||= end.more
          if (!end.more || answer.failed) break
        }
      } catch (error) {
        end.reason = reasonOf(error)
      }
      if (state.userId !== userId) return // someone else is signed in now
      await load()
      const words = () => {
        const listed = state.rows ? state.total : null
        const { text, again } = emptiedWords({ ...end, count, listed })
        return { text, again: again && { count: listed ?? count } }
      }
      set({ emptying: null, note: tell(words) })
    },
    /** One slate, for good. The person agreed to it. */
    async remove(row) {
      if (state.going.some((one) => one.shareId === row.shareId)) return
      const { userId } = state
      set({ going: [...state.going, row], note: null })
      let failure = null
      try {
        await once('trash.purge', { shareId: row.shareId })
      } catch (error) {
        failure = error
      }
      if (state.userId !== userId) return
      await load()
      const note = tell(() => removedWords(row, failure, state))
      set({ going: state.going.filter((one) => one.shareId !== row.shareId), note })
    },
    async restore(row) {
      set({ restoring: [...state.restoring, row.shareId], note: null })
      let note
      try {
        await call('trash.restore', { shareId: row.shareId })
        note = { text: `${row.name} is back.`, to: `/canvas/${row.shareId}` }
      } catch (error) {
        note = { text: `${row.name} could not be restored. ${reasonOf(error)}` }
      }
      await load()
      set({ restoring: state.restoring.filter((id) => id !== row.shareId), note })
    },
  }
}

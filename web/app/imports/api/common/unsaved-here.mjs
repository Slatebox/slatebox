// My slates and the changes that wait on this device: the server leaves out a new slate nothing was done on
// (server/slates-opened), and cannot know of words written on it that only this browser has. The page says which slates
// those are as it asks for the list, and they always show. No Meteor (scripts/only-opened.test.mjs).
const MOST = 200
const WAIT_MS = 1500

/** The addresses the page sent, as the server takes them. */
export const unsavedKeys = (sent) => (Array.isArray(sent) ? [...new Set(sent.filter((key) => typeof key === 'string' && key && key.length <= 100))].slice(0, MOST) : [])

/** `waitingFor()`: the slates with changes waiting here. A device store that fails or never answers does not hold up the list. */
export function askUnsaved(waitingFor, { wait = WAIT_MS } = {}) {
  let timer = null
  const late = new Promise((resolve) => { timer = setTimeout(resolve, wait, []) })
  return Promise.race([Promise.resolve().then(waitingFor).then(unsavedKeys, () => []), late]).finally(() => clearTimeout(timer))
}

/** Whether something waits now that the list was asked without (the canvas had just closed): it is asked for again. */
export const unsavedSince = (said, now) => now.some((key) => !said.includes(key))

// The conversation with Ask Slatebox is kept in this browser only (NativeCanvasConversation.jsx), so a slate somebody only
// talked on has nothing on the server either.
const TALK = 'slatebox:native-chat:'
export const talkKey = (userId, shareId) => `${TALK}${userId}:${shareId}`

/** The slates this person talked with Ask Slatebox on in this browser, the latest first. `open()`: localStorage, which throws where it is blocked. */
export function talkedHere(open, userId) {
  if (!userId) return []
  try {
    const storage = open()
    const mine = talkKey(userId, '')
    return Object.keys(storage).filter((key) => key.startsWith(mine)).map((key) => {
      const turns = [...String(storage.getItem(key)).matchAll(/"id":"turn-(\d+)/g)]
      return { key: key.slice(mine.length), at: Number(turns.at(-1)?.[1] ?? 0) }
    }).filter(({ at }) => at > 0).sort((a, b) => b.at - a.at).map(({ key }) => key)
  } catch { return [] }
}

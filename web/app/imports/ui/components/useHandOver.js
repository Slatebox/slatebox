// One chat takes another's place while an answer is on its way: the board a plan asked for is on the page a moment after its drawing was
// asked for, and the plain slate's chat gives way to the board's. The answer belongs to the slate: the chat that comes next goes on with
// that very answer, as with one it asked for itself (its line, a preview that waits, a refusal). Nothing is asked for twice.
import { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtom, useSetAtom } from 'jotai'
import { answerOnItsWay } from '../jotai/atoms'

// how long the one that is gone leaves it to the next; how long the next may still take it
const LEAVES_MS = 4000, HOLDS_MS = 120_000

/** The chat that is here now: take(one) as soon as it is free, once, for the same person, and not much later. one: what begin() was given. */
export function useTaken(shareId, free, take) {
  const [one, setOne] = useAtom(answerOnItsWay), [since] = useState(() => Date.now())
  useEffect(() => {
    if (!one || one.shareId !== shareId || !free) return
    setOne(null)
    // (it went on by itself and was done before this chat opened: what it said is in the conversation)
    if (one.taken || one.stopped || (one.over && one.over <= since) || one.who !== Meteor.userId() || Date.now() - one.at > HOLDS_MS) return
    one.taken = true
    take(one)
  }, [one, free]) // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * begin({ text, shown, quiet, files, shownFiles, via, answer }) → what is under way, as the next chat has to say it; answer: the promise
 *   (paste, batch, had: a pasted diagram at its importer, the files it came in, and what stood on the slate before it)
 * overtaken(one) → whether another chat goes on with it (asked once its answer is there, and once it is on the slate)
 * leaves(id, stop): this chat goes while it follows a design that is made in steps (its answer was the run's id): the next chat goes on
 * with that run, else stop()
 * done(one): it is said here; done(): it was stopped
 */
export default function useHandOver(shareId) {
  const setOne = useSetAtom(answerOnItsWay), now = useRef(null), gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => { gone.current = true; if (now.current) setOne(now.current) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  async function overtaken(one) {
    if (!one) return false
    await one.answer.catch(() => {}) // (what it failed with is said by whoever goes on)
    // (on another page of the app no chat of this slate can come: it goes on by itself at once)
    for (const since = Date.now(); window.location.pathname === one.page && gone.current && !one.taken && !one.alone && Date.now() - since < LEAVES_MS;) await new Promise((resolve) => { setTimeout(resolve, 50) })
    if (gone.current && !one.taken) one.alone = true // (nobody came: it goes on by itself)
    return gone.current && one.taken
  }
  return {
    begin: (asked) => {
      now.current = { ...asked, shareId, who: Meteor.userId(), at: Date.now(), page: window.location.pathname, taken: false }
      if (gone.current) setOne(now.current) // (it was gone already, between two steps of one request)
      return now.current
    },
    done: (one = now.current) => { if (one) one.over = Date.now(); if (now.current === one) now.current = null },
    /** It was done here, and is not after all: the chat that came meanwhile goes on with what came of it (answer, a promise: a preview that waits, a refusal). */
    again: (one, answer) => { if (!one) return; Object.assign(one, { over: null, at: Date.now(), answer }); if (gone.current) setOne(one); else now.current = one },
    overtaken,
    async leaves(id, stop) {
      const one = now.current, made = await one?.answer.catch(() => null)
      if (made?.id === id) {
        if (await overtaken(one)) return
        one.stopped = true
      }
      stop()
    },
  }
}

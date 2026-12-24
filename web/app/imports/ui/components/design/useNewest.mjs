// A card under the newest reply comes in its own time (its code, then what it works out), after Ask Slatebox has scrolled to the
// reply: while it grows, its first moments, it is kept in sight the way the panel keeps a reply (common/newestTurn.mjs).
import { useEffect, useRef } from 'react'
import { newestTop } from '../../common/newestTurn.mjs'
import { isHeld } from '../../common/glide.mjs'

const MOMENTS = 4000, SPACE = 20

/** grown: what says the card has more in it now (one more design to choose from), to follow it again. */
export default function useNewest(grown = '') {
  const ref = useRef(null)
  useEffect(() => {
    const card = ref.current, history = card?.closest('[data-conversation-history]')
    const turns = history ? [...history.querySelectorAll('[data-chat-turn]')] : []
    // an older reply that comes back into the page stays where it is
    if (!turns.length || (turns.at(-1).compareDocumentPosition(card) & 2 && !turns.at(-1).contains(card)) || typeof ResizeObserver !== 'function') return undefined
    let mine = true
    const follow = () => {
      if (!mine || isHeld(history)) return // (a glide is on its way: told again when it is done)
      const top = newestTop(history), end = history.scrollHeight - history.clientHeight
      // too tall with the question over it (a phone's half screen): the reply itself, down to the last button when both fit
      const reply = turns.at(-1).getBoundingClientRect().top - history.getBoundingClientRect().top + history.scrollTop - 4
      // the buttons a few pixels too low: the space over the reply goes, not half of a button
      history.scrollTop = top === null ? end : Math.max(top, end - reply <= SPACE ? end : Math.min(end, reply))
    }
    const theirs = () => { mine = false }
    const watch = new ResizeObserver(follow), end = setTimeout(() => { theirs(); watch.disconnect() }, MOMENTS)
    watch.observe(card)
    watch.observe(history) // its own height changes too, as the panel makes room
    history.addEventListener('scroll', follow, { passive: true }) // Ask Slatebox may scroll to the question after the card came
    history.addEventListener('wheel', theirs, { passive: true })
    history.addEventListener('pointerdown', theirs, { passive: true })
    history.addEventListener('keydown', theirs)
    history.addEventListener('touchmove', theirs, { passive: true })
    return () => { watch.disconnect(); clearTimeout(end); history.removeEventListener('scroll', follow); for (const kind of ['wheel', 'pointerdown', 'keydown', 'touchmove']) history.removeEventListener(kind, theirs) }
  }, [grown])
  return ref
}

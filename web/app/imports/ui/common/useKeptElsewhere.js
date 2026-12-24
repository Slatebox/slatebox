import React from 'react'
import { keptElsewhere, onRunsDrawn } from '../../api/client/keptElsewhere.mjs'

// How long a drawing kept on another page may take to be drawn here before this page says it is behind.
const DRAWING_MS = 20000

/**
 * Whether this page is behind a change someone else made that only a reload shows ("A teammate updated this slate"). A
 * drawing kept in Ask Slatebox on another page is drawn here as it is saved: once it is, `take(revision)` moves this
 * page's saves to the slate's new conversation revision (api/client/keptElsewhere.mjs). state: { revision, kept } of the
 * slate as the server says it, or null when this page is not behind it; held: the revision this page's saves name.
 */
export default function useKeptElsewhere({ slate, state, held = 0, loaded = 0, take }) {
  const [, drew] = React.useReducer((n) => n + 1, 0)
  React.useEffect(() => (slate ? onRunsDrawn(slate, drew) : undefined), [slate])
  const what = state ? keptElsewhere(slate, { held, now: state.revision, kept: state.kept, loaded }) : 'same'
  const [late, setLate] = React.useState(false)
  React.useEffect(() => {
    setLate(false)
    if (what !== 'drawing') return undefined
    const wait = setTimeout(() => setLate(true), DRAWING_MS)
    return () => clearTimeout(wait)
  }, [what, state?.revision])
  React.useEffect(() => { if (what === 'drawn') take(state.revision) }, [what, state?.revision])
  return what === 'newer' || (what === 'drawing' && late)
}

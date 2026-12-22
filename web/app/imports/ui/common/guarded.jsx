// The guard around each part of the app a person asked for or needs, and the one way such a part loads on its own chunk.
// When it breaks, or its code cannot be fetched (offline, a blip), it alone goes: a line says so, with Try again, and the
// slate stays. Before, any one of them took the whole page (review of the crash guard, 2026-12-21).
//
//   import { lazy } from '../common/guarded'         a part of its own (a dialog, a bar): the line floats over the page
//   import { lazyInside as lazy } from …             a part inside a panel or a dialog: the line stands in its place
//   import { lazyQuiet as lazy } from …              a nudge nobody asked for: it goes without a word
//   <Guarded what="Comments" again={id}>…</Guarded>  the same around a part that is already here
//
//   Export.what = 'Export'                           its name in the line
// Used as React.lazy is, in a <Suspense>. React.lazy keeps a fetch that failed for the page's life; these ask again on Try
// again, when `again` or `open` changes, and when the connection comes back; never over and over by themselves. scripts/beside-render.test.mjs fails for a React.lazy
// anywhere but the pages' own routes.
import React from 'react'
import { useAtom } from 'jotai'
import Beside from './Beside'
import PartStopped from './PartStopped'
import { readyPart } from './ready-part.mjs'

export function Guarded({ what, inside = false, quiet = false, again, onBreak, onClose, children }) {
  return <Beside again={again} onBreak={onBreak} instead={({ error, tryAgain, close }) => (quiet ? null
    : <PartStopped what={what} inside={inside} error={error} onTryAgain={tryAgain} onClose={() => { close(); onClose?.() }} />
  )}>{children}</Beside>
}

/** The guard around a part that an atom opens (Share): Close shuts it, so opening it again is another try. */
export function GuardedOpen({ atom, shut = false, ...props }) {
  const [open, setOpen] = useAtom(atom)
  return <Guarded again={Boolean(open)} onClose={() => setOpen(shut)} {...props} />
}

// How often this page came back online: a part that could not be fetched is asked for again then.
let back = 0
const useBack = () => React.useSyncExternalStore((changed) => {
  const heard = () => { back += 1; changed() }
  window.addEventListener('online', heard)
  return () => window.removeEventListener('online', heard)
}, () => back)

const guardedLazy = ({ inside = false, quiet = false } = {}) => (load) => {
  const part = readyPart(load, React.lazy)
  // chosen once per mount: a chunk already here draws in the first paint, and a part never remounts
  function Drawn(props) {
    const [Part] = React.useState(() => part.now() ?? part.lazy)
    return <Part {...props} />
  }
  /** GuardedPart.what names it in the line (Export.what = 'Export'); `again` gives a broken one another try; every other prop is the part's. */
  function GuardedPart({ again, ...props }) {
    const { open, onClose } = props
    return <Guarded what={GuardedPart.what} inside={inside} quiet={quiet || open === false} again={`${useBack()} ${again === undefined ? open : again}`} onBreak={part.again}
      onClose={() => onClose?.()}><Drawn {...props} /></Guarded>
  }
  return GuardedPart
}
export const lazy = guardedLazy()
export const lazyInside = guardedLazy({ inside: true })
export const lazyQuiet = guardedLazy({ quiet: true })

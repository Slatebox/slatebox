// The guard around each part of the app a person asked for or needs, and the one way such a part loads on its own chunk.
// When it breaks, or its code cannot be fetched (offline, a blip), it alone goes: a line says so, with Try again, and the
// slate stays. Before, any one of them took the whole page (review of the crash guard, 2026-12-21).
//
//   import { lazy } from '../common/guarded'         a part of its own (a dialog, a bar): the line floats over the page
//   import { lazyInside as lazy } from …             a part inside a panel or a dialog: the line stands in its place
//   import { lazyQuiet as lazy } from …              a nudge nobody asked for: it goes without a word
//   import { lazyPage as lazy } from …               a whole page (SBRoutes.jsx): its place says that it did not load, inside the
//                                                    header and the menu; a page that breaks is left to client/main.html's card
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
import { afterTheBoard } from '../../api/client/after-the-board.mjs'
import { authShellLost } from '../../api/common/auth-shell-here.mjs'
import { newerRelease, unreached } from '../../api/common/unreached.mjs'

// Every part that could not be fetched is asked for again when the connection comes back, and on any one's Try again.
let back = 0
const listeners = new Set()
const askAgain = () => { back += 1; for (const listener of listeners) listener() }
const useBack = () => React.useSyncExternalStore((listener) => {
  if (!listeners.size) window.addEventListener('online', askAgain)
  listeners.add(listener)
  return () => { listeners.delete(listener); if (!listeners.size) window.removeEventListener('online', askAgain) }
}, () => back)

const shut = (again) => again === false || again === null

/**
 * again: a value that, when it changes, gives a broken part another try. Where it says whether the part is open, a part that
 * breaks while it is shut (false, null) says nothing: nobody asked for it, and it is tried again when it opens.
 */
export function Guarded({ what, inside = false, quiet = false, again, onBreak, onClose, children }) {
  return <Beside again={again} onBreak={onBreak} instead={({ error, tryAgain, close }) => (quiet || shut(again) ? null
    : <PartStopped what={what} inside={inside} error={error} onClose={() => { close(); onClose?.() }}
      onTryAgain={() => { tryAgain(); if (unreached(error)) askAgain() }} />
  )}>{children}</Beside>
}

/** The guard around a part that an atom opens (Share): Close shuts it, so opening it again is another try. */
export function GuardedOpen({ atom, shut = false, ...props }) {
  const [open, setOpen] = useAtom(atom)
  return <Guarded again={Boolean(open)} onClose={() => setOpen(shut)} {...props} />
}

const guardedLazy = ({ inside = false, quiet = false } = {}) => (load) => {
  const part = readyPart(load, React.lazy)
  // chosen once per mount: a chunk already here draws in the first paint, and a part never remounts
  function Drawn(props) {
    const [Part] = React.useState(() => part.now() ?? part.lazy)
    return <Part {...props} />
  }
  /** GuardedPart.what names it in the line (Export.what = 'Export'); `again` as Guarded has it; every other prop is the part's. */
  function GuardedPart({ again, ...props }) {
    const { open, onClose } = props
    return <Guarded what={GuardedPart.what} inside={inside} quiet={quiet || open === false || shut(again)} again={`${useBack()} ${again === undefined ? open : again}`}
      onBreak={() => part.again()}
      onClose={() => onClose?.()}><Drawn {...props} /></Guarded>
  }
  return GuardedPart
}
export const lazy = guardedLazy()
export const lazyInside = guardedLazy({ inside: true })
export const lazyQuiet = guardedLazy({ quiet: true })

// What a page that did not load says (PageStopped.jsx). Fetched when a first page is drawn, on a slate once its notes are
// (after-the-board.mjs), so it is here before the connection goes; a page that stops sooner asks for it at once, and the one
// line of PartStopped.jsx says it until then.
let PageStopped = null
let coming = null
const bringPageStopped = () => (coming ??= import('./PageStopped').then((part) => { PageStopped = part.default }, (error) => { coming = null; throw error }))

class PageGuard extends React.Component {
  static getDerivedStateFromError(error) { return { error: error ?? new Error('unknown') } }

  constructor(props) {
    super(props)
    this.state = { error: null }
    this.here = () => this.setState({ error: null })
    this.bring = () => { bringPageStopped().then(() => { if (!this.gone) this.forceUpdate() }, () => { if (!this.gone) setTimeout(this.bring, 2000) }) }
  }

  componentDidCatch(error, info) {
    if (!unreached(error)) return
    window.sbPage?.note('page', error, info?.componentStack)
    this.props.part.again()
    if (PageStopped) return
    authShellLost()
    this.bring()
  }

  componentWillUnmount() { this.gone = true }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    if (!unreached(error)) throw error
    if (!PageStopped) return <PartStopped inside what="This page" error={error} onTryAgain={() => this.props.part.load().then(this.here, () => {})} />
    return <PageStopped load={this.props.part.load} onHere={this.here} newer={newerRelease(error)} onSlate={/^\/canvas\/./.test(window.location.pathname)} />
  }
}

export const lazyPage = (load) => {
  const part = readyPart(load, React.lazy)
  function Drawn(props) {
    const [Page] = React.useState(() => part.now() ?? part.lazy)
    React.useEffect(() => afterTheBoard(window, () => { bringPageStopped().catch(() => {}) }), [])
    return <Page {...props} />
  }
  return function GuardedPage(props) { return <PageGuard part={part}><Drawn {...props} /></PageGuard> }
}

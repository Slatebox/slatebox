// Keeps the browser's tab saying which page is open (common/pageTitle.mjs). It draws nothing. It comes a moment after the
// first page, and leaves a page that names itself its own words.
import { useEffect, useRef } from 'react'
import { useAtomValue } from 'jotai'
import { useLocation } from '../router'
import { currentSlateName } from '../jotai/atoms'
import { SITE_TITLE, pageTitle } from '../common/pageTitle.mjs'

/** The path the window was opened on: this part comes after it, and another page may be open by then. */
const openedOn = () => { try { return new URL(performance.getEntriesByType('navigation')[0].name).pathname } catch { return window.location.pathname } }

export default function PageTitle() {
  const { pathname } = useLocation()
  const slate = useAtomValue(currentSlateName)
  const title = pageTitle(pathname, { slate })
  const first = useRef(openedOn())
  const ours = useRef(false)
  useEffect(() => {
    // a title the server wrote for the address the window opened on stands
    if (first.current === pathname && document.title !== SITE_TITLE && !pathname.startsWith('/canvas/')) return
    first.current = null
    // a page that names itself does so once it is here: until then, never the words of the page just left
    if (title || ours.current) document.title = title || 'Slatebox'
    ours.current = Boolean(title)
  }, [pathname, title])
  return null
}

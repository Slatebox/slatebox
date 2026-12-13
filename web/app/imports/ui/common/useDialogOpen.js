// Whether a modal dialog is open on the page now (dialog-open.mjs), for the growth cards that wait while one is (the
// viewer card, the save card, the joiner card). Looked at while `watching` only: when a dialog is added to or taken out
// of the page (a body child, where MUI puts its portals), and twice a second for one kept mounted that opens or closes
// in place. Nothing runs while no card would show.
import { useEffect, useState } from 'react'
import { dialogOpen } from '../../api/common/dialog-open.mjs'

export default function useDialogOpen(watching = true) {
  const [open, setOpen] = useState(() => (watching && typeof document !== 'undefined' ? dialogOpen(document) : false))
  useEffect(() => {
    if (!watching || typeof document === 'undefined') return undefined
    const look = () => setOpen(dialogOpen(document))
    look()
    const timer = setInterval(look, 500)
    let observer = null
    if (typeof MutationObserver === 'function' && document.body) {
      observer = new MutationObserver(look)
      observer.observe(document.body, { childList: true })
    }
    return () => { clearInterval(timer); observer?.disconnect() }
  }, [watching])
  return watching && open
}

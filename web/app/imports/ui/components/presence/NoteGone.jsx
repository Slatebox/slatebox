// The line on a note somebody else deleted while this person writes in it (api/client/noteGone.js): who did, Keep mine and Let it
// go. It lies beside the note, never over the words, and pressing it leaves the field its focus.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Portal from '@mui/material/Portal'
import Paper from '@mui/material/Paper'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Snackbar from '@mui/material/Snackbar'
import { followGone } from '../../../api/client/noteGone'

const GAP = 10, EDGE = 12, HEADER = 72
const AWAY = 5000 // ms without the server; a shorter gap decides nothing
/** Where the line goes: above the note while there is room, or under it; inside the window as a keyboard leaves it. */
export function beside(note, line, view) {
  const left = Math.max(EDGE, Math.min(note.left + note.width / 2 - line.width / 2, view.width - line.width - EDGE))
  const above = note.top - line.height - GAP, under = note.bottom + GAP
  const top = above >= HEADER || under + line.height > view.height - EDGE ? Math.max(EDGE, above) : under
  return { left, top }
}

export default function NoteGone({ slate }) {
  const [gone, setGone] = React.useState(null) // { id, who, copyOnly }
  const [said, setSaid] = React.useState(null) // { copied } or { words }: what became of them
  const [place, setPlace] = React.useState(null)
  const line = React.useRef(null)
  const follow = React.useRef(null)
  React.useEffect(() => {
    if (!slate?.v2) return undefined
    follow.current = followGone({ slate, changed: setGone })
    slate.noteGone = slate.v2.noteGone = follow.current // eslint-disable-line no-param-reassign
    return () => { follow.current?.stop(); follow.current = null; delete slate.noteGone; delete slate.v2.noteGone; setGone(null) } // eslint-disable-line no-param-reassign
  }, [slate])
  // (the slate can be moved with the field open: the line goes along)
  React.useLayoutEffect(() => {
    if (!gone) { setPlace(null); return undefined }
    const look = () => {
      const note = slate.v2.element?.querySelector(`[data-node-id="${CSS.escape(gone.id)}"]`)?.getBoundingClientRect()
      const own = line.current?.getBoundingClientRect()
      if (!note || !own) return
      const at = beside(note, own, { width: window.innerWidth, height: window.visualViewport?.height ?? window.innerHeight })
      setPlace((was) => (was?.left === at.left && was.top === at.top ? was : at))
    }
    look()
    const timer = setInterval(look, 150)
    return () => clearInterval(timer)
  }, [gone, slate])

  // Offline, nobody can be asked for long (the page may be closed): the note is theirs again, and they go on writing in it.
  React.useEffect(() => {
    if (!gone || gone.copyOnly) return undefined
    let since = null
    const timer = setInterval(() => {
      if (Meteor.status().connected && navigator.onLine !== false) { since = null; return }
      since ??= Date.now()
      if (Date.now() - since >= AWAY) follow.current?.keep({ goOn: true })
    }, 1000)
    return () => clearInterval(timer)
  }, [gone])

  const letGo = async () => {
    const words = follow.current?.letGo()
    const text = await words
    try { await navigator.clipboard.writeText(text); setSaid({ copied: true }) } catch { setSaid({ words: text }) }
  }
  const press = (label, run, name, main) => <Button size="small" {...(main ? { variant: 'contained', disableElevation: true } : { color: 'inherit' })} onMouseDown={(event) => event.preventDefault()} onClick={run} sx={{ minHeight: 44, textTransform: 'none' }} data-note-gone={name}>{label}</Button>
  const who = gone?.who ? (gone.who.length > 40 ? `${gone.who.slice(0, 39).trimEnd()}…` : gone.who) : 'Someone' // eslint-disable-line no-nested-ternary
  return (
    <Portal>
      {gone && (
        <Paper ref={line} elevation={4} role="status" aria-live="polite" data-note-gone=""
          sx={{ position: 'fixed', left: Number(place?.left ?? 0), top: Number(place?.top ?? 0), visibility: place ? 'visible' : 'hidden', zIndex: 1300, width: 'min(340px, calc(100% - 24px))', p: 2, fontSize: 14 }}>
          <Box sx={{ overflowWrap: 'anywhere' }}>{who} deleted this note while you were writing.</Box>
          <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
            {gone.copyOnly ? press('Copy my words', letGo, 'let-go', true) : press('Keep mine', () => follow.current?.keep(), 'keep', true)}
            {!gone.copyOnly && press('Let it go', letGo, 'let-go')}
          </Box>
        </Paper>
      )}
      <Snackbar open={Boolean(said)} autoHideDuration={said?.words ? null : 5000} onClose={(_, reason) => { if (reason !== 'clickaway') setSaid(null) }}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        message={said?.words ? <>Your browser did not copy your words. Here they are:<Box sx={{ mt: 0.5, maxHeight: 160, overflow: 'auto', whiteSpace: 'pre-wrap', userSelect: 'text' }}>{said.words}</Box></> : 'Your words are copied.'}
        action={said?.words ? <Button color="inherit" size="small" onClick={() => setSaid(null)}>Close</Button> : null} />
    </Portal>
  )
}

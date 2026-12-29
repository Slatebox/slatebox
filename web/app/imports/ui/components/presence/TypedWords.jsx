// The words of a note whose text field was still open as the page went away (api/client/typedWords.js) are given back at the next
// open: put into the note without asking while it says what it said, with one quiet line and Undo; asked about when somebody has
// changed it since; and shown to be copied when there is no note for them any more. One line at a time, at the one bottom place.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Paper from '@mui/material/Paper'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { useBottomTurn } from '../../../api/client/bottom-popups.mjs'
import { fieldOpen, followTyping, giveBack, onceSaved, openWords, pagesTyping, takeBack, whatWaits } from '../../../api/client/typedWords'
import { roomJoined } from '../../../api/client/roomCheck.mjs'

const SHOWN_MS = 12000
const ROOM_MS = 6000 // a slate whose room does not answer: the words are given back all the same
const short = (words) => { const one = words.replace(/\s+/g, ' ').trim(); return one.length > 120 ? `${one.slice(0, 119).trimEnd()}…` : one }

// (their copy goes once the note is saved with them: a page that goes away before gives them back once more)
const settled = (words, slate, { noteId, text }) => { if (words) onceSaved({ slate, noteId, text, done: () => words.settle(noteId) }) }

export default function TypedWords({ slate, canEdit = false, phone = false }) {
  const [waits, setWaits] = React.useState([])
  const [busy, setBusy] = React.useState(false)
  const [here, setHere] = React.useState(null) // what this page keeps, one for as long as the slate is open
  const slateId = slate?.options?.id
  React.useEffect(() => {
    if (!slateId || !slate.v2) return undefined
    const words = openWords({ slateId, userId: Meteor.userId() })
    const typing = pagesTyping({ words, slateId })
    const stop = followTyping({ slate, words })
    setHere({ words, typing })
    return () => { stop(); typing.stop(); setHere(null) }
  }, [slate, slateId])
  React.useEffect(() => {
    if (!here) return undefined
    const { words, typing } = here
    let active = true
    const start = Date.now()
    // (what teammates did meanwhile is drawn first: the note is compared as it is now)
    const ready = () => !fieldOpen(slate) && (roomJoined(slate.collab ?? slate.v2?.collab) || Date.now() - start > ROOM_MS)
    const look = async () => {
      if (!active) return
      if (!ready()) { setTimeout(look, 250); return }
      const found = await whatWaits({ slate, words, typing, mayEdit: canEdit })
      if (!active || !found.length) return
      const back = [], ask = []
      for (const one of found) {
        const mine = one.now === 'back' || one.now === 'make'
        if (mine && await giveBack(slate, one)) { settled(words, slate, one); back.push(one) } else ask.push(mine ? { ...one, now: 'gone', stays: Boolean(slate.v2.getNode?.(one.noteId)) } : one)
      }
      if (active) setWaits([...(back.length ? [{ key: 'back', now: 'back', all: back }] : []), ...ask.map((one) => ({ ...one, key: one.noteId }))])
    }
    look()
    return () => { active = false }
  }, [here, slate, slateId, canEdit])

  const line = waits[0] ?? null
  const turn = useBottomTurn('typed', Boolean(line))
  const hovered = React.useRef(false)
  const next = React.useCallback(() => setWaits((was) => was.slice(1)), [])
  const letGo = () => { if (line.now !== 'back') here?.words.settle(line.noteId); next() }
  React.useEffect(() => {
    if (!line || !turn || line.now !== 'back') return undefined
    const timer = setInterval(() => { if (!hovered.current) next() }, SHOWN_MS)
    return () => clearInterval(timer)
  }, [line, turn, next])
  if (!line || !turn) return null

  const undo = () => { for (const one of line.all) takeBack(slate, one); next() }
  const takeMine = async () => { setBusy(true); if (await giveBack(slate, line)) { settled(here?.words, slate, line); next() } setBusy(false) }
  const copy = async () => { try { await navigator.clipboard.writeText(line.text); letGo() } catch { /* the words stay in sight, to be copied by hand */ } }
  const press = (label, onClick, name) => <Button size="small" disabled={busy} onClick={onClick} sx={{ minHeight: 44, textTransform: 'none' }} data-typed={name}>{label}</Button>
  const place = { position: 'fixed', left: '50%', transform: 'translateX(-50%)', zIndex: 1300, ...(phone ? { top: 12 } : { bottom: 76 }) }
  const said = { overflowWrap: 'anywhere', mt: 0.5, color: 'text.secondary' }
  return (
    <Paper elevation={3} role="status" aria-live="polite" data-typed-words={line.now}
      onMouseEnter={() => { hovered.current = true }} onMouseLeave={() => { hovered.current = false }}
      onFocus={() => { hovered.current = true }} onBlur={() => { hovered.current = false }}
      sx={{ ...place, width: 'min(460px, calc(100% - 24px))', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto auto', alignItems: 'center', columnGap: 0.5, pl: 2, pr: 0.5, py: 0.5, fontSize: 14 }}>
      {line.now === 'back' && <>
        <Box sx={{ py: 0.75 }}>The words you were typing are back.</Box>
        {press('Undo', undo, 'undo')}
      </>}
      {line.now === 'choose' && <Box sx={{ py: 1, gridColumn: 'span 2' }}>
        Someone changed the note you were typing in.
        <Box sx={said}>Theirs: “{short(line.theirs)}”</Box>
        <Box sx={said}>Yours: “{short(line.text)}”</Box>
        <Box sx={{ display: 'flex', gap: 1, mt: 0.5, ml: -1 }}>{press('Use mine', takeMine, 'mine')}{press('Keep theirs', letGo, 'theirs')}</Box>
      </Box>}
      {line.now === 'gone' && <Box sx={{ py: 1, gridColumn: 'span 2' }}>
        {!canEdit ? 'You can no longer change this slate. The words you were typing:'
          : line.stays ? 'The note you were typing in can’t be changed now. Your words:' : 'The note you were typing in is gone. Your words:'}
        <Box sx={{ ...said, maxHeight: 160, overflow: 'auto', whiteSpace: 'pre-wrap' }}>{line.text}</Box>
        <Box sx={{ display: 'flex', mt: 0.5, ml: -1 }}>{press('Copy', copy, 'copy')}</Box>
      </Box>}
      <IconButton aria-label="Close" sx={{ width: 44, height: 44, ...(line.now !== 'back' && { alignSelf: 'start' }) }} onClick={line.now === 'choose' ? next : letGo}><CloseIcon fontSize="small" /></IconButton>
    </Paper>
  )
}

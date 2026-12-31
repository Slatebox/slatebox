// "Find a picture of a lighthouse" in Ask Slatebox (chat-intents/pictures.mjs): public domain and CC0
// pictures, from pictures.search. A press adds one with slates.addPicture, which copies it into this server and keeps its credit and
// license on the note: the two actions an agent calls on the API. Loaded when asked for.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import InputBase from '@mui/material/InputBase'
import Typography from '@mui/material/Typography'
import PayNotice from '../PayNotice'
import { CARD } from '../../../api/common/card-tokens.mjs'
import { expectOwnRuns, openCanvas } from '../../../api/client/ownRuns.mjs'
import { callAction, sayError } from './connect-shared'
import { newestTop } from '../../common/newestTurn.mjs'
import { nothingOn, showAdded } from '../../common/showAdded.mjs'
import { NOTE_CREDIT_LINE, lookedFor, nothingFound, OPEN_PICTURES_LINE, READ_OUT, foundLine, withMore } from '../../../api/common/picture-words.mjs'

const NOTHING = { pictures: [], more: false, page: 0, q: '', notice: '' }

// onReply(words): the words above the card, once a search has an answer: what was looked for or, where it was refused, only why.
export default function PicturesCard({ intent, shareId, onSettled, onReply = null }) {
  const asked = typeof intent?.args?.query === 'string' ? intent.args.query : ''
  // into a photo that is there, or a place for one on a page of a design
  const note = typeof intent?.args?.note === 'string' ? intent.args.note : null
  const [words, setWords] = useState(asked)
  const [found, setFound] = useState(NOTHING)
  const [busy, setBusy] = useState('')
  const [said, setSaid] = useState('')
  const [refused, setRefused] = useState(null)
  // the search was refused or failed, and the words above the card say why: the card does not say it again
  const [above, setAbove] = useState(false)
  const live = useRef(true)

  const fail = (error, retry) => {
    if (!live.current) return
    if (error?.details?.pay) setRefused({ refusal: { error: error.error, reason: error.reason, details: error.details }, retry })
    else setSaid(sayError(error))
  }
  const search = async (q, page = 0) => {
    if (!q || busy) return
    setBusy('search')
    setSaid('')
    setRefused(null)
    setAbove(false)
    try {
      const out = await callAction('pictures.search', { q, page, shareId, previews: true })
      if (!live.current) return
      const pictures = out.pictures.filter((picture) => picture.preview)
      setFound((was) => ({ pictures: page ? withMore(was.pictures, pictures) : pictures, more: out.more, page, q, notice: out.notice || '' }))
      if (!page && !pictures.length) setSaid(nothingFound(q))
      if (!page) onReply?.(lookedFor(q))
    } catch (error) {
      // what another word found is no answer to this one
      if (!page && live.current) setFound({ pictures: [], more: false, page: 0, q })
      if (!page && live.current && onReply) { onReply(sayError(error)); setAbove(true) }
      fail(error, () => search(q, page))
    } finally { if (live.current) setBusy('') }
  }
  useEffect(() => {
    live.current = true
    if (asked) search(asked)
    return () => { live.current = false }
  }, [])

  // The conversation scrolled to this turn before its pictures came: on a phone they were all below what is in sight. So was the line that
  // says why there are none.
  const choices = useRef(null)
  const none = !found.pictures.length
  useLayoutEffect(() => {
    const history = !found.page && choices.current?.closest('[data-conversation-history="bottom"]')
    if (history) history.scrollTop = newestTop(history) ?? history.scrollHeight
  }, [found, none && said])

  const add = async (picture) => {
    if (busy) return
    setBusy(picture.id)
    setSaid('')
    setRefused(null)
    try {
      // This person's own step on the canvas they have open, so their Undo takes it off again.
      const slate = openCanvas(shareId)
      const alone = nothingOn(slate)
      const out = await expectOwnRuns(slate, callAction('slates.addPicture', { shareId, pictureId: picture.id, ...(note && { noteId: note }) }), (added) => added?.revision)
      if (!note) showAdded(slate, out.nodeId, { alone }).catch(() => {})
      onSettled?.(`${out.message} ${note ? 'It is in its place on the page.' : alone ? 'It is in the middle of your slate.' : 'It is beside your notes.'}`)
    } catch (error) { fail(error, () => add(picture)) } finally { if (live.current) setBusy('') }
  }

  return (
    <Box component="section" aria-label="Find a picture" data-chat-card="pictures"
      sx={{ mt: 0.5, p: `${CARD.padDense}px`, border: '1px solid', borderColor: 'divider', borderRadius: `${CARD.radius}px`, bgcolor: 'background.paper', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: `${CARD.gap}px`, maxWidth: CARD.maxWidth }}>
      <Box component="form" onSubmit={(event) => { event.preventDefault(); search(words.trim()) }} sx={{ display: 'flex', gap: 1 }}>
        <InputBase type="search" value={words} onChange={(event) => setWords(event.target.value)} placeholder="Such as lighthouse"
          inputProps={{ 'aria-label': 'What the picture shows', maxLength: 120, 'data-pictures-words': '' }}
          sx={{ flex: 1, fontSize: 14, px: 1, py: 0.25, border: 1, borderColor: 'divider', borderRadius: '8px' }} />
        <Button size="small" type="submit" variant="outlined" disabled={Boolean(busy) || !words.trim()}>{busy === 'search' ? 'Searching…' : 'Search'}</Button>
      </Box>
      {found.pictures.length > 0 && (
        <Box ref={choices} data-turn-choices="" role="group" aria-label="Pictures found" aria-busy={Boolean(busy)} sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: `${CARD.gap}px` }}>
          {found.pictures.map((picture) => (
            <ButtonBase key={picture.id} data-picture-id={picture.id} aria-disabled={Boolean(busy) || undefined} onClick={() => add(picture)}
              aria-label={`Add ${picture.title}, ${picture.credit?.source}, ${picture.credit?.license}`} title={`${picture.title} (${picture.credit?.source}, ${picture.credit?.license})`}
              sx={{ borderRadius: '8px', overflow: 'hidden', aspectRatio: '1', bgcolor: 'action.hover', opacity: busy && busy !== picture.id ? 0.5 : 1, cursor: busy ? 'default' : 'pointer', '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' } }}>
              <img src={picture.preview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </ButtonBase>
          ))}
        </Box>
      )}
      <Box component="span" role="status" data-pictures-count="" sx={READ_OUT}>{found.pictures.length > 0 && busy !== 'search' ? foundLine(found.pictures.length) : ''}</Box>
      {busy && busy !== 'search' && <Typography variant="body2" color="text.secondary" role="status">Adding the picture…</Typography>}
      {said && !above && <Typography variant="body2" color="text.secondary" role="status" data-pictures-said="" {...(none && { ref: choices, 'data-turn-choices': '' })}>{said}</Typography>}
      {refused && <PayNotice refusal={refused.refusal} from="pictures" retry={refused.retry} inline said={above} />}
      {!above && !(refused && none) && (!none || found.notice) && <Typography variant="caption" color="text.secondary" data-pictures-line="">{[!none && 'Press one to add it.', !none && found.pictures.every((picture) => picture.credit?.license) && `${OPEN_PICTURES_LINE} ${NOTE_CREDIT_LINE}`, found.notice].filter(Boolean).join(' ')}</Typography>}
      {found.more && <Box><Button size="small" aria-disabled={Boolean(busy) || undefined} onClick={() => search(found.q, found.page + 1)}>More pictures</Button></Box>}
    </Box>
  )
}

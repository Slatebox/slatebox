// Photos people add through a link, without an account (server/photos/links.mjs): the slate's side, in Ask Slatebox
// (chat-cards/PhotosCard.jsx) and in the slate menu (Photos by link). The link to send, the photos waiting, Put on the
// slate, Remove, and Stop. Every button is an action an agent has too (server/actions/photo-links.mjs). Off by default.
import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import { CARD } from '../../../api/common/card-tokens.mjs'
import { expectOwnRuns, openCanvas } from '../../../api/client/ownRuns.mjs'
import { callAction, sayError } from '../chat-cards/connect-shared'

const AT_ONCE = 30
const day = (value) => new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
const count = (n) => `${n} ${n === 1 ? 'photo' : 'photos'}`

export default function LinkPhotos({ shareId, onSettled }) {
  const [held, setHeld] = useState(null)
  const [chosen, setChosen] = useState(() => new Set())
  const [busy, setBusy] = useState('read')
  const [said, setSaid] = useState('')
  const [asking, setAsking] = useState(false)
  const live = useRef(true)

  const act = async (what, action, args = {}) => {
    setBusy(what)
    setSaid('')
    setAsking(false)
    try {
      const asked = callAction(action, { shareId, ...args })
      // Putting them on the slate is this person's own step on the canvas they have open, so their Undo takes them off again.
      const out = await (what === 'place' ? expectOwnRuns(openCanvas(shareId), asked, (placed) => placed?.revision) : asked)
      if (!live.current) return null
      if (out.photos) setHeld(out)
      return out
    } catch (error) {
      if (live.current) setSaid(sayError(error))
      return null
    } finally { if (live.current) setBusy('') }
  }
  useEffect(() => {
    live.current = true
    act('read', 'photoLinks.get')
    return () => { live.current = false }
  }, [shareId])

  const link = held?.link
  const photos = held?.photos ?? []
  const picked = photos.filter((photo) => chosen.has(photo.id))
  const these = (picked.length ? picked : photos).slice(0, AT_ONCE)
  const toggle = (id) => setChosen((was) => { const next = new Set(was); if (!next.delete(id)) next.add(id); return next })
  const start = async () => { if (await act('start', 'photoLinks.start')) setSaid('Send this link to the people whose photos you want.') }
  const copy = () => navigator.clipboard.writeText(link.url).then(() => setSaid('Link copied.'), () => setSaid('The link could not be copied. Select it and copy it yourself.'))
  const place = async () => {
    const out = await act('place', 'photoLinks.place', { photoIds: these.map((photo) => photo.id) })
    if (!out) return
    const line = `Added ${count(these.length)}, beside your notes.`
    setChosen(new Set())
    await act('read', 'photoLinks.get')
    if (live.current) setSaid(line)
    onSettled?.(line)
  }
  const remove = async () => {
    const out = await act('remove', 'photoLinks.remove', { photoIds: these.map((photo) => photo.id) })
    if (!out) return
    setChosen(new Set())
    await act('read', 'photoLinks.get')
    if (live.current) setSaid(`Removed ${count(out.removed)}. Their files are deleted.`)
  }

  const button = { minHeight: 44 }
  return (
    <Box component="section" aria-label="Photos by link" data-link-photos="" sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: `${CARD.gap}px` }}>
      {link?.on ? (
        <>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <Box component="input" readOnly value={link.url} aria-label="Link to send" onFocus={(event) => event.target.select()}
              sx={{ flex: 1, minWidth: 0, minHeight: 44, boxSizing: 'border-box', fontSize: 14, px: 1, border: 1, borderColor: 'divider', borderRadius: '8px', bgcolor: 'transparent', color: 'inherit' }} />
            <Button variant="outlined" sx={button} onClick={copy}>Copy</Button>
          </Box>
          <Typography variant="body2" color="text.secondary">Anyone with the link can add photos until {day(link.endsAt)}, without an account. They see this slate's name, not the slate. {count(link.added)} of {link.most} so far.</Typography>
        </>
      ) : held && (
        <Typography variant="body2" color="text.secondary">{link?.stoppedBy === 'reports'
          ? 'The link was stopped because several people reported it. Look at the photos below before you make a new one.'
          : link?.stoppedBy === 'access' ? 'The link stopped, because the person who made it can no longer edit this slate. Make a new link to go on.'
          : 'Make a link, and anyone who has it can add photos from their phone, without an account. The photos wait here until you put them on the slate.'}</Typography>
      )}
      {link?.on && link.reports > 0 && <Typography variant="body2" color="warning.main" data-link-reports="">{link.reports === 1 ? 'One person has' : `${link.reports} people have`} reported a problem with these photos.</Typography>}
      {photos.length > 0 && (
        <Box role="group" aria-label={`${count(photos.length)} waiting`} sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: `${CARD.gap}px`, maxHeight: 280, overflowY: 'auto', p: '2px' }}>
          {photos.map((photo, i) => (
            <ButtonBase key={photo.id} data-link-photo={photo.id} aria-pressed={chosen.has(photo.id)} aria-label={`Photo ${i + 1}${photo.from ? ` from ${photo.from}` : ''}`} onClick={() => toggle(photo.id)}
              sx={{ aspectRatio: '1', borderRadius: '8px', overflow: 'hidden', bgcolor: 'action.hover', outline: chosen.has(photo.id) ? '3px solid' : 'none', outlineColor: 'primary.main', '&:focus-visible': { outline: '2px dashed', outlineColor: 'primary.main' } }}>
              <img src={photo.url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </ButtonBase>
          ))}
        </Box>
      )}
      {asking ? (
        <Box role="group" aria-label="Remove photos" sx={{ display: 'grid', gap: 1 }}>
          <Typography variant="body2">Remove {count(these.length)}? Their files are deleted and cannot be brought back.</Typography>
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button color="error" variant="outlined" sx={button} onClick={remove}>Remove</Button>
            <Button autoFocus sx={button} onClick={() => setAsking(false)}>Keep</Button>
          </Box>
        </Box>
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1 }}>
          {held && !link?.on && <Button variant="contained" sx={{ ...button, gridColumn: '1 / -1' }} disabled={Boolean(busy)} onClick={start}>Make a link</Button>}
          {photos.length > 0 && <Button variant="contained" sx={button} disabled={Boolean(busy)} onClick={place}>{busy === 'place' ? 'Adding…' : `Put ${these.length} on the slate`}</Button>}
          {photos.length > 0 && <Button variant="outlined" sx={button} disabled={Boolean(busy)} onClick={() => setAsking(true)}>Remove {these.length}</Button>}
          {link?.on && <Button variant="outlined" sx={button} disabled={Boolean(busy)} onClick={() => act('read', 'photoLinks.get')}>Refresh</Button>}
          {link?.on && <Button variant="outlined" sx={button} disabled={Boolean(busy)} onClick={() => act('stop', 'photoLinks.stop')}>Stop the link</Button>}
        </Box>
      )}
      <Typography role="status" variant="body2" data-link-said="">{busy === 'read' && !held ? 'Reading…' : said}</Typography>
    </Box>
  )
}

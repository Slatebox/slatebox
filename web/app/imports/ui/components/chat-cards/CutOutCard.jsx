// "Cut out the dog", "remove the background" in Ask Slatebox (chat-intents/cutout.mjs): the photo it is about, or the
// photos to choose from, and one button that opens the same card a photo note's More > Cut out opens
// (design/cutout/CutOutDialog.jsx). The cut-out is made in this browser; nothing changes until it is used there.
import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { pictureOnly } from '../../../api/common/design/cutout.mjs'
import { onCutOutHost, openCutOut, photosFor } from '../design/cutout/cutoutBus.mjs'

const SHOWN = 6

export default function CutOutCard({ what = '' }) {
  const [all, setPhotos] = useState(() => photosFor(what))
  const photos = all.slice(0, SHOWN)
  const [picked, setChosen] = useState(null)
  const chosen = picked ?? photos[0]?.id ?? null
  const [gone, setGone] = useState(false)
  // A chat drawn again as the page opens can come before the canvas: the photos are asked for once more when it is there.
  useEffect(() => {
    if (photos.length) return undefined
    const look = () => setPhotos(photosFor(what))
    look()
    return onCutOutHost(look)
  }, [photos.length === 0])
  const nameOf = (photo, i) => photo.photo?.alt || photo.text || `Photo ${i + 1}`
  return (
    <Box component="section" aria-label="Cut out a photo" data-chat-card="cut-out"
      sx={{ mt: 0.5, p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: '12px', bgcolor: 'background.paper', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1, maxWidth: 420 }}>
      {photos.length === 0 || gone
        ? <Typography variant="body2">There is no photo to cut out on this slate now. Add one, or select it, and ask again.</Typography>
        : (
          <>
            <Box role="radiogroup" aria-label="Which photo" sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 1 }}>
              {photos.map((photo, i) => (
                <Box key={photo.id} component="button" type="button" role="radio" aria-checked={chosen === photo.id} aria-label={nameOf(photo, i)} onClick={() => setChosen(photo.id)} data-cut-out-photo={photo.id}
                  sx={{ p: 0, height: 72, borderRadius: '8px', overflow: 'hidden', cursor: 'pointer', bgcolor: 'action.hover', border: '2px solid', borderColor: chosen === photo.id ? 'primary.main' : 'transparent' }}>
                  <img src={pictureOnly(photo.image)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                </Box>
              ))}
            </Box>
            {all.length > SHOWN && <Typography variant="body2" color="text.secondary">These are {SHOWN} of {all.length} photos. For another, select it on the slate and ask again.</Typography>}
            <Box><Button size="small" variant="contained" data-cut-out-open="" onClick={() => { if (!openCutOut(chosen, { what })) setGone(true) }}>Cut out</Button></Box>
          </>
        )}
    </Box>
  )
}

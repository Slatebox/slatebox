// "Add my photos" and "let guests add photos" in Ask Slatebox (chat-intents/photos.mjs). The first opens the picker the
// canvas's Photos button opens, so pasting, dropping and choosing all end in the same place; the second is the slate's
// photo link and the photos waiting (photos/LinkPhotos.jsx). Loaded when asked for.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { CARD } from '../../../api/common/card-tokens.mjs'
import { askForPhotos } from '../photos/photoBus'
import LinkPhotos from '../photos/LinkPhotos'

export default function PhotosCard({ intent, shareId, onSettled }) {
  const byLink = intent?.intent === 'photos.link'
  return (
    <Box component="section" aria-label={byLink ? 'Photos by link' : 'Add photos'} data-chat-card="photos"
      sx={{ mt: 0.5, p: `${CARD.padDense}px`, border: '1px solid', borderColor: 'divider', borderRadius: `${CARD.radius}px`, bgcolor: 'background.paper', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: `${CARD.gap}px`, maxWidth: CARD.maxWidth }}>
      {byLink ? <LinkPhotos shareId={shareId} onSettled={onSettled} /> : (
        <>
          <Typography variant="body2">Choose up to 30 photos of 8 MB each. You can also paste one, or drop them on the canvas.</Typography>
          <Button variant="contained" sx={{ minHeight: 44, justifySelf: 'start' }} data-choose-photos="" onClick={() => askForPhotos()}>Choose photos</Button>
        </>
      )}
    </Box>
  )
}

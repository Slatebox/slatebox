// While a file's photos take long to come (exportPictures.mjs wait): how many are in, and Cancel. For the cards that make
// files in the page: Ask Slatebox's Download card and Export's infographic card (the Export dialog has its own line).
import React, { useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'

/** → { waiting, coming }: waiting() for each file, what slatePictures takes as wait; coming, the props of <PhotosComing>. */
export function usePhotoWait() {
  const [photos, setPhotos] = useState(null)
  const canceling = useRef(null)
  const waiting = () => {
    canceling.current = new AbortController()
    return { signal: canceling.current.signal, onWait: setPhotos }
  }
  return { waiting, coming: { photos, onCancel: () => canceling.current?.abort() } }
}

export default function PhotosComing({ photos, onCancel }) {
  if (!photos) return null
  return (
    <Box data-photos-coming="" sx={{ display: 'flex', alignItems: 'center', columnGap: 1 }}>
      <Typography variant="body2" role="status">Still fetching photos: {photos.got} of {photos.of}.</Typography>
      <Button size="small" onClick={onCancel} data-photos-cancel="">Cancel</Button>
    </Box>
  )
}

import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import { emptyPlaces, emptyPlacesWords } from '../../../api/common/design/empty-place.mjs'
import { calmMotion, focusNote } from '../../common/note-focus.mjs'

/**
 * Before pages with a photo place that is still empty are downloaded: said once for each press, and nothing is held back.
 * → { ask(pages, go): go now, or once the person says so; line: what stands in the button's place while it asks, or null }. alone: the design has one page.
 */
export function useEmptyPhotoLine(slate, { alone = false, verb = 'Download' } = {}) {
  const [asked, setAsked] = React.useState(null) // { places, go, verb }
  const ask = (pages, go, called = verb) => { const places = emptyPlaces(pages); if (places.length) setAsked({ places, go, verb: called }); else go() }
  const small = { minHeight: 36, borderRadius: 5, textTransform: 'none' }
  const line = asked && <Box role="alert" data-empty-photo="download" sx={{ display: 'grid', gap: 1, fontSize: 13, lineHeight: 1.45 }}>
    <span>{emptyPlacesWords(asked.places, { alone })} The file has a plain area there.</span>
    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
      <Button variant="outlined" sx={small} onClick={() => { const [{ id }] = asked.places; setAsked(null); focusNote(slate?.v2 ?? slate, id, { reduced: calmMotion() }) }} data-empty-photo-go="">Go to it</Button>
      <Button variant="contained" disableElevation sx={small} onClick={() => { const { go } = asked; setAsked(null); go() }} data-empty-photo-anyway="">{asked.verb} anyway</Button>
    </Box>
  </Box>
  return { ask, line, forget: () => setAsked(null) }
}

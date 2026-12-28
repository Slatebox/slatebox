// The infographic picker (docs/infographics-contract.md §7): the three variants drawn live side by side
// (one column on a phone), each with Use this one, then the fact-sheet card; "More like B, but
// warmer" sends the person's words back to the agent (infographics.update through the caller's
// onMoreLike); the frame preset switch re-lays the variants for a portrait post, widescreen, A4 or
// a story. Picking lands the variant as an agent edit the person keeps or discards. Mounted by
// InfographicLooks.jsx (the conversation's Compare looks); without onMoreLike the "More like" row is left out.
//   variants: [{ styleId, layout, operations | slate, why? }] (compileVariants' answer)
//   content: the content (its facts for the card)
//   frame: the preset id; onFrame(id); onPick(index); onMoreLike({ basedOn, request }); onApprove(factId)
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import FactSheetCard from './FactSheetCard.jsx'
import VariantPreview from './VariantPreview.jsx'
import { allClear, factRows, frameChoices, letterOf, MORE_LIKE_MAX, moreLike, variantsShown, variantTitle } from './picker-model.mjs'

export default function VariantPicker({ variants, content, frame = 'portrait', onFrame, onPick, onMoreLike, onApprove, busy = false, pickId = 'picker' }) {
  const shown = variantsShown(variants)
  const frames = frameChoices()
  const ratio = (frames.find((f) => f.id === frame) || frames[0]).ratio
  const [likeIndex, setLikeIndex] = useState(1)
  const [words, setWords] = useState('')
  const clear = allClear(factRows(content))
  const ask = () => {
    const request = moreLike(shown, likeIndex, words)
    if (!request) return
    onMoreLike?.(request)
    setWords('')
  }
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="body2" id={`${pickId}-frame`} sx={{ fontWeight: 600 }}>Page</Typography>
        <ToggleButtonGroup size="small" exclusive value={frame} onChange={(_, id) => id && onFrame?.(id)} aria-labelledby={`${pickId}-frame`}>
          {frames.map((f) => <ToggleButton key={f.id} value={f.id} disabled={busy}>{f.label}</ToggleButton>)}
        </ToggleButtonGroup>
      </Box>
      {!clear && <Typography variant="body2" color="warning.main">Some numbers have no source. Under the looks, choose Use it for each one, or edit the content. Then pick a look.</Typography>}
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: `repeat(${Math.max(1, shown.length)}, minmax(0, 1fr))` } }}>
        {shown.map((variant, index) => (
          <Box key={`${variant.styleId}-${variant.layout}-${index}`} component="figure" sx={{ m: 0, display: 'grid', gap: 1 }}>
            <VariantPreview variant={variant} previewId={`${pickId}-${index}`} label={variantTitle(variant, index)} ratio={ratio} />
            <Box component="figcaption" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
              <Box>
                <Typography variant="subtitle2" component="span">{variantTitle(variant, index)}</Typography>
                {variant.why && <Typography variant="caption" color="text.secondary" component="p" sx={{ m: 0 }}>{variant.why}</Typography>}
              </Box>
              <Button variant="contained" size="small" disabled={busy || !clear} onClick={() => onPick?.(index)} aria-label={`Use ${letterOf(index)}`} data-use-look={letterOf(index)}>
                Use this one
              </Button>
            </Box>
          </Box>
        ))}
      </Box>
      <FactSheetCard content={content} onApprove={onApprove} busy={busy} />
      {shown.length > 0 && onMoreLike && (
        <Box component="form" onSubmit={(e) => { e.preventDefault(); ask() }} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Typography variant="body2" component="span">More like</Typography>
          <ToggleButtonGroup size="small" exclusive value={likeIndex} onChange={(_, i) => i !== null && setLikeIndex(i)} aria-label="The variant to start from">
            {shown.map((_, index) => <ToggleButton key={index} value={index}>{letterOf(index)}</ToggleButton>)}
          </ToggleButtonGroup>
          <Typography variant="body2" component="span">but</Typography>
          <TextField size="small" value={words} onChange={(e) => setWords(e.target.value)} placeholder="warmer" inputProps={{ maxLength: MORE_LIKE_MAX, 'aria-label': 'What to change' }} sx={{ flex: '1 1 200px' }} />
          <Button type="submit" variant="outlined" size="small" disabled={busy || !words.trim()}>Try again</Button>
        </Box>
      )}
    </Box>
  )
}

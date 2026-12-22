// The end of a library item's page: "Keep going" (nextSteps.mjs). The items that go deeper on the same topic as
// cards, each its kind and title, and "Make your own" where the item is something a person can ask the agent for.
// A smart component or a slate with no list of its own: a few others of its kind, read once its page is up. Their cards'
// room is kept while they are read, so nothing under them moves.
import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined'
import { Link as RouterLink } from '../../router'
import libraryApi from '../../../api/client/library'
import { NEXT_COUNT, NEXT_KIND_LABELS, NEXT_WORDS, makeYourOwnFor, moreLikeThis, moreQueryFor, nextStepsFor, offersMore } from './nextSteps.mjs'

const cardSx = {
  display: 'flex', flexDirection: 'column', gap: 0.5, p: 2, minHeight: 96, borderRadius: 2, border: 1, borderColor: 'divider',
  color: 'text.primary', textDecoration: 'none', bgcolor: 'background.paper',
  transition: 'border-color 120ms, box-shadow 120ms',
  '&:hover, &:focus-visible': { borderColor: 'primary.main', boxShadow: 2 },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
}

export default function LibraryNextSteps({ item }) {
  const more = offersMore(item)
  const [found, setFound] = useState(null)
  useEffect(() => {
    setFound(null)
    if (!more) return undefined
    let gone = false
    libraryApi.list(moreQueryFor(item)).then((answer) => answer?.items || [], () => []).then((items) => { if (!gone) setFound(moreLikeThis(item, items)) })
    return () => { gone = true }
  }, [item?.id, more])
  const steps = more
    ? (found || []).map((entry) => ({ key: entry.slug, label: NEXT_KIND_LABELS[entry.kind], title: entry.title, to: `/library/${encodeURIComponent(entry.slug)}` }))
    : nextStepsFor(item)
  const reading = more && !found
  const make = makeYourOwnFor(item)
  if (!steps.length && !make && !reading) return null
  return (
    <Box component="section" aria-labelledby="next-heading" sx={{ mt: { xs: 4, md: 5 }, pt: 3, borderTop: 1, borderColor: 'divider' }} data-library-next="">
      <Typography id="next-heading" variant="h6" component="h2" sx={{ mb: 0.5 }}>{NEXT_WORDS.heading}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{more ? NEXT_WORDS.more : NEXT_WORDS.lead}</Typography>
      {(steps.length > 0 || reading) && (
        <Box component="ul" aria-busy={reading || undefined} sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' } }}>
          {reading && Array.from({ length: NEXT_COUNT }, (_, i) => <Box component="li" key={i} aria-hidden sx={{ minHeight: cardSx.minHeight }} />)}
          {steps.map((step) => (
            <li key={step.key}>
              {step.to ? (
                <Box component={RouterLink} to={step.to} sx={cardSx} data-library-next-item={step.key}>
                  <Typography variant="overline" color="text.secondary" sx={{ lineHeight: 1.4 }}>{step.label}</Typography>
                  <Typography fontWeight={600} sx={{ flex: 1 }}>{step.title}</Typography>
                  <ArrowForwardIcon fontSize="small" aria-hidden sx={{ alignSelf: 'flex-end', color: 'primary.main' }} />
                </Box>
              ) : (
                <Box component="a" href={step.href} target="_blank" rel="noopener" sx={cardSx} data-library-next-item={step.key}>
                  <Typography variant="overline" color="text.secondary" sx={{ lineHeight: 1.4 }}>{step.label}</Typography>
                  <Typography fontWeight={600} sx={{ flex: 1 }}>{step.title}</Typography>
                  <OpenInNewIcon fontSize="small" aria-label="Opens in a new tab" sx={{ alignSelf: 'flex-end', color: 'primary.main' }} />
                </Box>
              )}
            </li>
          ))}
        </Box>
      )}
      {make && (
        <Box sx={{ mt: 2.5, display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
          <Button variant="outlined" component={RouterLink} to={make.to} startIcon={<AutoAwesomeOutlinedIcon aria-hidden />} sx={{ minHeight: 44 }} data-library-make-own="">{make.label}</Button>
          <Typography variant="body2" color="text.secondary">{make.note}</Typography>
        </Box>
      )}
    </Box>
  )
}

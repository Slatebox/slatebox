// The end of a library item's page: "Keep going" (nextSteps.mjs). The items that go deeper on the same topic as
// cards, each its kind and title, and "Make your own" where the item is something a person can ask the agent for.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined'
import { Link as RouterLink } from '../../router'
import { NEXT_WORDS, makeYourOwnFor, nextStepsFor } from './nextSteps.mjs'

const cardSx = {
  display: 'flex', flexDirection: 'column', gap: 0.5, p: 2, minHeight: 96, borderRadius: 2, border: 1, borderColor: 'divider',
  color: 'text.primary', textDecoration: 'none', bgcolor: 'background.paper',
  transition: 'border-color 120ms, box-shadow 120ms',
  '&:hover, &:focus-visible': { borderColor: 'primary.main', boxShadow: 2 },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
}

export default function LibraryNextSteps({ item }) {
  const steps = nextStepsFor(item)
  const make = makeYourOwnFor(item)
  if (!steps.length && !make) return null
  return (
    <Box component="section" aria-labelledby="next-heading" sx={{ mt: { xs: 4, md: 5 }, pt: 3, borderTop: 1, borderColor: 'divider' }} data-library-next="">
      <Typography id="next-heading" variant="h6" component="h2" sx={{ mb: 0.5 }}>{NEXT_WORDS.heading}</Typography>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mb: 2
        }}>{NEXT_WORDS.lead}</Typography>
      {steps.length > 0 && (
        <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' } }}>
          {steps.map((step) => (
            <li key={step.key}>
              {step.to ? (
                <Box component={RouterLink} to={step.to} sx={cardSx} data-library-next-item={step.key}>
                  <Typography
                    variant="overline"
                    sx={{
                      color: "text.secondary",
                      lineHeight: 1.4
                    }}>{step.label}</Typography>
                  <Typography
                    sx={{
                      fontWeight: 600,
                      flex: 1
                    }}>{step.title}</Typography>
                  <ArrowForwardIcon fontSize="small" aria-hidden sx={{ alignSelf: 'flex-end', color: 'primary.main' }} />
                </Box>
              ) : (
                <Box component="a" href={step.href} target="_blank" rel="noopener" sx={cardSx} data-library-next-item={step.key}>
                  <Typography
                    variant="overline"
                    sx={{
                      color: "text.secondary",
                      lineHeight: 1.4
                    }}>{step.label}</Typography>
                  <Typography
                    sx={{
                      fontWeight: 600,
                      flex: 1
                    }}>{step.title}</Typography>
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
          <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>{make.note}</Typography>
        </Box>
      )}
    </Box>
  );
}

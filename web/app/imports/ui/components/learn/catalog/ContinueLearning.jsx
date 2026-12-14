import React from 'react'
import { Link as RouterLink } from '../../../router'
import Card from '@mui/material/Card'
import CardActionArea from '@mui/material/CardActionArea'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import LinearProgress from '@mui/material/LinearProgress'
import { paletteGradient, safePalette } from '../coursePage/courseTheme.mjs'
import Shelf from './Shelf'
import { continueHref, continueLine } from './catalogCopy.mjs'

/** One course of yours: how far you are and where you left off (the course slate's stop), or the recall that is due. */
function ContinueCard({ entry }) {
  const p = safePalette(entry.course.palette)
  const due = Boolean(entry.recall?.due)
  return (
    <Card variant="outlined" component="article" data-course-continue={entry.course.slug} sx={{ width: 300, flexShrink: 0, overflow: 'hidden', borderRadius: 2 }}>
      <CardActionArea component={RouterLink} to={continueHref(entry)} sx={{ display: 'flex', alignItems: 'stretch' }}>
        <Box aria-hidden="true" sx={{ width: 64, flexShrink: 0, background: paletteGradient(p, 160) }} />
        <Box sx={{ p: 1.5, flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
          <Typography variant="subtitle2" component="h3" sx={{ lineHeight: 1.3 }} noWrap>{entry.course.title}</Typography>
          {entry.place?.text && <Typography variant="caption" noWrap data-course-continue-place="" sx={{
            color: "text.secondary"
          }}>{entry.place.text}</Typography>}
          <Typography variant="caption" color={due ? 'primary' : 'text.secondary'} sx={{ fontWeight: due ? 700 : 400 }} data-course-continue-line="">{continueLine(entry)}</Typography>
          {!entry.finished && <LinearProgress variant="determinate" value={entry.percent} aria-label={`${entry.percent}% done`} sx={{ mt: 0.5, borderRadius: 2 }} />}
        </Box>
      </CardActionArea>
    </Card>
  );
}

/** Continue learning: your courses, a recall that is due first. Shown only to someone with a course to come back to. */
export default function ContinueLearning({ entries = [] }) {
  if (!entries.length) return null
  return (
    <Shelf id="continue" title="Continue learning" line={entries.some((entry) => entry.recall) ? 'Pick up where you left off, or take a quick recall of what you learned.' : 'Pick up where you left off.'}>
      {entries.map((entry) => <Box role="listitem" key={entry.course.id}><ContinueCard entry={entry} /></Box>)}
    </Shelf>
  )
}

import React from 'react'
import PropTypes from 'prop-types'
import { Link as RouterLink } from 'react-router-dom'
import Card from '@mui/material/Card'
import CardActionArea from '@mui/material/CardActionArea'
import CardContent from '@mui/material/CardContent'
import Typography from '@mui/material/Typography'
import Stack from '@mui/material/Stack'
import Chip from '@mui/material/Chip'
import Box from '@mui/material/Box'
import ScheduleIcon from '@mui/icons-material/Schedule'
import BoltIcon from '@mui/icons-material/Bolt'
import WebhookIcon from '@mui/icons-material/Webhook'
import AutorenewIcon from '@mui/icons-material/Autorenew'
import { categoryLabel } from '../../../../api/common/library-model.mjs'
import VendorLogo from '../../VendorLogo.jsx'
import LibraryStill from './LibraryStill'
import { authorLine, KIND_NAMES, previewLabel, provenanceLine, recipeFace, recipeTrigger, usesLine } from './galleryCopy.mjs'

const TRIGGER_ICONS = { schedule: ScheduleIcon, vendor: BoltIcon, inbound: WebhookIcon }

/** A recipe's face: when it runs (its icon), and what it reads, keeps and posts, in one line. */
export function RecipeFace({ item, height = 168 }) {
  const Icon = TRIGGER_ICONS[item?.preview?.trigger] || AutorenewIcon
  return (
    <Box role="img" aria-label={previewLabel(item)} data-recipe-face="" sx={{ height, display: 'grid', alignContent: 'center', gap: 1, px: 2.5, bgcolor: 'action.hover' }}>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}><Icon fontSize="small" aria-hidden /><Typography variant="body2" fontWeight={650}>{recipeTrigger(item)}</Typography></Box>
      <Typography variant="body2">{recipeFace(item)}</Typography>
      {Boolean(item?.preview?.integrations?.length) && (
        <Box sx={{ display: 'flex', gap: 0.75 }} data-recipe-vendors="">
          {item.preview.integrations.map((v) => <VendorLogo key={v} vendor={v} size={26} mark={15} radius="7px" decorative />)}
        </Box>
      )}
    </Box>
  )
}
RecipeFace.propTypes = { item: PropTypes.object.isRequired, height: PropTypes.oneOfType([PropTypes.number, PropTypes.object]) }

/** One item in the gallery: its picture, kind and category, title, summary, who made it, where it came from, and how much it is used. */
export default function LibraryCard({ item }) {
  const from = provenanceLine(item)
  const uses = usesLine(item)
  return (
    <Card variant="outlined" component="article" data-library-card={item.slug} sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <CardActionArea component={RouterLink} to={`/library/${item.slug}`} sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}>
        {item.kind === 'recipe' ? <RecipeFace item={item} /> : <LibraryStill itemId={item.id} title={item.title} label={previewLabel(item)} height={168} />}
        <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 0.75, p: 2 }}>
          <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
            <Chip size="small" label={KIND_NAMES[item.kind]} />
            {item.category && <Chip size="small" variant="outlined" label={categoryLabel(item.category)} />}
          </Stack>
          <Typography variant="h6" component="h3" sx={{ fontSize: '1.05rem', lineHeight: 1.3 }}>{item.title}</Typography>
          <Typography variant="body2" color="text.secondary">{item.summary}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ mt: 'auto', pt: 0.5 }}>
            {authorLine(item)}
            {from && <><br />{from.text} {from.title}</>}
            {uses && <><br />{uses}</>}
          </Typography>
        </CardContent>
      </CardActionArea>
    </Card>
  )
}

LibraryCard.propTypes = { item: PropTypes.object.isRequired }

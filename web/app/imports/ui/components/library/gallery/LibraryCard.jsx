import React from 'react'
import { Link as RouterLink } from '../../../router'
import Card from '@mui/material/Card'
import CardActionArea from '@mui/material/CardActionArea'
import CardContent from '@mui/material/CardContent'
import CardActions from '@mui/material/CardActions'
import { CARD } from '../../../../api/common/card-tokens.mjs'
import Button from '@mui/material/Button'
import LibraryAddOutlinedIcon from '@mui/icons-material/LibraryAddOutlined'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import SlideshowIcon from '@mui/icons-material/Slideshow'
import Typography from '@mui/material/Typography'
import Stack from '@mui/material/Stack'
import Chip from '@mui/material/Chip'
import Box from '@mui/material/Box'
import ScheduleIcon from '@mui/icons-material/Schedule'
import BoltIcon from '@mui/icons-material/Bolt'
import WebhookIcon from '@mui/icons-material/Webhook'
import AutorenewIcon from '@mui/icons-material/Autorenew'
import TouchAppIcon from '@mui/icons-material/TouchApp'
import { categoryLabel } from '../../../../api/common/library-model.mjs'
import VendorLogo from '../../VendorLogo.jsx'
import LibraryStill from './LibraryStill'
import { formatChip, kindNameOf } from '../librarySlateModel.mjs'
import { authorLine, KIND_NAMES, presentationBadge, previewLabel, provenanceLine, recipeFace, recipeTrigger, usesLine } from './galleryCopy.mjs'

// manual: a recipe run by hand never shows the cycle (repeat) icon
const TRIGGER_ICONS = { schedule: ScheduleIcon, vendor: BoltIcon, inbound: WebhookIcon, manual: TouchAppIcon }

/** A recipe's face: when it repeats (its icon and words), and what it reads, keeps and posts, in one line. */
export function RecipeFace({ item, height = 168 }) {
  const Icon = TRIGGER_ICONS[item?.preview?.trigger] || AutorenewIcon
  return (
    <Box role="img" aria-label={previewLabel(item)} data-recipe-face="" sx={{ height, display: 'grid', alignContent: 'center', gap: 1, px: 2.5, bgcolor: 'action.hover' }}>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}><Icon fontSize="small" aria-hidden /><Typography variant="body2" fontWeight={650} data-recipe-repeat="">{recipeTrigger(item)}</Typography></Box>
      <Typography variant="body2">{recipeFace(item)}</Typography>
      {Boolean(item?.preview?.integrations?.length) && (
        <Box sx={{ display: 'flex', gap: 0.75 }} data-recipe-vendors="">
          {item.preview.integrations.map((v) => <VendorLogo key={v} vendor={v} size={26} mark={15} radius="7px" decorative />)}
        </Box>
      )}
    </Box>
  )
}

/**
 * One item in the gallery: its picture, kind and category, title, summary, who made it, where it came from, and how much it is used.
 * onAddToProject: "Add to project", given only for a kind a project takes and to someone with a project they can add to.
 */
export default function LibraryCard({ item, onAddToProject = null }) {
  const from = provenanceLine(item)
  const uses = usesLine(item)
  // A slate (an infographic slate too) published with its presentation: a badge, and Play (outside the card's link: no link in a link).
  const deck = presentationBadge(item)
  return (
    <Card variant="outlined" component="article" data-library-card={item.slug} sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <CardActionArea component={RouterLink} to={`/library/${item.slug}`} sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}>
        {item.kind === 'recipe' ? <RecipeFace item={item} /> : <LibraryStill itemId={item.id} title={item.title} label={previewLabel(item)} height={168} />}
        <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 0.75, p: `${CARD.pad}px`, '&:last-child': { pb: `${CARD.pad}px` } }}>
          <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
            <Chip size="small" label={kindNameOf(item, KIND_NAMES)} />
            {formatChip(item) && <Chip size="small" variant="outlined" label={formatChip(item)} data-library-format="" />}
            {item.category && <Chip size="small" variant="outlined" label={categoryLabel(item.category)} />}
            {deck && <Chip size="small" color="secondary" variant="outlined" icon={<SlideshowIcon aria-hidden />} label={deck.label} aria-label={deck.ariaLabel} data-library-has-presentation="" />}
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
      {/* the card's buttons in one row, on the words' left edge (a text button's own 5 px of room hangs into the padding)
          and as far above the foot as the words are from the sides: the card scale (card-tokens.mjs) */}
      {(deck || onAddToProject) && (
        <CardActions data-library-card-actions="" sx={{ px: `${CARD.pad - 5}px`, pt: 0, pb: `${CARD.pad - 4}px`, gap: `${CARD.gap}px`, flexWrap: 'wrap', '& > :not(style) ~ :not(style)': { ml: 0 } }}>
          {deck && <Button size="small" component={RouterLink} to={deck.play} startIcon={<PlayArrowIcon aria-hidden />} aria-label={deck.playLabel} data-library-play="">Play</Button>}
          {onAddToProject && <Button size="small" startIcon={<LibraryAddOutlinedIcon />} onClick={() => onAddToProject(item)} data-library-add-project={item.slug}>Add to project</Button>}
        </CardActions>
      )}
    </Card>
  )
}

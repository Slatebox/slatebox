// The header's Do more sheet on a self-hosted install (owner, 2026-11-30), for this server's
// administrator: two paths, said plainly. 1, stay on this server: the three lead reasons as large
// cards (audit-ready architecture, meetings into living plans, an agent workforce), then every other
// thing this server can switch on today in a compact grid (Show all when long). 2, move to Slatebox
// Cloud: the same, plus only what Cloud adds; Move your team opens the move (MoveToCloudPanel). One
// primary button goes to the page for self-hosted teams on slatebox.com, where Cloud's costs are (this
// sheet names no price). Dismissed with Close or Escape; it never opens by itself.
// The words and who sees it: imports/api/common/selfhost-reasons.mjs (scripts/selfhost-reasons.test.mjs).
// ReasonsSheetBody takes only props (no Meteor, no router), so the test renders it.
import React from 'react'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import useMediaQuery from '@mui/material/useMediaQuery'
import CloseIcon from '@mui/icons-material/Close'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import VerifiedOutlined from '@mui/icons-material/VerifiedOutlined'
import RecordVoiceOverOutlined from '@mui/icons-material/RecordVoiceOverOutlined'
import SmartToyOutlined from '@mui/icons-material/SmartToyOutlined'
import LockOutlined from '@mui/icons-material/LockOutlined'
import HubOutlined from '@mui/icons-material/HubOutlined'
import GitHubIcon from '@mui/icons-material/GitHub'
import AppsOutlined from '@mui/icons-material/AppsOutlined'
import KeyOutlined from '@mui/icons-material/KeyOutlined'
import VideocamOutlined from '@mui/icons-material/VideocamOutlined'
import CloudDoneOutlined from '@mui/icons-material/CloudDoneOutlined'
import {
  ALREADY_FREE, CLOUD_ADDS, LEAD_REASONS, MORE_HERE, MORE_SHOWN, PATH_CLOUD, PATH_HERE, SHEET_LEAD, SHEET_TITLE, SHOW_ALL, SITE_LABEL, SITE_URL,
} from '../../../api/common/selfhost-reasons.mjs'

const INK = '#193c2f'
const GOLD = '#f2cf87'
const ICONS = {
  verified: VerifiedOutlined, meeting: RecordVoiceOverOutlined, agents: SmartToyOutlined, lock: LockOutlined, hub: HubOutlined,
  code: GitHubIcon, apps: AppsOutlined, key: KeyOutlined, call: VideocamOutlined, cloud: CloudDoneOutlined,
}
const focusSx = { outline: `3px solid ${GOLD}`, outlineOffset: 2 }
// Dark green on gold in the light theme; gold on dark green would vanish into the dark theme's cards,
// so there the tiles and the primary button turn gold with dark ink.
const dark = (theme) => theme.palette.mode === 'dark'
const tileSx = (theme) => ({ bgcolor: dark(theme) ? GOLD : INK, color: dark(theme) ? INK : GOLD })
const primarySx = (theme) => ({ bgcolor: dark(theme) ? GOLD : INK, color: dark(theme) ? INK : '#fff', '&:hover': { bgcolor: dark(theme) ? '#f7dca4' : '#2c5444' } })

function Tile({ icon, size = 40 }) {
  const Icon = ICONS[icon] || AppsOutlined
  return (
    <Box aria-hidden="true" sx={(theme) => ({ width: size, height: size, borderRadius: 2, ...tileSx(theme), display: 'grid', placeItems: 'center', flex: 'none' })}>
      <Icon sx={{ fontSize: size * 0.55 }} />
    </Box>
  )
}

// "See it": an app path stays in the app (onNavigate), a slatebox.com or docs page opens in a new tab.
function SeeIt({ see, onNavigate, title }) {
  if (!see) return null
  const outside = Boolean(see.href)
  return (
    <Link
      href={see.href || see.to}
      {...(outside ? { target: '_blank', rel: 'noopener' } : { onClick: (event) => { event.preventDefault(); onNavigate?.(see.to) } })}
      aria-label={`${see.label}: ${title}`}
      data-testid="reason-see"
      sx={{ fontWeight: 700, fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 0.5, color: 'shell.ink', textDecorationColor: 'currentColor' }}
    >
      {see.label}{outside ? <OpenInNewIcon sx={{ fontSize: 14 }} /> : <ArrowForwardIcon sx={{ fontSize: 14 }} />}
    </Link>
  )
}

function LeadCard({ reason, focused, onNavigate }) {
  return (
    <Box component="article" id={`reason-${reason.id}`} data-testid={`reason-${reason.id}`} data-size="large" data-focused={focused ? 'true' : 'false'} aria-labelledby={`reason-${reason.id}-title`}
      sx={{ minWidth: 0, borderRadius: 3, border: '1px solid', borderColor: 'shell.border', bgcolor: 'background.paper', p: 2.25, display: 'flex', flexDirection: 'column', gap: 1.25, ...(focused && focusSx) }}>
      <Tile icon={reason.icon} size={44} />
      <Typography id={`reason-${reason.id}-title`} component="h4" sx={{ fontWeight: 850, fontSize: 18, lineHeight: 1.2, letterSpacing: '-.01em' }}>{reason.title}</Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary', flex: 1 }}>{reason.proof}</Typography>
      {reason.cloud && (
        <Typography variant="caption" data-testid="reason-cloud" sx={{ display: 'flex', gap: 0.5, alignItems: 'flex-start', color: 'text.secondary' }}>
          <CloudDoneOutlined sx={{ fontSize: 14, mt: '1px' }} aria-hidden="true" />{reason.cloud}
        </Typography>
      )}
      <SeeIt see={reason.see} onNavigate={onNavigate} title={reason.title} />
    </Box>
  )
}

function SmallCard({ reason, focused, onNavigate }) {
  return (
    <Box component="article" id={`reason-${reason.id}`} data-testid={`reason-${reason.id}`} data-size="small" data-focused={focused ? 'true' : 'false'} aria-labelledby={`reason-${reason.id}-title`}
      sx={{ minWidth: 0, borderRadius: 2.5, border: '1px solid', borderColor: 'shell.border', bgcolor: 'background.paper', p: 1.5, display: 'flex', gap: 1.25, alignItems: 'flex-start', ...(focused && focusSx) }}>
      <Tile icon={reason.icon} size={32} />
      <Box sx={{ minWidth: 0, display: 'grid', gap: 0.25 }}>
        <Typography id={`reason-${reason.id}-title`} component="h4" sx={{ fontWeight: 800, fontSize: 15, lineHeight: 1.25 }}>{reason.title}</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: 13.5 }}>{reason.proof}</Typography>
        {reason.see && <Box sx={{ mt: 0.25 }}><SeeIt see={reason.see} onNavigate={onNavigate} title={reason.title} /></Box>}
      </Box>
    </Box>
  )
}

function PathHead({ n, path }) {
  return (
    <Box sx={{ display: 'flex', gap: 1.25, alignItems: 'baseline', flexWrap: 'wrap' }}>
      <Box aria-hidden="true" sx={{ width: 26, height: 26, borderRadius: '50%', bgcolor: GOLD, color: INK, fontWeight: 900, display: 'grid', placeItems: 'center', fontSize: 14, flex: 'none', alignSelf: 'center' }}>{n}</Box>
      <Typography id={`path-${path.id}-title`} component="h3" sx={{ fontWeight: 850, fontSize: 20, letterSpacing: '-.01em' }}>{path.title}</Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary', flexBasis: { xs: '100%', sm: 'auto' } }}>{path.lead}</Typography>
    </Box>
  )
}

/**
 * The sheet's contents.
 * @param {{ focus?: string|null, onMove?: () => void, onNavigate?: (path: string) => void, onClose?: () => void }} props
 */
export function ReasonsSheetBody({ focus = null, onMove, onNavigate, onClose }) {
  const hiddenFocus = MORE_HERE.slice(MORE_SHOWN).some((r) => r.id === focus)
  const [all, setAll] = React.useState(hiddenFocus)
  React.useEffect(() => { if (hiddenFocus) setAll(true) }, [hiddenFocus])
  React.useEffect(() => {
    if (!focus || typeof document === 'undefined') return undefined
    const timer = setTimeout(() => document.getElementById(`reason-${focus}`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 250)
    return () => clearTimeout(timer)
  }, [focus])
  const more = all ? MORE_HERE : MORE_HERE.slice(0, MORE_SHOWN)
  return (
    <Box sx={{ display: 'grid', gap: 2.5 }} data-testid="reasons-sheet-body" data-focus={focus || ''}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}>
        <Box sx={{ flex: 1, display: 'grid', gap: 0.75 }}>
          <Typography id="selfhost-reasons-title" variant="h5" component="h2" sx={{ fontWeight: 850, letterSpacing: '-.02em', lineHeight: 1.15 }}>{SHEET_TITLE}</Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', maxWidth: 640 }}>{SHEET_LEAD}</Typography>
        </Box>
        {onClose && <IconButton aria-label="Close" onClick={onClose} data-testid="reasons-close"><CloseIcon /></IconButton>}
      </Box>

      <Box component="section" aria-labelledby="path-here-title" data-testid="path-here" sx={{ display: 'grid', gap: 1.5 }}>
        <PathHead n={1} path={PATH_HERE} />
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' } }}>
          {LEAD_REASONS.map((reason) => <LeadCard key={reason.id} reason={reason} focused={focus === reason.id} onNavigate={onNavigate} />)}
        </Box>
        <Box id="more-here" sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' } }} data-testid="more-here">
          {more.map((reason) => <SmallCard key={reason.id} reason={reason} focused={focus === reason.id} onNavigate={onNavigate} />)}
        </Box>
        {!all && MORE_HERE.length > MORE_SHOWN && (
          <Button size="small" onClick={() => setAll(true)} endIcon={<ExpandMoreIcon />} data-testid="reasons-show-all" aria-controls="more-here"
            sx={{ justifySelf: 'start', textTransform: 'none', fontWeight: 700, color: 'shell.ink' }}>
            {SHOW_ALL} ({MORE_HERE.length - MORE_SHOWN} more)
          </Button>
        )}
      </Box>

      <Box component="section" aria-labelledby="path-cloud-title" data-testid="path-cloud"
        sx={{ display: 'grid', gap: 1.5, borderRadius: 3, p: { xs: 1.75, sm: 2.25 }, bgcolor: 'rgba(242,207,135,.22)', border: '1px solid rgba(141,122,69,.35)' }}>
        <PathHead n={2} path={PATH_CLOUD} />
        <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' } }}>
          {CLOUD_ADDS.map((reason) => <SmallCard key={reason.id} reason={reason} focused={focus === reason.id} onNavigate={onNavigate} />)}
        </Box>
        {onMove && (
          <Button variant="outlined" onClick={onMove} data-testid="sheet-move" endIcon={<ArrowForwardIcon />}
            sx={{ justifySelf: 'start', textTransform: 'none', fontWeight: 800, color: 'shell.ink', borderColor: 'shell.ink', '&:hover': { borderColor: 'shell.ink', bgcolor: 'action.hover' } }}>
            {PATH_CLOUD.action}
          </Button>
        )}
      </Box>

      <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <Typography variant="caption" data-testid="already-free" sx={{ color: 'text.secondary', flex: '1 1 320px' }}>{ALREADY_FREE}</Typography>
        <Button variant="contained" href={SITE_URL} target="_blank" rel="noopener" endIcon={<OpenInNewIcon />} data-testid="reasons-site"
          sx={(theme) => ({ ...primarySx(theme), textTransform: 'none', fontWeight: 800, flex: 'none' })}>
          {SITE_LABEL}
        </Button>
      </Box>
    </Box>
  )
}

export default function ReasonsSheet({ open, onClose, focus, onMove, onNavigate }) {
  const narrow = useMediaQuery('(max-width:820px)')
  return (
    <Dialog open={open} onClose={onClose} fullScreen={narrow} maxWidth="md" fullWidth aria-labelledby="selfhost-reasons-title" data-testid="selfhost-reasons-sheet">
      <DialogContent sx={{ p: { xs: 2, sm: 3.5 }, bgcolor: 'shell.background' }}>
        <ReasonsSheetBody focus={focus} onMove={onMove} onNavigate={onNavigate} onClose={onClose} />
      </DialogContent>
    </Dialog>
  )
}

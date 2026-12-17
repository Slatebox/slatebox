// The header's Do more sheet on a self-hosted install (owner, 2026-11-30; one offer, 2026-12-16), for
// this server's administrator: two paths, said plainly. 1, stay on this server: ONE offer. What the
// upgrade adds (a shared agent allowance and Slatebox's registered apps) and what is already free
// here (the three lead reasons first, then the rest as chips), as compact lists, then ONE button, Upgrade this server, whose payment opens in the sheet
// itself (the checkout node the host passes: UpgradeCheckout.jsx). Once upgraded, each reason's setup
// link shows as How each one works. 2, move to Slatebox Cloud: only what Cloud adds; Move your team
// opens the move, which takes the payment first (MoveToCloudPanel). The page for self-hosted teams on
// slatebox.com is a plain link. Dismissed with Close or Escape; it never opens by itself.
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
import CheckCircleOutlined from '@mui/icons-material/CheckCircleOutlined'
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
  ALREADY_FREE, CLOUD_ADDS, FREE_HEADING, HOW_IT_WORKS, INCLUDED, INCLUDED_HEADING, LEAD_REASONS, MORE_HERE, PATH_CLOUD, PATH_HERE, SHEET_LEAD, SHEET_TITLE, SITE_LABEL, SITE_URL, UPGRADED,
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

// A setup link: an app path stays in the app (onNavigate), a slatebox.com or docs page opens in a new tab.
function SeeIt({ see, onNavigate, title, text = null }) {
  if (!see) return null
  const outside = Boolean(see.href)
  return (
    <Link
      href={see.href || see.to}
      {...(outside ? { target: '_blank', rel: 'noopener' } : { onClick: (event) => { event.preventDefault(); onNavigate?.(see.to) } })}
      aria-label={text ? `${text}: ${see.label}` : `${see.label}: ${title}`}
      data-testid="reason-see"
      sx={{ fontWeight: 700, fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 0.5, color: 'shell.ink', textDecorationColor: 'currentColor' }}
    >
      {text || see.label}{outside ? <OpenInNewIcon sx={{ fontSize: 14 }} /> : <ArrowForwardIcon sx={{ fontSize: 14 }} />}
    </Link>
  )
}

// One line of what the upgrade includes: an icon, the headline and its proof (no link: the setup
// links come after the upgrade, as How each one works).
function IncludedRow({ reason, focused, size = 'row' }) {
  return (
    <Box component="li" id={`reason-${reason.id}`} data-testid={`reason-${reason.id}`} data-size={size} data-focused={focused ? 'true' : 'false'}
      sx={{ display: 'flex', gap: 1.25, alignItems: 'flex-start', borderRadius: 2, p: 0.75, ...(focused && focusSx) }}>
      <Tile icon={reason.icon} size={32} />
      <Box sx={{ minWidth: 0, display: 'grid', gap: 0.25 }}>
        <Typography component="h4" sx={{ fontWeight: 800, fontSize: 15, lineHeight: 1.25 }}>{reason.title}</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: 13.5 }}>{reason.proof}</Typography>
        {reason.cloud && (
          <Typography variant="caption" data-testid="reason-cloud" sx={{ display: 'flex', gap: 0.5, alignItems: 'flex-start', color: 'text.secondary' }}>
            <CloudDoneOutlined sx={{ fontSize: 14, mt: '1px' }} aria-hidden="true" />{reason.cloud}
          </Typography>
        )}
      </Box>
    </Box>
  )
}

// What is already free here: one compact chip per reason, no link.
function FreeChip({ reason, focused }) {
  return (
    <Box component="li" id={`reason-${reason.id}`} data-testid={`reason-${reason.id}`} data-size="chip" data-focused={focused ? 'true' : 'false'} title={reason.proof}
      sx={{ display: 'inline-flex', gap: 0.75, alignItems: 'center', borderRadius: 999, border: '1px solid', borderColor: 'shell.border', px: 1.25, py: 0.5, fontSize: 13.5, fontWeight: 700, ...(focused && focusSx) }}>
      <CheckCircleOutlined sx={{ fontSize: 16, color: '#2f7a4f' }} aria-hidden="true" />{reason.title}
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
 * @param {{ focus?: string|null, onMove?: () => void, onNavigate?: (path: string) => void, onClose?: () => void,
 *   onUpgrade?: () => void, checkout?: React.ReactNode, plan?: { active: boolean }|null }} props
 *   onUpgrade: Upgrade this server (no button without it); checkout: the payment, drawn in place of the
 *   button while it is open; plan: this server's upgrade, once bought (then How each one works).
 */
export function ReasonsSheetBody({ focus = null, onMove, onNavigate, onClose, onUpgrade, checkout = null, plan = null }) {
  React.useEffect(() => {
    if (!focus || typeof document === 'undefined') return undefined
    const timer = setTimeout(() => document.getElementById(`reason-${focus}`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 250)
    return () => clearTimeout(timer)
  }, [focus])
  const upgraded = Boolean(plan?.active)
  return (
    <Box sx={{ display: 'grid', gap: 2.5 }} data-testid="reasons-sheet-body" data-focus={focus || ''}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}>
        <Box sx={{ flex: 1, display: 'grid', gap: 0.75 }}>
          <Typography id="selfhost-reasons-title" variant="h5" component="h2" sx={{ fontWeight: 850, letterSpacing: '-.02em', lineHeight: 1.15 }}>{SHEET_TITLE}</Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', maxWidth: 640 }}>{SHEET_LEAD}</Typography>
        </Box>
        {onClose && <IconButton aria-label="Close" onClick={onClose} data-testid="reasons-close"><CloseIcon /></IconButton>}
      </Box>

      <Box component="section" aria-labelledby="path-here-title" data-testid="path-here" data-upgraded={upgraded ? 'true' : 'false'} sx={{ display: 'grid', gap: 1.5 }}>
        <PathHead n={1} path={PATH_HERE} />
        <Box data-testid="here-offer" sx={{ borderRadius: 3, border: '1px solid', borderColor: 'shell.border', bgcolor: 'background.paper', p: { xs: 1.75, sm: 2.25 }, display: 'grid', gap: 1.5 }}>
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) minmax(0, 1fr)' } }}>
            <Box>
              <Typography variant="overline" component="h4" sx={{ fontWeight: 800 }}>{INCLUDED_HEADING}</Typography>
              <Box component="ul" data-testid="here-included" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 0.5 }}>
                {INCLUDED.map((reason) => <IncludedRow key={reason.id} reason={reason} focused={focus === reason.id} />)}
              </Box>
            </Box>
            <Box>
              <Typography variant="overline" component="h4" sx={{ fontWeight: 800 }}>{FREE_HEADING}</Typography>
              <Box component="ul" data-testid="here-free-lead" sx={{ listStyle: 'none', p: 0, m: 0, mb: 1, display: 'grid', gap: 0.5 }}>
                {LEAD_REASONS.map((reason) => <IncludedRow key={reason.id} reason={reason} focused={focus === reason.id} size="lead" />)}
              </Box>
              <Box component="ul" id="more-here" data-testid="more-here" sx={{ listStyle: 'none', p: 0, m: 0, display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                {MORE_HERE.map((reason) => <FreeChip key={reason.id} reason={reason} focused={focus === reason.id} />)}
              </Box>
            </Box>
          </Box>
          {upgraded ? (
            <Box data-testid="here-upgraded" sx={{ display: 'grid', gap: 1 }}>
              <Typography sx={{ fontWeight: 800, display: 'flex', gap: 0.75, alignItems: 'center' }}><CheckCircleOutlined sx={{ color: '#2f7a4f' }} aria-hidden="true" />{UPGRADED}</Typography>
              <Typography variant="overline" component="h4" sx={{ fontWeight: 800 }}>{HOW_IT_WORKS}</Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                {[...INCLUDED, ...LEAD_REASONS, ...MORE_HERE].filter((r) => r.see).map((r) => <SeeIt key={r.id} see={r.see} text={r.title} onNavigate={onNavigate} title={r.title} />)}
              </Box>
            </Box>
          ) : checkout || (onUpgrade && (
            <Button variant="contained" size="large" onClick={onUpgrade} data-testid="upgrade-server" endIcon={<ArrowForwardIcon />}
              sx={(theme) => ({ ...primarySx(theme), justifySelf: 'start', textTransform: 'none', fontWeight: 800 })}>
              {PATH_HERE.action}
            </Button>
          ))}
        </Box>
      </Box>

      <Box component="section" aria-labelledby="path-cloud-title" data-testid="path-cloud"
        sx={{ display: 'grid', gap: 1.5, borderRadius: 3, p: { xs: 1.75, sm: 2.25 }, bgcolor: 'rgba(242,207,135,.22)', border: '1px solid rgba(141,122,69,.35)' }}>
        <PathHead n={2} path={PATH_CLOUD} />
        <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' } }}>
          {CLOUD_ADDS.map((reason) => <SmallCard key={reason.id} reason={reason} focused={focus === reason.id} onNavigate={onNavigate} />)}
        </Box>
        {onMove && (
          <Button variant="outlined" size="large" onClick={onMove} data-testid="sheet-move" endIcon={<ArrowForwardIcon />}
            sx={{ justifySelf: 'start', textTransform: 'none', fontWeight: 800, color: 'shell.ink', borderColor: 'shell.ink', '&:hover': { borderColor: 'shell.ink', bgcolor: 'action.hover' } }}>
            {PATH_CLOUD.action}
          </Button>
        )}
      </Box>

      <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <Typography variant="caption" data-testid="already-free" sx={{ color: 'text.secondary', flex: '1 1 320px' }}>{ALREADY_FREE}</Typography>
        <Link href={SITE_URL} target="_blank" rel="noopener" data-testid="reasons-site"
          sx={{ fontWeight: 700, fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 0.5, color: 'shell.ink', flex: 'none' }}>
          {SITE_LABEL}<OpenInNewIcon sx={{ fontSize: 14 }} />
        </Link>
      </Box>
    </Box>
  )
}

export default function ReasonsSheet({ open, onClose, focus, onMove, onNavigate, onUpgrade, checkout, plan }) {
  const narrow = useMediaQuery('(max-width:820px)')
  return (
    <Dialog open={open} onClose={onClose} fullScreen={narrow} maxWidth="md" fullWidth aria-labelledby="selfhost-reasons-title" data-testid="selfhost-reasons-sheet">
      <DialogContent sx={{ p: { xs: 2, sm: 3.5 }, bgcolor: 'shell.background' }}>
        <ReasonsSheetBody focus={focus} onMove={onMove} onNavigate={onNavigate} onClose={onClose} onUpgrade={onUpgrade} checkout={checkout} plan={plan} />
      </DialogContent>
    </Dialog>
  )
}

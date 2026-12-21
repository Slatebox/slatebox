// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Integrations page's higher-order view (owner, 2026-12-02: "could these be tabs? or something?
// hard to have a higher order view here"): the overview strip on every tab (what is connected, what
// needs attention, with each fix one click away), and the tiles: one per vendor, its status pill
// and one primary action; a click anywhere else on a tile opens its side sheet. On a phone a tile is
// a full-width row. The model is enterprise/common/integrations-overview.mjs.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Skeleton from '@mui/material/Skeleton'
import Typography from '@mui/material/Typography'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import { attentionChips, overviewText } from '../common/integrations-overview.mjs'

const surface = (t) => ({
  bgcolor: '#fffef8', border: '1px solid #e1e3d6', borderRadius: '14px',
  ...t.applyStyles('dark', { bgcolor: '#23362d', borderColor: '#3a5244' }),
})

const AMBER = (t) => ({ bgcolor: '#fff4d6', color: '#7a4b00', borderColor: '#f0cf85', ...t.applyStyles('dark', { bgcolor: 'rgba(242,206,139,0.14)', color: '#f2ce8b', borderColor: 'rgba(242,206,139,0.4)' }) })
const GREEN = (t) => ({ bgcolor: '#e3f0e1', color: '#1b5e20', borderColor: '#b9d8b5', ...t.applyStyles('dark', { bgcolor: 'rgba(129,199,132,0.16)', color: '#a5d6a7', borderColor: 'rgba(129,199,132,0.35)' }) })

/** A tile's status pill: amber for what needs attention, green for connected, nothing otherwise. */
export function StatusPill({ tile }) {
  if (tile.status !== 'attention' && tile.status !== 'connected') return null
  return (
    <Box component="span" data-integration-pill={tile.status}
      sx={(t) => ({ display: 'inline-flex', alignItems: 'center', px: 1, py: 0.125, borderRadius: 999, border: '1px solid', fontSize: 12, fontWeight: 700, lineHeight: 1.6, whiteSpace: 'nowrap', ...(tile.status === 'attention' ? AMBER(t) : GREEN(t)) })}>
      {tile.statusText}
    </Box>
  )
}

/** The strip on every tab: one line of counts, and an amber chip per problem that runs its fix. */
export function OverviewStrip({ counts, attention, onFix, onMore }) {
  const { line, allWell } = overviewText(counts)
  const { chips, more } = attentionChips(attention)
  return (
    <Box data-integrations-overview="" sx={(t) => ({ ...surface(t), p: { xs: 1.5, sm: 2 }, display: 'grid', gap: 1 })}>
      <Typography variant="body1" sx={{ fontWeight: 650 }} data-integrations-overview-line="">
        {line}{allWell && <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary' }}> · {allWell}</Box>}
      </Typography>
      {chips.length > 0 && (
        <Box data-integrations-attention="" role="group" aria-label="Needs attention" sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {chips.map((item) => (
            <ButtonBase key={`${item.tileId}:${item.fix.kind}`} onClick={(e) => onFix(item, e)} data-integrations-attention-chip={item.tileId || item.fix.kind}
              sx={(t) => ({ display: 'inline-flex', alignItems: 'center', gap: 0.5, minHeight: 36, px: 1.25, borderRadius: 999, border: '1px solid', fontSize: 14, fontWeight: 650, ...AMBER(t), '&.Mui-focusVisible': { outline: '2px solid #254b3b', outlineOffset: 2 } })}>
              <WarningAmberRoundedIcon sx={{ fontSize: 18 }} aria-hidden />
              {item.name} · <Box component="span" sx={{ textDecoration: 'underline' }}>{item.label}</Box>
            </ButtonBase>
          ))}
          {more > 0 && <Button size="small" onClick={onMore} data-integrations-attention-more="">+{more} more</Button>}
        </Box>
      )}
    </Box>
  )
}

/**
 * One vendor. The name (a button) and any part of the tile open its sheet; the primary button runs
 * its action (Connect again inside the click, Connect, Manage).
 */
export function IntegrationTile({ tile, phone, logo, onOpen, onAction }) {
  const agentRow = tile.parts.find((p) => p.kind === 'agent' && p.row)?.row
  const action = tile.primaryAction
  const showAction = action && (!phone || tile.status === 'attention')
  const button = showAction && (
    <Button size="small" variant={tile.status === 'attention' ? 'contained' : 'outlined'} color={tile.status === 'attention' ? 'warning' : 'primary'}
      data-integration-action={action.fix?.kind || action.kind} onClick={(e) => { e.stopPropagation(); onAction(tile, e) }}
      sx={{ flexShrink: 0, minHeight: phone ? 36 : 30, whiteSpace: 'nowrap' }}>
      {action.label}
    </Button>
  )
  return (
    <Box data-integration-tile={tile.id} data-integration-tile-status={tile.status} id={agentRow ? `integration-${agentRow.integrationId}` : undefined}
      onClick={() => onOpen(tile)}
      sx={(t) => ({
        ...surface(t), cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0,
        ...(phone ? { minHeight: 64, px: 1.5, py: 1 } : { minHeight: 88, p: 1.5 }),
        ...(tile.status === 'unset' && { opacity: 0.72, borderStyle: 'dashed' }),
        transition: 'border-color 140ms ease, box-shadow 140ms ease',
        '&:hover': { borderColor: '#7fa78a', boxShadow: '0 2px 4px rgba(32,61,50,0.08), 0 8px 18px rgba(32,61,50,0.08)' },
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
        ...t.applyStyles('dark', { '&:hover': { borderColor: '#8fb39a', boxShadow: '0 8px 20px rgba(0,0,0,0.3)' } }),
      })}>
      {logo}
      <Box sx={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 0.25 }}>
        <ButtonBase onClick={(e) => { e.stopPropagation(); onOpen(tile) }} data-integration-tile-open={tile.id}
          aria-label={`${tile.name}${tile.statusText ? `, ${tile.statusText}` : ''}. Open details`}
          sx={{ minWidth: 0, justifyContent: 'flex-start', textAlign: 'left', font: 'inherit', fontWeight: 750, fontSize: 15, lineHeight: 1.3, minHeight: 24, borderRadius: 1, '&.Mui-focusVisible': { outline: '2px solid #254b3b', outlineOffset: 2 } }}>
          {/* a long name ("Jira, Confluence and Loom") takes a second line inside its own tile */}
          <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{tile.name}</Box>
        </ButtonBase>
        {tile.caption && (
          <Typography variant="caption" color="text.secondary" title={tile.caption} data-integration-tile-caption=""
            sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', lineHeight: 1.35 }}>
            {tile.caption}
          </Typography>
        )}
        {!phone && (tile.statusText || button) && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5, flexWrap: 'wrap' }}>
            <StatusPill tile={tile} />
            <Box sx={{ flex: 1 }} />
            {button}
          </Box>
        )}
      </Box>
      {phone && <StatusPill tile={tile} />}
      {phone && button}
      {phone && <ChevronRightIcon aria-hidden sx={{ color: 'text.secondary', flexShrink: 0 }} />}
    </Box>
  )
}

/** The tiles of a tab: a grid on a wide screen, full-width rows on a phone. */
export function TileGrid({ children, phone, ...props }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0, 1fr)' : 'repeat(auto-fill, minmax(220px, 1fr))', gap: phone ? 1 : 1.5 }}
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}>
      {children}
    </Box>
  )
}

export function TileSkeletons({ phone }) {
  return (
    <TileGrid phone={phone} aria-hidden data-integrations-loading="">
      {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} variant="rounded" height={phone ? 64 : 88} sx={{ borderRadius: '14px' }} />)}
    </TileGrid>
  )
}

// Everyone on the slate, read-only: opened from the people group on the corner's pill (and its "+N").
// On a phone viewing the slate it lists the agents too, each with who added it and what it is doing; an invited
// one opens its details (onAgent), where a change waiting for the person who invited it is approved.
import React from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Popover from '@mui/material/Popover'
import { agentColor } from '../AgentPresenceListener'
import { AgentMark, PersonMark } from './marks'
import { solidsHere } from '../../../api/common/solids/flag.mjs'

// solids/page.mjs VIEW_EVENT, written out: this list loads with the slate and 3D's words do not.
const VIEW_EVENT = 'slatebox:solid-view'

const headSx = (colors) => ({ m: 0, px: 1, pt: 0.75, pb: 0.5, fontSize: 12, fontWeight: 600, color: colors.ink2 })
const rowSx = { display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 0.625, fontSize: 13.5 }

export default function PeopleList({ anchorEl, open, onClose, people, rows = [], agents = [], paused = false, colors, onAgent = null }) {
  const byKey = new Map(agents.map((agent) => [agent.key, agent]))
  return (
    <Popover open={open} anchorEl={anchorEl} onClose={onClose}
      anchorOrigin={{ vertical: 'top', horizontal: 'left' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      slotProps={{ paper: { 'data-people-list': '', role: 'dialog', 'aria-label': 'On this slate',
        sx: { mt: -1, p: 0.75, width: 280, maxWidth: 'calc(100vw - 24px)', maxHeight: '60vh', overflow: 'auto', borderRadius: 3.5,
          bgcolor: colors.surface, color: colors.ink, border: `1px solid ${colors.border}`, boxShadow: '0 8px 28px rgb(0 0 0 / 22%)' } } }}>
      <Box component="h2" sx={headSx(colors)}>People here · {people.length}</Box>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {people.map((person) => (
          <Box component="li" key={person.key} sx={rowSx} data-person={person.you ? 'you' : person.name}>
            <PersonMark person={person} colors={colors} size={24} />
            <Box component="span" sx={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{person.name}</Box>
            {person.speaking && <Box component="span" sx={{ ml: 'auto', fontSize: 12, color: colors.ink2 }}>speaking</Box>}
            {person.solid && solidsHere() && (
              <ButtonBase data-join-solid="" aria-label={`${person.name} is in 3D. Join in 3D`} sx={{ ml: person.speaking ? 0 : 'auto', flex: 'none', minHeight: 28, px: 1, borderRadius: 1.5, border: `1px solid ${colors.border}`, fontFamily: 'inherit', fontSize: 12, fontWeight: 600, color: 'inherit' }}
                onClick={() => { onClose(); window.dispatchEvent(new CustomEvent(VIEW_EVENT, { detail: '3d' })) }}>Join in 3D</ButtonBase>
            )}
          </Box>
        ))}
      </Box>
      {rows.length > 0 && (
        <>
          <Box component="h2" sx={{ ...headSx(colors), mt: 0.5, borderTop: `1px solid ${colors.border}`, pt: 1 }}>Agents here · {rows.length}</Box>
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {rows.map((row) => {
              const opens = Boolean(onAgent && byKey.get(row.key)?.invited)
              const inside = (
                <>
                  <AgentMark name={row.name} color={agentColor(byKey.get(row.key)?.colorIndex)} colors={colors} paused={paused} size={24} />
                  <Box component="span" sx={{ minWidth: 0, display: 'block' }} aria-hidden="true">
                    <Box component="span" sx={{ display: 'block', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.name}</Box>
                    {(row.byline || row.status || row.waiting) && (
                      <Box component="span" sx={{ display: 'block', fontSize: 12, color: colors.ink2 }}>{[row.byline, row.status, row.waiting].filter(Boolean).join(' · ')}</Box>
                    )}
                  </Box>
                </>
              )
              return (
                <Box component="li" key={row.key} sx={opens ? { p: 0 } : rowSx} data-agent-row={row.agentId} aria-label={opens ? undefined : row.label}>
                  {opens
                    ? <ButtonBase onClick={() => onAgent(row.key)} aria-haspopup="dialog" aria-label={`${row.label}. Open its details`} data-agent-row-open="" sx={{ ...rowSx, width: '100%', minHeight: 44, justifyContent: 'flex-start', textAlign: 'left', borderRadius: 2 }}>{inside}</ButtonBase>
                    : inside}
                </Box>
              )
            })}
          </Box>
        </>
      )}
    </Popover>
  )
}

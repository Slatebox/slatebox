import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import { Link as RouterLink } from '../router'

/**
 * The @ picker's list, over the message box (ConversationComposer's `mentions`): the agents whose
 * names start with what follows the @, the highlighted one picked with Enter or Tab, any one with a
 * click or a tap. Keyboard focus stays in the box (aria-activedescendant names the highlighted
 * option): a press anywhere on the list never takes focus from it (mousedown is held back), so the
 * list is still there when the click lands.
 *
 * `items` [{ key, name, color, disabled, why }]: an agent someone else invited is listed, grayed out,
 * with who may ask it. With no agents on the slate at all, the list says so and how to invite one:
 * `invite.onInvite` opens + Invite agent on this slate, else `invite.href` (Integrations).
 */
const hoverColor = (item, selected) => {
  if (item.disabled) return 'transparent'
  return selected ? 'action.selected' : 'action.hover'
}

export default function MentionList({ id, items = [], active = -1, onPick, onActive, invite = null }) {
  if (!items.length) {
    return <Paper elevation={6} data-mention-empty="" onMouseDown={(e) => e.preventDefault()} sx={{ px: 1.5, py: 1 }}>
      <Typography id={id} role="status" variant="body2">
        No agents yet.{' '}
        {invite?.onInvite
          ? <Button type="button" variant="text" size="small" onClick={invite.onInvite} sx={{ p: 0, minWidth: 0, verticalAlign: 'baseline', textTransform: 'none', font: 'inherit', textDecoration: 'underline' }}>Invite one</Button>
          : <Link component={RouterLink} to={invite?.href || '/integrations'}>Invite one</Link>}
      </Typography>
    </Paper>
  }
  return (
    <Paper elevation={6} sx={{ maxHeight: 240, overflowY: 'auto', py: 0.5 }}>
      <Box component="ul" id={id} role="listbox" aria-label="Agents to mention" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {items.map((item, i) => {
          const selected = i === active
          const back = item.key === 'slatebox'
          return (
            <Box component="li" key={item.key} id={`${id}-${i}`} role="option" aria-selected={selected} aria-disabled={item.disabled || undefined}
              data-mention-option={item.name}
              // Focus stays in the message box: a press on an option never blurs it (mouse or touch).
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { if (!item.disabled) onPick?.(item) }}
              onMouseMove={() => { if (!item.disabled && !selected) onActive?.(i) }}
              sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 0.75, minHeight: 40, cursor: item.disabled ? 'default' : 'pointer',
                bgcolor: selected ? 'action.selected' : 'transparent', color: item.disabled ? 'text.disabled' : 'text.primary',
                // Hover never outshines the highlighted option, nor lights up one that cannot be picked.
                '@media (hover:hover)': { '&:hover': { bgcolor: hoverColor(item, selected) } } }}>
              <Box aria-hidden="true" sx={{ flex: 'none', width: 10, height: 10, borderRadius: '50%', bgcolor: item.color || 'primary.main', opacity: item.disabled ? 0.5 : 1 }} />
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>@{item.name}</Typography>
                {(item.why || back) && <Typography
                  variant="caption"
                  sx={{
                    color: "text.secondary",
                    display: 'block'
                  }}>
                  {back ? 'Hand the conversation back to Slatebox' : item.why}
                </Typography>}
              </Box>
            </Box>
          );
        })}
      </Box>
    </Paper>
  );
}

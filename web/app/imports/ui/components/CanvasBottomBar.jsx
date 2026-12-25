import React from 'react'
import { useAtom, useAtomValue } from 'jotai'
import { toggledConversation } from '../../api/common/conversation-toggle.mjs'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import AutoAwesome from '@mui/icons-material/AutoAwesome'
import ExpandLess from '@mui/icons-material/ExpandLess'
import ExpandMore from '@mui/icons-material/ExpandMore'
import ChatBubbleOutline from '@mui/icons-material/ChatBubbleOutline'
import { PHONE_MODE_COPY } from '../common/phoneView.mjs'
import HuddleUp from './HuddleUp'
import { conversationArrival, conversationMinimised, conversationOpen } from '../jotai/atoms'

// said to a screen reader only
const UNSEEN = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }
const LESS_AIR = { px: 1,
  '& .sb-add': { px: '10px', gap: '4px' },
  '& [data-conversation-toggle]': { px: 0.5 },
  '& [data-conversation-toggle] .MuiButton-endIcon': { display: 'none' } }

// Below 1000px wide: the slate's tools in a bar under the canvas (and under "Ask Slatebox" while it
// is open), so nothing is drawn over the canvas and the header keeps one row. On a phone `add` is
// the tool dock folded into "+ Add", first in the bar. `mode` is a phone's Edit or Done (PhoneModeButton),
// last in the bar; `comment` adds a comment in a phone's view mode.
export default function CanvasBottomBar({ conversation, huddle, add = null, mode = null, comment = null }) {
  const [isOpen, setOpen] = useAtom(conversationOpen)
  // Minimised while a note is carried (sheet-drag.mjs), it is out of sight: the button opens it again.
  const minimised = useAtomValue(conversationMinimised)
  const open = isOpen && !minimised
  // Pressed as soon as it is in sight, even while the conversation is still on its way.
  const [arrival, setArrival] = useAtom(conversationArrival)
  const toggle = () => { setOpen(toggledConversation({ open, arrival, now: performance.now() })); setArrival(null) }
  return <Box component="section" className="sb-canvas-bar" aria-label="Slate tools"
    sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flex: 'none',
      minHeight: 56, px: 1.5, pb: 'env(safe-area-inset-bottom)', boxSizing: 'border-box',
      bgcolor: 'shell.surface', color: 'shell.ink', borderTop: 1, borderColor: 'shell.border', zIndex: 1200,
      '& [data-conversation-toggle]': { whiteSpace: 'nowrap' },
      // With "+ Add" first, a narrow window has no room for three labelled controls: while the huddle is on (its
      // pill has more beside it then) the pill shows its icon and switch (the switch is still named "Huddle"). Its
      // settings are behind More in the call's own corner (huddle/CallControls.jsx). On a narrow phone Ask Slatebox
      // also keeps its words on one line without its sparkle.
      ...((add || mode) && { '@media (max-width:519.95px)': {
        '& .sb-huddle-bar[data-huddle-on] [aria-label="Huddle settings"]': { display: 'none' },
        '& .sb-huddle-bar[data-huddle-on] .sb-huddle-label': UNSEEN,
      },
      '@media (max-width:420px)': {
        '& [data-conversation-toggle] .MuiButton-startIcon, & [data-view-comment] .MuiButton-startIcon': { display: 'none' },
        '& [data-conversation-toggle]': { whiteSpace: 'nowrap', fontSize: 15, px: 1 },
      },
      // The smallest phones: Ask Slatebox gives up its arrow (it is still a pressed button while open) and every
      // button some of its padding, so none lies over another.
      '@media (max-width:374.98px)': {
        '& [data-conversation-toggle] .MuiButton-endIcon': { display: 'none' },
        '& [data-conversation-toggle], & [data-view-comment]': { px: 0.5 },
        '& .sb-add': { px: 1.5 },
        '& [data-phone-mode]': { px: 1.25 },
      },
      // The narrowest phones: "+ Add", Ask Slatebox and the pill stand side by side only with less air around their
      // words, and without the little arrow (the button still says whether the conversation is open).
      '@media (max-width:389.95px)': { '&:has(.sb-huddle-bar)': LESS_AIR },
      // Under 360px the pill is its icon and switch, on or off, and a phone's Done or Edit asks for the same room.
      '@media (max-width:359.95px)': { '& .sb-huddle-bar .sb-huddle-label': UNSEEN, '&:has([data-phone-mode])': LESS_AIR } }) }}>
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
      {add}
      {comment && <Button color="inherit" data-view-comment onClick={comment} startIcon={<ChatBubbleOutline />}
        sx={{ fontWeight: 700, textTransform: 'none', fontSize: 16, minHeight: 44, whiteSpace: 'nowrap' }}>{PHONE_MODE_COPY.comment}</Button>}
      {conversation && <Button color="inherit" data-conversation-toggle aria-pressed={Boolean(open)} onClick={toggle}
        startIcon={<AutoAwesome />} endIcon={open ? <ExpandMore /> : <ExpandLess />}
        sx={{ fontWeight: 700, textTransform: 'none', fontSize: 16, minHeight: 44 }}>Ask Slatebox</Button>}
    </Box>
    {(huddle || mode) && <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: 'none', ml: 'auto' }}>
      {huddle && <HuddleUp variant="bar" />}
      {mode}
    </Box>}
  </Box>
}

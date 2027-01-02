// Answering an ungraded board by keyboard (a spectrum, a ranking, a poll, a rating): such a board brings no check strip
// (it is an opinion, nothing to submit or score), so its keyboard row (Round2Keys.jsx, or CheckKeys.jsx for a board of
// columns) stands alone at the top of the stage: out of sight until Tab reaches it, then a small panel in the era's
// colors. Its answer goes the same way a drag's does (useComponentTaking onMove).
import React from 'react'
import Box from '@mui/material/Box'
import CheckKeys from './CheckKeys'
import Round2Keys from './Round2Keys'
import { KEYS_SCROLL, useKeysHeight } from './keysRoom.mjs'
import { round2KeyMode } from '../../../api/common/learn/round2-keyboard.mjs'
import { FOCUS_RING_VAR, focusRingColor, keyRowVars } from '../../../api/common/learn/key-focus.mjs'

// keys: false while the camera is still on an approach beat (the board not on screen yet): no row to reach.
// onKeys: told the panel's height while it is open, 0 when it is not (the player frames the stop below it).
// question: the board's question, in a window too low to draw it large enough on the slate.
export default function BoardKeys({ check, top = 12, palette = null, keys = true, onKeys = null, question = '' }) {
  const self = React.useRef(null)
  const [open, setOpen] = React.useState(false)
  useKeysHeight(self, onKeys, Boolean(keys && check?.taking && check.check?.onMove && check.board))
  if (!keys || !check?.taking || !check.check?.onMove || !check.board) return null
  // the chips' focus ring over the era's panel: 3:1 at least (key-focus.mjs)
  const ring = focusRingColor(palette)
  return (
    <Box ref={self} role="group" aria-label="Answer by keyboard" data-board-keys="" onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
      sx={{
        ...KEYS_SCROLL,
        position: 'absolute', zIndex: 6, top, left: 12, maxWidth: 'calc(100% - 24px)', display: 'flex', flexWrap: 'wrap',
        '&:focus-within': { px: 1, py: 0.5, borderRadius: 1.5, bgcolor: palette?.bg2 || 'rgba(255,255,255,0.96)', color: palette?.ink || 'text.primary', border: `1px solid ${palette?.accent || 'rgba(45,108,223,0.35)'}` },
        ...(ring && { [FOCUS_RING_VAR]: ring }),
        ...keyRowVars(palette),
      }}>
      {question && <Box data-keys-question="">{question}</Box>}
      {round2KeyMode(check.board) ? <Round2Keys check={check} /> : <CheckKeys check={check} />}
      {/* what the player says in its own box otherwise (the status there is the one read aloud) */}
      {open && check.said && <Box aria-hidden="true" data-board-keys-said="" sx={{ flexBasis: '100%', px: 0.75, pb: 0.75, fontSize: 14 }}>{check.said}</Box>}
    </Box>
  )
}

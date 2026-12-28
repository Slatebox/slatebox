// In the place of a part that broke or could not be fetched (guarded.jsx): one line, Try again, and Close where it floats.
// Floating ones show one at a time, the first that broke first: a blip can take several parts at once, and one over
// another could not be read or pressed. They take turns with every popup at the foot of the screen (bottom-popups.mjs).
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { newerRelease, unreached } from '../../api/common/unreached.mjs'
import { useBottomTurn } from '../../api/client/bottom-popups.mjs'

export const stoppedLine = (what = 'This part of Slatebox', error = null) => (newerRelease(error)
  ? `${what} did not load: Slatebox was updated. Reload the page when you’re ready.`
  : unreached(error) ? `${what} did not load. Check your connection, then try again.`
  : `${what} stopped working. Try again, or reload the page.`)

let waiting = []
const listeners = new Set()
const change = (next) => { waiting = next; for (const listener of listeners) listener() }
const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener) }
/** Whether this line is the one to show now. */
function useFirst() {
  const [me] = React.useState(() => ({}))
  React.useLayoutEffect(() => {
    change([...waiting, me])
    return () => change(waiting.filter((one) => one !== me))
  }, [me])
  return React.useSyncExternalStore(subscribe, () => waiting[0]) === me
}

// inside a panel it takes the panel's own ink: one may be dark in the light mode (the + menu)
function Line({ says, inside, onTryAgain, onClose }) {
  return <Box role="alert" data-part-stopped=""
    sx={{ display: 'flex', alignItems: 'center', gap: 1.5, boxSizing: 'border-box', fontSize: 14, lineHeight: 1.45,
      ...(inside ? { py: 1.5, color: 'inherit' } : {
        // over a dialog too: what was asked for may have been about to open over one
        position: 'fixed', zIndex: 1500, left: 16, right: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', mx: 'auto', width: 'fit-content', maxWidth: 480,
        // in the middle of the slate, beside a panel; on a phone under the header, for the foot is Undo's, Redo's and the zoom's
        '@media (min-width:600px)': { right: 'calc(var(--sb-canvas-right, 0px) + 16px)' },
        '@media (max-width:599.98px)': { top: 'calc(env(safe-area-inset-top, 0px) + 76px)', bottom: 'auto' },
        py: 1, px: 2, pr: 1, borderRadius: '12px', border: 1, borderColor: 'divider', color: 'text.primary', bgcolor: 'background.paper', boxShadow: 4,
      }) }}>
    <Box component="span" sx={{ flex: 1, textWrap: 'balance' }}>{says}</Box>
    {onTryAgain && <Button size="small" variant="outlined" color={inside ? 'inherit' : 'primary'} onClick={onTryAgain} sx={{ flex: 'none' }}>Try again</Button>}
    {!inside && <IconButton size="small" aria-label="Close" onClick={onClose} sx={{ flex: 'none', ml: onTryAgain ? -1 : 0 }}><CloseIcon fontSize="small" /></IconButton>}
  </Box>
}

function Floating(props) {
  const first = useFirst()
  const turn = useBottomTurn('stopped', true)
  return first && turn ? <Line {...props} /> : null
}

export default function PartStopped({ what, inside = false, error, onTryAgain, onClose }) {
  const Shown = inside ? Line : Floating
  return <Shown says={stoppedLine(what, error)} inside={inside} onTryAgain={onTryAgain} onClose={onClose} />
}

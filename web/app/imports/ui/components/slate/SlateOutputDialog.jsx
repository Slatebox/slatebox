import React, { Suspense, useState } from 'react'
import { useAtom, useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import CloseIcon from '@mui/icons-material/Close'
import SlateEmbed from './SlateEmbed'
import { exportFormatAsked, slateOutputOpen } from '../../jotai/atoms'
import { lazyInside as lazy } from '../../common/guarded'

// Export (PDF, PowerPoint, images, diagram files) loads when the dialog first opens on it: a slate opening never needs it.
const SlateExport = lazy(() => import('./SlateExport'))
SlateExport.what = 'Export'

// 3D's files alone ("Ready to make?" opens them); in Export they are a card of their own.
const SolidExport = lazy(() => import('../solid/SolidExport'))
SolidExport.what = '3D and fabrication'

const titles = { export: 'Export', embed: 'Embed', solids: '3D and fabrication' }

/** Export and Embed, opened from the slate menu (their only place; the slate settings hold neither). */
export default function SlateOutputDialog({ slate, getOrientation, onExport, editable = true }) {
  const [open, setOpen] = useAtom(slateOutputOpen)
  const setAsked = useSetAtom(exportFormatAsked)
  const close = () => { setOpen(null); setAsked(null) }
  // Export is wide (Download and Send to side by side, one above the other on a phone), Embed narrow; the width holds while the dialog closes.
  const [shown, setShown] = useState(open)
  if (open && open !== shown) setShown(open)
  const wide = (open || shown) !== 'embed'
  return <Dialog open={Boolean(open)} onClose={close} fullWidth maxWidth={wide ? 'md' : 'xs'} aria-labelledby="sb-slate-output-title">
    {/* The title and its close on one line, and the same space above it as beside and below what follows. */}
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 3, pr: 2, pt: 2, pb: 0.5 }}>
      <DialogTitle id="sb-slate-output-title" sx={{ p: 0, flex: 1, minWidth: 0 }}>{titles[open || shown]}</DialogTitle>
      <Tooltip title="Close"><IconButton aria-label="Close" onClick={close}><CloseIcon /></IconButton></Tooltip>
    </Box>
    <DialogContent sx={{ pt: 1 }}>
      {open === 'export' && <Suspense fallback={null}><SlateExport slate={slate} onExport={onExport} editable={editable} /></Suspense>}
      {open === 'solids' && <Suspense fallback={null}><SolidExport alone slate={slate} editable={editable} /></Suspense>}
      {open === 'embed' && <SlateEmbed slate={slate} getOrientation={getOrientation} />}
    </DialogContent>
  </Dialog>
}

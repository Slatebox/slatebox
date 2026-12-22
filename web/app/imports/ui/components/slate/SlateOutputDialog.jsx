import React, { Suspense, useState } from 'react'
import { useAtom } from 'jotai'
import { Dialog, DialogContent, DialogTitle, IconButton, Tooltip } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import SlateEmbed from './SlateEmbed'
import { slateOutputOpen } from '../../jotai/atoms'
import { lazyInside as lazy } from '../../common/guarded'

// Export (PDF, PowerPoint, images, diagram files) loads when the dialog first opens on it: a slate opening never needs it.
const SlateExport = lazy(() => import('./SlateExport'))
SlateExport.what = 'Export'

const titles = { export: 'Export', embed: 'Embed' }

/** Export and Embed, opened from the slate menu (their only place; the slate settings hold neither). */
export default function SlateOutputDialog({ slate, getOrientation, onExport }) {
  const [open, setOpen] = useAtom(slateOutputOpen)
  const close = () => setOpen(null)
  // Export is wide (Download and Send to side by side, one above the other on a phone), Embed narrow; the width holds while the dialog closes.
  const [shown, setShown] = useState(open)
  if (open && open !== shown) setShown(open)
  const wide = (open || shown) === 'export'
  return <Dialog open={Boolean(open)} onClose={close} fullWidth maxWidth={wide ? 'md' : 'xs'} aria-labelledby="sb-slate-output-title">
    <DialogTitle id="sb-slate-output-title" sx={{ pr: 6 }}>{titles[open]}</DialogTitle>
    <Tooltip title="Close"><IconButton aria-label="Close" onClick={close} sx={{ position: 'absolute', right: 8, top: 8 }}><CloseIcon /></IconButton></Tooltip>
    <DialogContent>
      {open === 'export' && <Suspense fallback={null}><SlateExport slate={slate} onExport={onExport} /></Suspense>}
      {open === 'embed' && <SlateEmbed slate={slate} getOrientation={getOrientation} />}
    </DialogContent>
  </Dialog>
}

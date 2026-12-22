// The canvas's Facts and sources button and panel (FactsPanel.jsx), loaded only when first opened: a slate without
// facts never shows the button, and a first slate never carries the panel (scripts/client-lazy-modules.test.mjs).
import React, { Suspense, useState } from 'react'
import Button from '@mui/material/Button'
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined'
import { FACTS_WORDS } from './factsModel.mjs'
import { lazy } from '../../common/guarded'

const FactsPanel = lazy(() => import('./FactsPanel'))
FactsPanel.what = FACTS_WORDS.open

export default function LazyFactsPanel({ shareId, canEdit = false, version = 0, sx = null }) {
  const [open, setOpen] = useState(false)
  const [asked, setAsked] = useState(false)
  return (
    <>
      <Button size="small" variant="contained" color="inherit" startIcon={<FactCheckOutlinedIcon aria-hidden />}
        onClick={() => { setAsked(true); setOpen((now) => !now) }} aria-pressed={open} data-facts-open=""
        sx={{ position: 'absolute', left: 16, bottom: 72, zIndex: 5, bgcolor: 'background.paper', textTransform: 'none', ...sx }}>
        {FACTS_WORDS.open}
      </Button>
      {asked && (
        <Suspense fallback={null}>
          <FactsPanel open={open} onClose={() => setOpen(false)} shareId={shareId} canEdit={canEdit} version={version} />
        </Suspense>
      )}
    </>
  )
}

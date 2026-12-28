import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import { loadStarter } from '../../../api/common/make/starters.mjs'
import StarterPage from './StarterPage'

/** A finished design on its mat, drawn from its own notes as the page draws one that is picked; one that is no starter here is drawn as the library does (otherwise). */
export default function ReadyDesign({ card, otherwise }) {
  const [page, setPage] = useState(undefined)
  useEffect(() => {
    let live = true
    loadStarter(card.slug.replace(/^design-/, '')).then((starter) => { if (live) setPage(starter?.pages?.[0] ?? null) }).catch(() => { if (live) setPage(null) })
    return () => { live = false }
  }, [card.slug])
  if (page === undefined) return null
  if (!page) return otherwise
  const { width, height } = page.shape
  return <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
    <Box sx={{ width: `${Math.min(84, (63 * width) / height)}%`, boxShadow: '0 1px 2px rgb(20 40 30 / 16%), 0 8px 20px rgb(20 40 30 / 16%)' }}><StarterPage page={page} /></Box>
  </Box>
}

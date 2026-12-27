import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { CARD } from '../../../api/common/card-tokens.mjs'
import { PAGE_FORMATS, fileWords } from '../../../api/common/design/page-file.mjs'
import { readPages } from '../../../api/common/design/pages.mjs'
import { missingPicturesWords } from '../../common/slatePicture.mjs'
import useNewest from './useNewest.mjs'
import PageFindings from './PageFindings'
import { useEmptyPhotoLine } from './EmptyPhotoLine'
import { SizesDiffer } from './SizesCard'

// Two cards a sentence about a page ends in: "is it ready to print?" (what the check found, with Fix) and "download it" (the page's
// own file, at its exact size, drawn here as the page bar's Download draws it). args.page names the page.
const slateHere = () => (typeof window === 'undefined' ? null : window.slate ?? null)
const card = { mt: 0.5, p: `${CARD.padDense}px`, border: '1px solid', borderColor: 'divider', borderRadius: `${CARD.radius}px`, bgcolor: 'background.paper', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: `${CARD.gap}px` }

const pageOf = (slate, id) => readPages((slate?.v2 ?? slate)?.getAllNodes?.().map(({ options }) => ({ options })) ?? []).find((one) => one.id === id) ?? null
const Gone = () => <Typography variant="body2" role="status">That page is not on the slate any more.</Typography>

// ("Ready. I found nothing wrong." is not said of a page whose story has another day on it)
const Found = ({ slate, page, photos = true }) => <SizesDiffer slate={slate} pageId={page.id}>{(differ) => <PageFindings slate={slate} pageId={page.id} quiet={differ} photos={photos} />}</SizesDiffer>

export function DesignCheckCard({ intent }) {
  const slate = slateHere(), page = pageOf(slate, intent?.args?.page), ref = useNewest()
  return <Box ref={ref} component="section" aria-label="What the check found" data-chat-card="design-check" sx={card}>{page ? <Found slate={slate} page={page} /> : <Gone />}</Box>
}

export function DesignFileCard({ intent }) {
  const slate = slateHere(), page = pageOf(slate, intent?.args?.page), print = Boolean(intent?.args?.print), ref = useNewest()
  const asked = PAGE_FORMATS.some(({ id }) => id === intent?.args?.format) ? intent.args.format : null
  const [format, setFormat] = useState(asked ?? (page?.size.unit === 'px' ? 'png' : 'pdf'))
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const [error, setError] = useState('')
  const empty = useEmptyPhotoLine(slate, { alone: !page?.set })
  if (!page) return <Box component="section" aria-label="Download the page" data-chat-card="design-file" sx={card}><Gone /></Box>
  async function download() {
    setBusy(true); setDone(''); setError('')
    try {
      const { downloadPages } = await import('./pageDownload.mjs')
      const { missing, says } = await downloadPages(slate.v2 ?? slate, [page], { format, slateName: slate.options?.name })
      setDone(['Downloaded.', missingPicturesWords(missing), says].filter(Boolean).join(' '))
    } catch (problem) { setError(problem?.message || 'The file could not be made. Try again.') }
    setBusy(false)
  }
  const label = PAGE_FORMATS.find(({ id }) => id === format).label
  return <Box ref={ref} component="section" aria-label="Download the page" data-chat-card="design-file" data-format={format} sx={card}>
    {!print && <ToggleButtonGroup size="small" exclusive value={format} aria-label="Kind of file" onChange={(_, next) => next && (setFormat(next), setDone(''), setError(''))} sx={{ '& .MuiToggleButton-root': { px: 1.5, py: 0.25, minHeight: 36, textTransform: 'none' } }}>
      {PAGE_FORMATS.map(({ id, label: name }) => <ToggleButton key={id} value={id}>{name}</ToggleButton>)}
    </ToggleButtonGroup>}
    <Typography variant="body2" color="text.secondary" data-file-words="">{page.name}: {fileWords(page, format)}</Typography>
    <Found slate={slate} page={page} photos={false} />
    <Button variant="contained" disabled={busy} onClick={() => empty.ask([page], download)} sx={{ justifySelf: 'start', minHeight: 36, borderRadius: 5, textTransform: 'none' }} data-design-download="">{busy ? 'Drawing it…' : `Download ${label}`}</Button>
    {empty.line}
    {done && <Typography variant="body2" role="status">{done}</Typography>}
    {error && <Typography variant="body2" role="alert" color="error.main">{error}</Typography>}
  </Box>
}

import React, { useCallback, useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import executeSlateOperations from '../../../api/client/executeSlateOperations'
import { waitsForPhoto } from '../../../api/common/design/empty-place.mjs'
import { plainError } from '../../../api/common/plain-error.mjs'
import { findingsOn } from './findings.mjs'

// What the check found on a page, each with the press that puts it right (findings.mjs): under a message in Ask Slatebox, and in
// the page bar's Download, so nobody hands a page over without having been told.
const reason = (error) => plainError(error, 'That did not work. Try again.')

/** quiet: nothing at all when there is nothing to say (the Download panel); name: which page this is, among several. rest: false where stand-ins and empty photo places are told of as the file is asked for (UnfinishedLine.jsx), so they are not said twice. */
export default function PageFindings({ slate, pageId, quiet: calm = false, name = null, rest = true }) {
  const engine = slate?.v2 ?? slate
  const [found, setFound] = useState(undefined) // undefined: looking; null: the page is gone
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const live = useRef(true)
  const look = useCallback(async () => {
    try { const now = engine ? await findingsOn(engine, pageId) : null; if (live.current) setFound(now) } catch (problem) { if (live.current) setError(reason(problem)) }
  }, [engine, pageId])
  useEffect(() => { live.current = true; look(); return () => { live.current = false } }, [look])

  async function fix(one, i) {
    setBusy(i); setError('')
    try {
      await executeSlateOperations({ slate, plan: { message: one.fix.label, operations: one.fix.operations }, userMessage: one.fix.label, as: 'own' })
      await new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)) })
      await look()
    } catch (problem) { setError(reason(problem)) }
    setBusy(null)
  }
  const show = (one) => { const node = engine?.getNode?.(one.noteIds[0]); if (node) engine.selectNode?.(node.id ?? one.noteIds[0]) }
  const small = { fontSize: 13, lineHeight: 1.45 }
  if (error && !found) return <Typography role="alert" color="error.main" sx={small}>{error}</Typography>
  if (found === undefined) return calm ? null : <Typography role="status" color="text.secondary" sx={small}>Looking at it…</Typography>
  if (found === null) return <Typography role="status" color="text.secondary" sx={small}>That page is not on the slate any more.</Typography>
  const waits = (one) => one.standIns || one.code === 'empty_slot' && waitsForPhoto(engine?.getNode?.(one.noteIds[0])?.options)
  const { unchecked } = found, issues = rest ? found.issues : found.issues.filter((one) => !waits(one)), quiet = calm || issues.length < found.issues.length
  if (quiet && !issues.length && !unchecked.length) return null
  return <Box data-page-findings={issues.length} sx={{ display: 'grid', gap: 1, gridTemplateColumns: 'minmax(0, 1fr)' }}>
    {name && <Typography sx={{ ...small, fontWeight: 700 }}>{name}</Typography>}
    {!issues.length && <Box role="status" sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', ...small }}><CheckCircleOutlineIcon color="success" sx={{ fontSize: 18, mt: '1px' }} aria-hidden /><span>{unchecked.length ? 'Nothing wrong in what I can check.' : found.paper ? 'I found nothing wrong on the page.' : 'Ready. I found nothing wrong.'}</span></Box>}
    {issues.length > 0 && <Box component="ul" aria-label="What to look at" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 1 }}>
      {issues.map((one, i) => <Box component="li" key={`${one.code} ${one.noteIds.join()}`} data-page-finding={one.code} sx={{ display: 'grid', gridTemplateColumns: '18px minmax(0, 1fr) auto', columnGap: 1, alignItems: 'start', ...small }}>
        <ErrorOutlineIcon color={one.level === 'stop' ? 'error' : 'warning'} sx={{ fontSize: 18, mt: '1px' }} aria-hidden />
        <Box component="span" sx={{ overflowWrap: 'anywhere' }}>{one.message}{one.fix && !one.fix.operations.length ? ` ${one.fix.label}` : ''}</Box>
        {one.fix?.operations.length
          ? <Button size="small" variant="outlined" disabled={busy !== null} onClick={() => fix(one, i)} aria-label={`Fix: ${one.message}`} title={one.fix.label} sx={{ minHeight: 32, minWidth: 0, px: 1.25, py: 0, borderRadius: 4, textTransform: 'none' }} data-page-fix="">Fix</Button>
          : <Button size="small" onClick={() => show(one)} aria-label={`Show ${one.message}`} sx={{ minHeight: 32, minWidth: 0, px: 1.25, py: 0, borderRadius: 4, textTransform: 'none' }} data-page-show="">Show</Button>}
      </Box>)}
    </Box>}
    {unchecked.map((line) => <Typography key={line} color="text.secondary" sx={small} data-page-unchecked="">{line}</Typography>)}
    {error && <Typography role="alert" color="error.main" sx={small}>{error}</Typography>}
  </Box>
}

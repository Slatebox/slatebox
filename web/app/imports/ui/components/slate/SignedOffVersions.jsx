// Versions › Signed off: a slate's signed-off versions (server/attestations), newest first, each
// with who signed it off, when, their note, the hash, a flag when the reviewer changed the slate
// themselves, the public page that checks a file, and the files (JSON, picture, PDF, evidence
// bundle; Send to compliance tool where enterprise code fills attestation.sendEvidence). Free for
// everyone. Restore puts a signed-off version back, with its security properties (versions.putBack).
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import CircularProgress from '@mui/material/CircularProgress'
import Link from '@mui/material/Link'
import Stack from '@mui/material/Stack'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import VerifiedOutlined from '@mui/icons-material/VerifiedOutlined'
import ContentCopy from '@mui/icons-material/ContentCopy'
import EnterpriseSlot from '../../common/EnterpriseSlot'
import ImportedFrom from './ImportedFrom'
import ReasonHint from '../selfhost/ReasonHint'
import { OWN_CHANGE_NO_CHIP, OWN_CHANGE_UNCONFIRMED_CHIP, STATEMENT_NOTE, hiddenFromSigner, ownChangeWords, questionsNotice, saversWords, selfReviewTooltip } from '/imports/api/common/sign-off-words.mjs'

const when = (iso) => new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })

export function restorableSlate(json) {
  const doc = JSON.parse(json)
  if (doc?.format !== 'slatebox.slate' || !doc.slate) throw new Error('Not a Slatebox slate file.')
  return JSON.stringify({ options: doc.slate.options || {}, nodes: doc.slate.nodes || [] })
}

export default function SignedOffVersions({ shareId, open, canRestore, busy = false, onRestore, onMarkReviewed, reloadKey }) {
  const [state, setState] = useState({ loading: true })
  const [copied, setCopied] = useState('')
  const [failed, setFailed] = useState('')
  const restoring = useRef(false)
  const [waits, setWaits] = useState('')
  const failedAt = useRef(null)
  useEffect(() => { if (failed) failedAt.current?.scrollIntoView?.({ block: 'nearest' }) }, [failed])

  useEffect(() => {
    if (!open || !shareId) return undefined
    let live = true
    setState({ loading: true })
    setFailed('')
    Meteor.callAsync('attestations.list', { shareId })
      .then((result) => live && setState({ loading: false, result }))
      .catch((error) => live && setState({ loading: false, error: error.reason || error.message }))
    return () => { live = false }
  }, [open, shareId, reloadKey])

  async function restore(id) {
    if (restoring.current || busy) return
    restoring.current = true
    setWaits(id)
    setFailed('')
    try {
      // (the server puts it back, with its security properties; what is read here says what it changes on this page)
      await onRestore({ attestationId: id }, async () => restorableSlate((await Meteor.callAsync('attestations.content', { attestationId: id })).json))
    } catch (error) {
      setFailed(error.reason || error.message)
    } finally {
      restoring.current = false
      setWaits('')
    }
  }

  async function copy(hash) {
    try {
      await navigator.clipboard.writeText(hash)
      setCopied(hash)
    } catch { /* the hash stays on screen to copy by hand */ }
  }

  if (state.loading) return <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress size={28} /></Box>
  if (state.error) return <Alert severity="error" sx={{ m: 2 }}>{state.error}</Alert>
  const { result } = state
  const list = result?.attestations || []
  return (
    <Box sx={{ py: { xs: 1, sm: 2 } }}>
      {/* above the list, which stays: they can try again. Brought into view from far down it. */}
      {failed && <Alert severity="error" sx={{ mb: 2 }} ref={failedAt}>{failed}</Alert>}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }} justifyContent="space-between" sx={{ mb: 2 }}>
        <Typography variant="body2" color="text.secondary">
          {result.current.reviewed
            ? 'The slate as saved now is signed off.'
            : list.length ? 'The slate changed since its last sign-off.' : 'No version of this slate is signed off yet.'}
          {' '}Records are kept {result.keptDays ? `for ${Math.round(result.keptDays / 30.4)} months` : 'until you remove them'}.
        </Typography>
        {onMarkReviewed && !result.current.reviewed && (
          <Button variant="contained" size="small" startIcon={<VerifiedOutlined />} onClick={onMarkReviewed}>Mark as reviewed</Button>
        )}
      </Stack>
      {!result.chain.ok && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Sign-off {result.chain.problem?.seq} does not check out: a record was changed or removed after it was written.
        </Alert>
      )}
      {/* Once a version is signed off, on a self-hosted server and for its administrator only: the Do more sheet on audit-ready architecture. */}
      {list.length > 0 && <ReasonHint reason="audit" sx={{ mb: 2 }} />}
      <Stack spacing={1.5}>
        {list.map((item) => (
          <Box key={item.attestationId} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2 }} data-testid="signed-off-version">
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <VerifiedOutlined color="success" fontSize="small" />
              <Typography fontWeight={650}>{item.reviewer.name}</Typography>
              <Typography color="text.secondary" variant="body2">{when(item.reviewedAt)}</Typography>
              <Chip size="small" label={`Revision ${item.revision}`} />
              {item.selfReview && (
                <Tooltip title={selfReviewTooltip(item)}>
                  <Chip size="small" color="warning" label="Reviewed own change" />
                </Tooltip>
              )}
              {(item.ownChange === 'unconfirmed' || item.ownChange === 'no') && (
                <Tooltip title={ownChangeWords(item)}>
                  {/* read in full on a phone: the words go on a second line, never cut */}
                  <Chip size="small" variant="outlined" data-testid="own-change-chip" label={item.ownChange === 'no' ? OWN_CHANGE_NO_CHIP : OWN_CHANGE_UNCONFIRMED_CHIP} sx={{ maxWidth: '100%', height: 'auto', minHeight: 24, '& .MuiChip-label': { whiteSpace: 'normal', py: 0.25 } }} />
                </Tooltip>
              )}
            </Stack>
            <Typography sx={{ mt: 1, whiteSpace: 'pre-wrap' }}>{item.note}</Typography>
            {item.statement && (
              <Typography variant="body2" sx={{ mt: 0.5 }}>{item.reviewer.name} states: “{item.statement}” <Typography component="span" variant="body2" color="text.secondary">{STATEMENT_NOTE}</Typography></Typography>
            )}
            {questionsNotice(item) && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{questionsNotice(item)}</Typography>}
            {saversWords(item) && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {saversWords(item).label} {saversWords(item).text.replace(/\.$/, '')}.
              </Typography>
            )}
            <ImportedFrom imported={item.imported} sx={{ mt: 0.5 }} />
            {item.sources?.length > 0 && (
              <Box sx={{ mt: 0.5 }}>
                {item.sources.map((s) => (
                  <Typography key={s.url} variant="body2"><Link href={s.url} target="_blank" rel="noopener noreferrer">{s.label ? `${s.label}: ` : ''}{s.kind === 'commit' ? `commit ${s.sha.slice(0, 10)}` : s.url}</Link></Typography>
                ))}
              </Box>
            )}
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
              <Typography variant="caption" sx={{ fontFamily: 'ui-monospace, monospace', overflowWrap: 'anywhere' }}>SHA-256 {item.contentHash}</Typography>
              <Tooltip title={copied === item.contentHash ? 'Copied' : 'Copy the hash'}>
                <Button size="small" aria-label="Copy the hash" onClick={() => copy(item.contentHash)} sx={{ minWidth: 0 }}><ContentCopy fontSize="inherit" /></Button>
              </Tooltip>
            </Stack>
            <Stack direction="row" spacing={1} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
              <Button size="small" variant="outlined" href={item.verifyUrl} target="_blank" rel="noopener">Check page</Button>
              {item.downloads && (
                <>
                  <Button size="small" variant="outlined" href={item.downloads['evidence.zip']}>Evidence bundle</Button>
                  <Button size="small" href={item.downloads['report.pdf']}>PDF</Button>
                  <Button size="small" href={item.downloads['picture.png']}>PNG</Button>
                  {item.downloads['slate.json'] && <Button size="small" href={item.downloads['slate.json']}>JSON</Button>}
                </>
              )}
              {canRestore && !item.slateDeleted && <Button size="small" disabled={busy || Boolean(waits)} onClick={() => restore(item.attestationId)}>{waits === item.attestationId ? 'Restoring…' : 'Restore'}</Button>}
            </Stack>
            {hiddenFromSigner(item) && <Typography variant="body2" sx={{ mt: 1 }} data-hidden-from-signer="">{hiddenFromSigner(item)}</Typography>}
            {item.filesNote && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{item.filesNote}</Typography>}
            {item.downloads && !item.downloads['slate.json'] && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>The full file is available to people who can edit the slate.</Typography>
            )}
            {/* Send to compliance tool (enterprise/client/SendToCompliance.jsx): only where enterprise code runs */}
            {item.downloads && !item.slateDeleted && (
              <Box sx={{ '&:not(:empty)': { mt: 1.5 } }}><EnterpriseSlot name="attestation.sendEvidence" attestationId={item.attestationId} /></Box>
            )}
          </Box>
        ))}
      </Stack>
    </Box>
  )
}

// Facts and sources (infographics-as-native-slates spec §2.8): a side panel over any slate whose notes carry facts
// (cite). It lists each fact with its source, flags a number without a confirmed source, lets the person change a number
// or its source (infographics.facts.update: one ordinary edit to the notes that cite it, nothing laid out again), and
// asks the agent to re-lay out from the facts (infographics.relayout), always a suggestion kept or discarded on the
// slate. Replaces the write-back listener: editing a note on the slate is ordinary editing.
import React, { useCallback, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Drawer from '@mui/material/Drawer'
import IconButton from '@mui/material/IconButton'
import Link from '@mui/material/Link'
import Alert from '@mui/material/Alert'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { FACTS_WORDS, countLine, factRowsOf, factsErrorText, updateInput } from './factsModel.mjs'

// The slate's revision as the server has it now (infographics.facts.get answers with it; there is no slates.get method
// over DDP, so asking that one left expectedRevision out and every Save was refused: walk 2026-12-07).
async function revisionOf(shareId, answer) {
  if (Number.isInteger(answer?.revision)) return answer.revision
  try {
    const read = await Meteor.callAsync('infographics.facts.get', { shareId })
    return Number.isInteger(read?.revision) ? read.revision : undefined
  } catch {
    return undefined
  }
}

function FactRow({ row, shareId, canEdit, onSaved }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const start = () => {
    setDraft({ display: row.display, sourceUrl: row.source?.href || '', sourceTitle: row.source?.title || '' })
    setError(null)
    setEditing(true)
  }
  const save = async () => {
    const first = updateInput({ shareId, row, draft, expectedRevision: await revisionOf(shareId) })
    if (!first) { setEditing(false); return }
    if (first.error) { setError(first.error); return }
    setBusy(true)
    setError(null)
    try {
      try {
        await Meteor.callAsync('infographics.facts.update', first)
      } catch (err) {
        // the slate moved on (someone, or the canvas, saved): read its revision again and make the one edit once more
        if ((err?.error ?? err?.code) !== 'slate_changed') throw err
        await Meteor.callAsync('infographics.facts.update', { ...first, expectedRevision: await revisionOf(shareId) })
      }
      setEditing(false)
      onSaved?.()
    } catch (err) {
      setError(factsErrorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Box component="li" data-fact={row.id} data-fact-status={row.status} sx={{ py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
        <Typography component="span" sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }} data-fact-display="">{row.display}</Typography>
        <Typography component="span" variant="body2" sx={{ flex: '1 1 160px' }}>{row.text}</Typography>
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5, flexWrap: 'wrap' }}>
        <Typography component="span" variant="caption" data-fact-source="" sx={{
          color: "text.secondary"
        }}>
          {row.source?.href ? <Link href={row.source.href} target="_blank" rel="noopener noreferrer nofollow">{row.source.title}</Link> : row.source?.title || ''}
        </Typography>
        {row.flagged && <Chip size="small" color="warning" label={row.flag} data-fact-flag="" />}
        {canEdit && !editing && <Button size="small" onClick={start} data-fact-edit="">{FACTS_WORDS.edit}</Button>}
      </Box>
      {editing && (
        <Box sx={{ display: 'grid', gap: 1, mt: 1 }}>
          <TextField size="small" label={FACTS_WORDS.number} value={draft.display ?? ''} onChange={(e) => setDraft({ ...draft, display: e.target.value })} slotProps={{
            htmlInput: { maxLength: 80, 'data-fact-input': 'display' }
          }} />
          <TextField size="small" label={FACTS_WORDS.sourceUrl} value={draft.sourceUrl ?? ''} onChange={(e) => setDraft({ ...draft, sourceUrl: e.target.value })} slotProps={{
            htmlInput: { maxLength: 500, 'data-fact-input': 'url' }
          }} />
          <TextField size="small" label={FACTS_WORDS.sourceTitle} value={draft.sourceTitle ?? ''} onChange={(e) => setDraft({ ...draft, sourceTitle: e.target.value })} slotProps={{
            htmlInput: { maxLength: 160, 'data-fact-input': 'title' }
          }} />
          {error && <Alert severity="warning">{error}</Alert>}
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button size="small" variant="contained" onClick={save} disabled={busy} data-fact-save="">{FACTS_WORDS.save}</Button>
            <Button size="small" onClick={() => setEditing(false)} disabled={busy}>{FACTS_WORDS.cancel}</Button>
          </Box>
        </Box>
      )}
    </Box>
  );
}

/**
 * open      whether the panel shows
 * shareId   the slate
 * canEdit   whether this person may change the slate (an editor)
 * version   anything that changes when the slate changes (the facts are read again)
 */
export default function FactsPanel({ open, onClose, shareId, canEdit = false, version = 0 }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [relayout, setRelayout] = useState(null)
  const [stamp, setStamp] = useState(0)
  const reload = useCallback(() => setStamp((n) => n + 1), [])

  useEffect(() => {
    if (!open || !shareId) return undefined
    let gone = false
    Meteor.callAsync('infographics.facts.get', { shareId }).then(
      (answer) => { if (!gone) { setRows(factRowsOf(answer)); setError(null) } },
      (err) => { if (!gone) setError(factsErrorText(err)) },
    )
    return () => { gone = true }
  }, [open, shareId, version, stamp])

  const askRelayout = async () => {
    setRelayout('busy')
    try {
      const answer = await Meteor.callAsync('infographics.relayout', { shareId })
      setRelayout(answer?.outcome === 'suggested' ? 'done' : 'failed')
    } catch (err) {
      setRelayout(factsErrorText(err))
    }
  }

  return (
    <Drawer anchor="right" open={open} onClose={onClose} variant="persistent"
      slotProps={{
        paper: { sx: { width: { xs: '100%', sm: 380 }, p: 2, pt: 1.5 }, 'data-facts-panel': '', role: 'complementary', 'aria-labelledby': 'facts-panel-heading' }
      }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography id="facts-panel-heading" variant="subtitle1" component="h2" sx={{ fontWeight: 700, flex: 1 }}>{FACTS_WORDS.heading}</Typography>
        <IconButton onClick={onClose} aria-label={FACTS_WORDS.close} size="small"><CloseIcon fontSize="small" /></IconButton>
      </Box>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mb: 1
        }}>{FACTS_WORDS.note}</Typography>
      {error && <Alert severity="warning" sx={{ mb: 1 }}>{error}</Alert>}
      {rows && <Typography variant="caption" data-facts-count="" sx={{
        color: "text.secondary"
      }}>{rows.length ? countLine(rows) : FACTS_WORDS.empty}</Typography>}
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, overflowY: 'auto', flex: 1 }}>
        {(rows || []).map((row) => <FactRow key={row.id} row={row} shareId={shareId} canEdit={canEdit} onSaved={reload} />)}
      </Box>
      {canEdit && rows?.length > 0 && (
        <Box sx={{ pt: 1.5, borderTop: 1, borderColor: 'divider' }}>
          <Button variant="outlined" size="small" onClick={askRelayout} disabled={relayout === 'busy'} data-facts-relayout="">{FACTS_WORDS.relayout}</Button>
          <Typography
            variant="caption"
            component="p"
            sx={{
              color: "text.secondary",
              mt: 0.75
            }}>
            {({ done: FACTS_WORDS.relayoutDone, failed: FACTS_WORDS.relayoutFailed, busy: FACTS_WORDS.relayoutNote })[relayout] || relayout || FACTS_WORDS.relayoutNote}
          </Typography>
        </Box>
      )}
    </Drawer>
  );
}

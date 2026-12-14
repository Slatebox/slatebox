// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Listening bar, for the person who started the agent: a "Listening" badge with how long and
// (Slatebox Cloud) the minutes left, Pause or Resume, Stop (the agent then adds its recap), Undo last,
// Undo everything (after a confirm), the speakers heard with Opt out for each, a box to tell the
// agent what to change, Tell the room again (to share the opt-out page), and Catch up after agents
// were paused. Its line is announced (aria-live) and every control is a button the keyboard reaches. Once a call ended,
// offer is what the bar offers under its closing sentence (TryEndOffer: a free try that ran out, growth tick 45).
// ListeningBadge is what everyone else with the slate open sees: read-only.
import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import Paper from '@mui/material/Paper'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { LIMITS } from '../../common/live/protocol.mjs'
import { UI_WORDS, liveWords } from '../../common/live/words.mjs'
import CatchUpPrompt from './CatchUpPrompt'
import { copyText } from './TellTheRoom'
import { CornerDockItem, DOCK_ORDER } from '/imports/ui/components/CanvasCornerDock'

const HIDDEN = { position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }
// In the canvas's corner dock (CanvasCornerDock.jsx); this fixed place only where a page shows no dock.
const PLACE = { position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 136px)', zIndex: 1250 }

function Dot({ paused }) {
  return <Box component="span" aria-hidden sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: paused ? 'warning.main' : 'error.main', display: 'inline-block', mr: 1 }} />
}

export default function ListeningBar({ bar, cloud, notice, offer = null, onPause, onResume, onStop, onUndo, onUndoAll, onOptOut, onInstruct, onCatchUp, onClose }) {
  const words = liveWords({ cloud })
  const [confirm, setConfirm] = useState(false)
  const [text, setText] = useState('')
  const [shared, setShared] = useState(null)
  const undoAllDialog = (
    <Dialog open={confirm} onClose={() => setConfirm(false)} aria-labelledby="live-undo-all-title">
      <DialogTitle id="live-undo-all-title">{UI_WORDS.undoAllTitle}</DialogTitle>
      <DialogContent><DialogContentText>{UI_WORDS.undoAllBody}</DialogContentText></DialogContent>
      <DialogActions>
        <Button onClick={() => setConfirm(false)} autoFocus>{UI_WORDS.undoAllKeep}</Button>
        <Button color="error" onClick={() => { setConfirm(false); onUndoAll() }}>{UI_WORDS.undoAllConfirm}</Button>
      </DialogActions>
    </Dialog>
  )
  if (bar.ended) {
    return (
      <CornerDockItem order={DOCK_ORDER.live} fallback={PLACE}>
      <Paper elevation={4} sx={{ p: 1.5, maxWidth: 380, display: 'grid', gap: 1 }} role="region" aria-label={UI_WORDS.barLabel}>
        <Typography role="status" aria-live="polite" variant="body2">{bar.ended}</Typography>
        {bar.note && <Typography role="status" aria-live="polite" variant="body2">{bar.note}</Typography>}
        {offer}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {bar.controls?.undoAll && <Button size="small" onClick={() => setConfirm(true)} data-live-undo-all="">{words.undoAll}</Button>}
          <Button size="small" onClick={onClose}>{UI_WORDS.close}</Button>
        </Box>
        {undoAllDialog}
      </Paper>
      </CornerDockItem>
    )
  }
  const c = bar.controls
  const paused = c.resume
  function send(e) {
    e.preventDefault()
    if (!text.trim()) return
    onInstruct(text)
    setText('')
  }
  async function tellAgain() {
    setShared(await copyText(notice))
  }
  return (
    <CornerDockItem order={DOCK_ORDER.live} fallback={PLACE}>
      <Paper elevation={4} sx={{ p: 1.5, width: 380, maxWidth: '100%', display: 'grid', gap: 1 }}
        role="region" aria-label={UI_WORDS.barLabel} data-live-bar="">
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.5 }}>
          <Typography variant="subtitle2" component="p" sx={{ display: 'flex', alignItems: 'center' }}>
            <Dot paused={paused} />{bar.label}{bar.elapsed ? ` ${UI_WORDS.elapsed(bar.elapsed)}` : ''}
          </Typography>
          {/* the state is announced when it changes, not the clock every second */}
          <Box component="span" role="status" aria-live="polite" sx={HIDDEN}>{`${UI_WORDS.barLabel}: ${bar.label}`}</Box>
          {bar.minutes && <Typography
            variant="caption"
            sx={{
              color: "text.secondary",
              ml: 'auto'
            }}>{bar.minutes}</Typography>}
        </Box>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {c.pause && <Button size="small" variant="outlined" onClick={onPause}>{words.pause}</Button>}
          {c.resume && <Button size="small" variant="contained" onClick={onResume}>{words.resume}</Button>}
          <Button size="small" variant="outlined" color="error" onClick={onStop} data-live-stop="">{words.stop}</Button>
          <Button size="small" onClick={onUndo} disabled={!c.undo} data-live-undo="">{words.undoLast}</Button>
          <Button size="small" onClick={() => setConfirm(true)} disabled={!c.undoAll}>{words.undoAll}</Button>
        </Box>
        {bar.catchUp && <CatchUpPrompt onCatchUp={onCatchUp} />}
        {bar.message && <Typography variant="body2" role="status" aria-live="polite">{bar.message}</Typography>}
        <Box>
          <Typography variant="caption" component="p" sx={{
            color: "text.secondary"
          }}>{UI_WORDS.speakers}</Typography>
          {bar.speakers.length
            ? (
              <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                {bar.speakers.map((s) => (
                  <li key={s.label}>
                    <Chip size="small" label={s.out ? `${s.label} · ${UI_WORDS.optedOut}` : s.label} />
                    {!s.out && c.optOut && (
                      <Button size="small" sx={{ minWidth: 0, px: 0.75 }} onClick={() => onOptOut(s.label)} aria-label={UI_WORDS.optOutOf(s.label)}>{UI_WORDS.optOut}</Button>
                    )}
                  </li>
                ))}
              </Box>
            )
            : <Typography variant="caption" component="p">{UI_WORDS.noSpeakers}</Typography>}
        </Box>
        {c.instruct && (
          <Box component="form" onSubmit={send} sx={{ display: 'flex', gap: 0.5 }}>
            <TextField size="small" fullWidth label={UI_WORDS.instructLabel} placeholder={words.steerPlaceholder} value={text}
              onChange={(e) => setText(e.target.value)} slotProps={{
              htmlInput: { maxLength: LIMITS.instruction }
            }} />
            <Button type="submit" size="small" disabled={!text.trim()}>{UI_WORDS.send}</Button>
          </Box>
        )}
        {bar.optoutPath && (
          <Box sx={{ display: 'grid', gap: 0.5 }}>
            <Button size="small" onClick={tellAgain} sx={{ justifySelf: 'start' }}>{UI_WORDS.tellAgain}</Button>
            {shared === null && <Typography variant="caption" sx={{
              color: "text.secondary"
            }}>{UI_WORDS.optOutReady}</Typography>}
            {shared !== null && <Typography variant="caption" role="status">{shared ? UI_WORDS.toldAgain : UI_WORDS.copyFailed}</Typography>}
            {shared === false && <TextField size="small" value={notice} multiline slotProps={{ input: { readOnly: true } }} onFocus={(e) => e.target.select()} label={UI_WORDS.noticeLabel} />}
          </Box>
        )}
        {undoAllDialog}
      </Paper>
    </CornerDockItem>
  );
}

/** What everyone else with the slate open sees while the agent listens: read-only. */
export function ListeningBadge({ badge }) {
  return (
    <CornerDockItem order={DOCK_ORDER.live} fallback={PLACE}>
      <Paper elevation={2} sx={{ px: 1.5, py: 0.75, maxWidth: 380 }} data-live-badge="">
        <Typography variant="body2" role="status" aria-live="polite" sx={{ display: 'flex', alignItems: 'center' }}>
          <Dot paused={badge.paused} />{badge.text}
        </Typography>
      </Paper>
    </CornerDockItem>
  )
}

/** A ticking clock for the bar's elapsed time (once a second while listening). */
export function useTick(on) {
  const [, setNow] = useState(0)
  useEffect(() => {
    if (!on) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [on])
}

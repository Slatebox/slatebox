// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// An agent place's card, beside the menu it was picked from: the same action card chat makes (one record,
// the same approver rule and audit), shown before anything leaves Slatebox. It says what is sent, what it
// costs and where the result lands; Approve sends it. When the agent may see only what is typed to it, the
// card first asks what it may see (never chosen for the person). Once made, the result is a note (shown in place where the entry lands as embed-note) or a linked note
// beside the slate, which a presentation can take as a step.
// The same card shows in Ask Slatebox (inline: "export to Canva", and a pending card an agent asked for):
//   inline       drawn in place (the chat's turn), not beside a menu
//   requestedBy  a pending card's asker ("Claude's token"): said on the card
//   onApprove    a pending card: settled first (places.settlePending), then the same action runs from this click
//   onDecline    a pending card: declined on the server too
import React, { useEffect, useReducer, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import FormControlLabel from '@mui/material/FormControlLabel'
import Link from '@mui/material/Link'
import Popover from '@mui/material/Popover'
import Radio from '@mui/material/Radio'
import RadioGroup from '@mui/material/RadioGroup'
import Typography from '@mui/material/Typography'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import CircularProgress from '@mui/material/CircularProgress'
import IntegrationLogo from '../IntegrationLogo'
import { cardLines, cardOfRun, chosenEntry, doneWords, firstStep, FORMAT_WORDS, nextStep, resultOfRun } from './place-model.mjs'
import { landResult, placesApi } from './places-api'
import { clientArgs, clientChoices } from './place-clients'
import { openExportWindow } from '/imports/api/client/exportWindow.mjs'

const POLL_MS = 3000
const POLL_FOR_MS = 10 * 60 * 1000
// A made card's result note lands just after it is marked done: read it again for this long to find it.
const NOTE_WAIT_MS = 30 * 1000
const errorText = (e) => e?.reason || e?.message || 'That did not work. Try again.'

export default function PlaceCard({ entry, shareId, anchorEl = null, selection = [], context = {}, onClose, inline = false, requestedBy = null, onApprove = null, onDecline = null }) {
  const [state, dispatch] = useReducer(nextStep, entry, firstStep)
  const [busy, setBusy] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const live = useRef(true)
  useEffect(() => () => { live.current = false }, [])
  const send = (event) => live.current && dispatch(event)
  // A choice the entry's card asks before Approve (a new Doc, or update the last one): the first is chosen.
  const [choices, setChoices] = useState([])
  const [choice, setChoice] = useState(null)
  // A built-in save that offers files (Google Drive: picture, PDF or slate file): the first is chosen.
  const formatChoices = state.local && entry.formats?.length > 1 ? entry.formats : []
  const [format, setFormat] = useState(entry.formats?.[0] ?? null)
  useEffect(() => {
    if (!state.local) return
    clientChoices(entry, { ...context, shareId }).then((list) => {
      if (!live.current || !list.length) return
      setChoices(list)
      setChoice(list[0].value)
    })
  }, [state.local]) // eslint-disable-line react-hooks/exhaustive-deps

  // Ask the server for the card (nothing is sent anywhere yet), once what it may see is settled.
  useEffect(() => {
    if (state.step !== 'making') return
    ;(async () => {
      try {
        // Nothing leaves Slatebox here: the server makes the card (and, when the person chose what its agent
        // may see, invites it or changes It may see on purpose, audited), which waits for Approve.
        const answer = await placesApi.run({ entryId: entry.id, shareId, selection, sees: state.sees || undefined })
        const card = cardOfRun(answer)
        if (card) send({ type: 'carded', card })
        else send({ type: 'result', result: resultOfRun(answer) })
      } catch (e) {
        send({ type: 'error', message: errorText(e) })
      }
    })()
  }, [state.step]) // eslint-disable-line react-hooks/exhaustive-deps

  // Approved: read the card again until it is made (a deck tool may take a minute), failed or declined; and,
  // once made, a little longer for the note its result lands as, which the card names and "Add as step" adds.
  const wantsStep = entry.then === 'present-step' || entry.lands.includes('present-step')
  const cardLanded = state.card ? landResult(state.card) : null
  const awaitingNote = state.step === 'done' && Boolean(state.card?.cardId) && !cardLanded?.nodeId
  useEffect(() => {
    const polling = state.step === 'sending' || awaitingNote
    if (!polling || !state.card?.cardId) return undefined
    const until = Date.now() + (state.step === 'sending' ? POLL_FOR_MS : NOTE_WAIT_MS)
    let timer = null
    const look = async () => {
      try {
        const card = await placesApi.card({ shareId, cardId: state.card.cardId, connectionId: state.card.connectionId })
        if (card) send({ type: 'card', card })
      } catch { /* read again next time */ }
      if (live.current && Date.now() < until) timer = setTimeout(look, POLL_MS)
    }
    timer = setTimeout(look, POLL_MS)
    return () => clearTimeout(timer)
  }, [state.step, state.card?.cardId, awaitingNote]) // eslint-disable-line react-hooks/exhaustive-deps

  const act = (fn) => async () => {
    setBusy(true)
    try { await fn() } catch (e) { send({ type: 'error', message: errorText(e) }) }
    if (live.current) setBusy(false)
  }
  const approve = act(async () => {
    dispatch({ type: 'approve' })
    const card = await placesApi.approve(state.card.cardId)
    send({ type: 'card', card: card?.cardId ? card : { ...state.card, ...card } })
  })
  // A built-in action into the person's own account: this card is shown here (nothing was asked of the
  // server yet); Approve draws what it takes and runs it, its result opening in a tab opened in the click.
  const runLocal = () => {
    const tab = openExportWindow({ title: `${entry.label}…`, steps: ['Drawing the slate', 'Sending', 'Opening it'] })
    return act(async () => {
      dispatch({ type: 'approve' })
      try {
        // A pending card: settled as approved by this person first (refused once it expired or was answered).
        if (onApprove) await onApprove()
        const running = chosenEntry(entry, choice)
        const extra = await clientArgs(running, { ...context, choice, ...(formatChoices.length && { format }) })
        tab?.step(1)
        const result = resultOfRun(await placesApi.runAction(running, { shareId, args: extra }))
        tab?.step(2)
        // The browser may have blocked the tab, or the person closed it: said as open only when it went there.
        const opened = Boolean(result?.link && tab?.go(result.link))
        if (!result?.link) tab?.close()
        send({ type: 'result', result: result && { ...result, opened } })
      } catch (e) {
        tab?.fail(errorText(e))
        throw e
      }
    })()
  }
  const decline = act(async () => {
    if (onDecline) await onDecline()
    if (!state.local) await placesApi.decline(state.card.cardId)
    send({ type: 'decline' })
  })
  const landed = state.step === 'done' ? (cardLanded || state.result || {}) : null
  const addStep = act(async () => {
    const answer = await placesApi.addAsStep({ shareId, nodeId: landed.nodeId })
    send({ type: 'added', step: answer?.step ?? null })
  })
  const canStep = wantsStep && Boolean(landed?.nodeId)
  const preview = state.card?.preview || {}
  const mayApprove = state.card ? state.card.mine !== false : false

  const body = (
    <Box sx={{ p: 2, width: { xs: 'auto', sm: 360 }, display: 'grid', gap: 1.25 }} data-place-card={state.step} data-place-entry={entry.id}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        {entry.icon && <IntegrationLogo card={entry.icon} decorative size={26} mark={16} radius="7px" />}
        <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 700, flex: 1 }}>{entry.label}</Typography>
      </Box>

      {state.step === 'see' && (
        <>
          <Typography variant="body2" data-place-needs-see="">
            {entry.state === 'invite'
              ? 'It is not on this slate yet. Choose what it may see here; it joins with that.'
              : 'It sees only what you type to it on this slate. To make this, it needs to see more. Choose what it may see:'}
          </Typography>
          <RadioGroup value={state.sees || ''} onChange={(e) => dispatch({ type: 'choose', sees: e.target.value })} aria-label="It may see">
            <FormControlLabel value="selection" control={<Radio size="small" />} disabled={!selection.length}
              label={selection.length ? `The ${selection.length === 1 ? 'note' : `${selection.length} notes`} you selected` : 'The notes you select (select some first)'} />
            <FormControlLabel value="slate" control={<Radio size="small" />} label="Every note on this slate" />
          </RadioGroup>
          <Typography variant="caption" color="text.secondary">You can change this later on its chip, under It may see.</Typography>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="contained" disabled={!state.sees} data-place-allow="" onClick={() => dispatch({ type: 'allow' })}>Let it see and continue</Button>
          </Box>
        </>
      )}

      {state.step === 'making' && <Typography variant="body2" sx={{ display: 'flex', gap: 1, alignItems: 'center' }}><CircularProgress size={16} /> Getting the card ready…</Typography>}

      {state.step === 'card' && (
        <>
          {requestedBy && <Typography variant="body2" data-place-line="asked"><b>Asked by:</b> {requestedBy}. Nothing is sent until you approve it.</Typography>}
          {cardLines(chosenEntry(entry, choice), state.card).map((line) => (
            <Typography key={line.key} variant="body2" data-place-line={line.key}><b>{line.label}:</b> {line.text}</Typography>
          ))}
          {(preview.body || (preview.more || []).length > 0) && (
            <Box>
              <Link component="button" type="button" variant="caption" onClick={() => setShowAll(!showAll)} aria-expanded={showAll} data-place-show-all="">
                {showAll ? 'Hide what it sends' : 'Show everything it sends'}
              </Link>
              {showAll && (
                <Box sx={{ mt: 0.5, maxHeight: 180, overflow: 'auto', p: 1, borderRadius: 1, bgcolor: 'action.hover' }} data-place-sends-all="">
                  {preview.body && <Typography variant="caption" component="div" sx={{ whiteSpace: 'pre-wrap' }}>{preview.body}</Typography>}
                  {(preview.more || []).map((line) => <Typography key={line} variant="caption" color="text.secondary" component="div">{line}</Typography>)}
                </Box>
              )}
            </Box>
          )}
          {formatChoices.length > 0 && (
            <ToggleButtonGroup size="small" exclusive value={format} aria-label={`${entry.label}: format`} data-place-format=""
              onChange={(_, next) => next && setFormat(next)}>
              {formatChoices.map((f) => <ToggleButton key={f} value={f} sx={{ px: 1, py: 0.25, whiteSpace: 'nowrap' }}>{FORMAT_WORDS[f] || f}</ToggleButton>)}
            </ToggleButtonGroup>
          )}
          {state.local && choices.length > 0 && (
            <RadioGroup value={choice || ''} onChange={(e) => setChoice(e.target.value)} aria-label={entry.label} data-place-choice="">
              {choices.map((c) => <FormControlLabel key={c.value} value={c.value} control={<Radio size="small" />} label={c.label} />)}
            </RadioGroup>
          )}
          {!mayApprove && !state.local && <Typography variant="caption" color="text.secondary">Only the person who invited it can approve it. It waits on the slate for them.</Typography>}
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
            <Button disabled={busy} data-place-decline="" onClick={decline}>Decline</Button>
            {mayApprove && <Button variant="contained" disabled={busy} data-place-approve="" onClick={approve}>Approve and make</Button>}
            {state.local && <Button variant="contained" disabled={busy} data-place-approve="" onClick={runLocal}>Approve and make</Button>}
          </Box>
        </>
      )}

      {state.step === 'sending' && (
        <Typography variant="body2" sx={{ display: 'flex', gap: 1, alignItems: 'center' }} role="status"><CircularProgress size={16} /> Making it. This can take a minute; you can close this and keep working.</Typography>
      )}

      {state.step === 'done' && (
        <>
          <Typography variant="body2" role="status" data-place-done="">
            {doneWords(entry, landed, state.result?.say)}
          </Typography>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, flexWrap: 'wrap' }}>
            {landed.link && <Button href={landed.link} target="_blank" rel="noopener noreferrer" data-place-open="">Open it</Button>}
            {canStep && <Button variant="outlined" disabled={busy} data-place-add-step="" onClick={addStep}>Add as step</Button>}
            <Button variant="contained" onClick={onClose}>Close</Button>
          </Box>
        </>
      )}

      {state.step === 'added' && (
        <>
          <Typography variant="body2" role="status" data-place-added="">{state.stepNumber > 1 ? `Added as step ${state.stepNumber - 1} of the presentation.` : 'Added as a step of the presentation.'}</Typography>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}><Button variant="contained" onClick={onClose}>Close</Button></Box>
        </>
      )}

      {state.step === 'declined' && (
        <>
          <Typography variant="body2" role="status">Declined. Nothing was sent.</Typography>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}><Button onClick={onClose}>Close</Button></Box>
        </>
      )}

      {state.step === 'failed' && (
        <>
          <Typography variant="body2" role="alert" data-place-failed="">{state.message}</Typography>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}><Button onClick={onClose}>Close</Button></Box>
        </>
      )}
    </Box>
  )

  // In place (Ask Slatebox's turn): the same card, bordered like the Export dialog's.
  if (inline) return <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper', maxWidth: 400, '& > div': { width: 'auto' } }} data-place-inline="">{body}</Box>
  // Beside the menu it came from; a dialog where there is nothing to sit beside.
  if (anchorEl && anchorEl.isConnected !== false) {
    return (
      <Popover open anchorEl={anchorEl} onClose={onClose} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }} slotProps={{ paper: { sx: { mt: 0.75 }, role: 'dialog', 'aria-label': entry.label } }}>
        {body}
      </Popover>
    )
  }
  return <Dialog open onClose={onClose} aria-label={entry.label}>{body}</Dialog>
}

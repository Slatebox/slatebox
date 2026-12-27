// After a move to Slatebox Cloud: the slates it left out, to send once more (server/selfhost-options startSlates). All of them
// are ticked when this server knows them all; otherwise the person picks from the team's slates by name. Then the same steps as
// a move: sign in there, packed, sent, and live only on their yes. Nobody is added there and nothing is paid.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import LinearProgress from '@mui/material/LinearProgress'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { importLeftOut, leftOutLine, toFinish } from '../../../api/common/import-left-out.mjs'
import { AGAIN_STEPS, AT_ONCE, nameOr, pickWords, slateCount } from '../../../api/common/slates-again.mjs'
import LeftOut, { ToFinish } from '../../common/LeftOut'
import { ACTIVE, cloudWindow, megabytes, primarySx, reasonOf, SignInBox, Steps, useFlow } from './moveParts'

const plain = { textTransform: 'none' }

// The list, and which of it goes. picked: id → name, kept while one searches on.
function Pick({ left, busy, onSend }) {
  const { all, line, closed } = pickWords(left)
  const [picked, setPicked] = React.useState(() => new Map(left.slates.slice(0, AT_ONCE).map((slate) => [slate._id, nameOr(slate)])))
  const [search, setSearch] = React.useState('')
  const [found, setFound] = React.useState(null)
  const [problem, setProblem] = React.useState('')
  React.useEffect(() => {
    if (all) return undefined
    let live = true
    const timer = setTimeout(() => {
      Meteor.callAsync('selfhost.findSlates', search).then((next) => { if (live) { setFound(next); setProblem('') } }, (error) => { if (live) setProblem(reasonOf(error)) })
    }, search ? 250 : 0)
    return () => { live = false; clearTimeout(timer) }
  }, [all, search])
  const known = search ? [] : left.slates
  const rows = all ? left.slates : [...known, ...(found?.slates || []).filter((slate) => !known.some((one) => one._id === slate._id))]
  const toggle = (slate) => setPicked((now) => {
    const next = new Map(now)
    if (!next.delete(slate._id)) next.set(slate._id, nameOr(slate))
    return next
  })
  const many = picked.size > AT_ONCE
  return (
    <>
      <Typography variant="body2">{line} {closed}</Typography>
      {!all && <TextField size="small" sx={{ mt: 0.5 }} label="Find a slate" value={search} onChange={(e) => setSearch(e.target.value)} inputProps={{ 'data-testid': 'slates-again-search', maxLength: 100 }} />}
      {problem && <Alert severity="warning">{problem}</Alert>}
      {rows.length > 0 && (
        <Box role="group" aria-label="Slates to send" data-testid="slates-again-list" sx={{ maxHeight: 264, overflowY: 'auto', display: 'grid', border: '1px solid', borderColor: 'shell.border', borderRadius: 2, px: 1.5, py: 0.5 }}>
          {rows.map((slate) => (
            <FormControlLabel key={slate._id} sx={{ mr: 0, minHeight: 44, '& .MuiFormControlLabel-label': { minWidth: 0, overflowWrap: 'anywhere' } }}
              control={<Checkbox size="small" checked={picked.has(slate._id)} onChange={() => toggle(slate)} />} label={<Typography variant="body2" component="span">{nameOr(slate)}</Typography>} />
          ))}
        </Box>
      )}
      {!all && found && !rows.length && <Typography variant="body2">No slate has these words in its name.</Typography>}
      {!all && found?.more && <Typography variant="caption" sx={{ color: 'text.secondary' }}>There are more. Search by name to find them.</Typography>}
      {many && <Typography variant="body2">Send at most {AT_ONCE} at a time.</Typography>}
      {(rows.length > 0 || picked.size > 0) && (
        <>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="contained" disabled={busy || !picked.size || many} onClick={() => onSend([...picked.keys()])} data-testid="slates-again-send" sx={primarySx}>
              {picked.size ? `Send ${slateCount(picked.size)} again` : 'Send again'}
            </Button>
          </Box>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            They come with their versions, comments and presentations, and are yours there. Links to them on slates that moved before still open the copy here.
          </Typography>
        </>
      )}
    </>
  )
}

export default function SendSlates({ left: given }) {
  const [left, setLeft] = React.useState(given || null)
  const [flow, setFlow] = useFlow(given?.flow)
  const [problem, setProblem] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [popupBlocked, setPopupBlocked] = React.useState(false)
  const state = flow?.state
  // once they are live, what is still left
  React.useEffect(() => {
    if (state !== 'moved') return undefined
    let live = true
    Meteor.callAsync('selfhost.leftSlates').then((next) => { if (live && next) setLeft(next) }, () => {})
    return () => { live = false }
  }, [state, flow?._id])
  const call = async (fn, { signsIn = true } = {}) => {
    setProblem('')
    setBusy(true)
    const win = signsIn ? cloudWindow() : null
    try {
      const next = await fn()
      if (next) setFlow(next)
      if (next?.state === 'signing_in' && next.signIn) setPopupBlocked(!win?.go(next.signIn.verificationUriComplete))
      else win?.close()
    } catch (error) {
      win?.close()
      setProblem(reasonOf(error))
    } finally {
      setBusy(false)
    }
  }
  if (!left || (!left.total && !flow)) return null
  const send = (ids) => call(() => Meteor.callAsync('selfhost.sendSlates', ids))
  const resume = (options = {}) => call(() => Meteor.callAsync('selfhost.resumeMove', flow._id, options))
  const confirm = () => call(() => Meteor.callAsync('selfhost.confirmMove', flow._id, { invite: false }), { signsIn: false })
  const cancel = () => call(() => Meteor.callAsync('selfhost.cancel', flow._id), { signsIn: false })
  const out = importLeftOut(flow?.verify)
  const finish = toFinish(flow?.verify, 'on Slatebox Cloud')
  const arrived = flow?.verify?.slates?.arrived || 0
  const team = flow?.report?.intoName || left.team || 'your team'
  const picking = left.total > 0 && (!flow || ['moved', 'cancelled'].includes(state))
  return (
    <Box component="section" aria-labelledby="slates-again" data-testid="slates-again" data-state={state || 'idle'} sx={{ display: 'grid', gap: 1, border: '1px solid', borderColor: 'shell.border', borderRadius: 2, p: 2 }}>
      <Typography id="slates-again" variant="subtitle1" component="h4" sx={{ fontWeight: 800 }}>Send slates again</Typography>
      {state === 'signing_in' && <SignInBox signIn={flow.signIn} popupBlocked={popupBlocked} onOpen={() => setPopupBlocked(!cloudWindow().go(flow.signIn.verificationUriComplete))} onCancel={cancel} busy={busy} />}
      {ACTIVE.includes(state) && state !== 'signing_in' && (
        <>
          <Steps order={['exporting', 'uploading', 'review', 'confirming', 'moved']} state={state} words={AGAIN_STEPS} />
          <LinearProgress aria-label={AGAIN_STEPS[state]} />
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            {flow.progress?.bytes > 0 && <Typography variant="caption" sx={{ flex: 1 }}>{megabytes(flow.progress.bytes)} sent</Typography>}
            {state !== 'confirming' && <Button size="small" disabled={busy} onClick={cancel} sx={{ ...plain, ml: 'auto' }}>Cancel</Button>}
          </Box>
        </>
      )}
      {['review', 'moved'].includes(state) && (
        <>
          {out ? (
            <LeftOut left={out} report={{ importId: flow.importId, ...flow.verify }}>
              <b>{leftOutLine(out, ['was skipped', 'were skipped'])}</b> {arrived > 0 && (state === 'moved' ? `${slateCount(arrived)} went live in ${team}.` : `${slateCount(arrived)} arrived; nobody sees ${arrived === 1 ? 'it' : 'them'} yet.`)}
            </LeftOut>
          ) : (
            <Alert severity="success">{state === 'moved' ? `${slateCount(arrived)} went live in ${team} on Slatebox Cloud.` : `${slateCount(arrived)} arrived on Slatebox Cloud. Nobody sees ${arrived === 1 ? 'it' : 'them'} in ${team} until you make ${arrived === 1 ? 'it' : 'them'} live.`}</Alert>
          )}
          <ToFinish finish={finish} />
        </>
      )}
      {state === 'review' && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 1 }}>
          <Button disabled={busy} onClick={cancel} sx={plain}>Cancel</Button>
          {arrived > 0 && <Button variant="contained" disabled={busy} onClick={confirm} data-testid="slates-again-confirm" sx={primarySx}>Make {arrived === 1 ? 'it' : 'them'} live</Button>}
        </Box>
      )}
      {['failed', 'needs_sign_in'].includes(state) && (
        <Alert severity="warning" data-testid="slates-again-problem">
          <Typography variant="body2" component="div">{flow.failure?.message}</Typography>
          <Box sx={{ display: 'flex', gap: 1, mt: 0.5, ml: -0.625 }}>
            {flow.failure?.code === 'move_pending'
              ? <Button color="inherit" size="small" disabled={busy} onClick={() => resume({ replaceWaiting: true })} sx={plain}>Replace it</Button>
              : <Button color="inherit" size="small" disabled={busy} onClick={() => resume()} sx={plain}>{state === 'needs_sign_in' ? 'Sign in again' : 'Try again'}</Button>}
            <Button color="inherit" size="small" disabled={busy} onClick={cancel} sx={plain}>Cancel</Button>
          </Box>
        </Alert>
      )}
      {problem && <Alert severity="warning">{problem}</Alert>}
      {picking && <Pick key={`${left.total}|${flow?._id || ''}`} left={left} busy={busy} onSend={send} />}
    </Box>
  )
}

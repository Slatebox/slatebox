// Ask Slatebox's picker card (conversational parity unit 2; owner, 2026-12-04: "import from Canva" shows
// the list of importable designs inline): one card for every import.from entry that picks from a connected
// tool (Canva's designs, Miro's boards, a past Zoom meeting). It calls the entry's pick action, lists each
// item's thumbnail and title (More: the action's continuation), and the person's click on one runs the
// entry's action (imports/api/common/chat-intents/import-flow.mjs). Not connected or not set up: the
// Connect card (handed in as ConnectCard), never a second connect flow here; a source with its own sign-in
// and no Integrations card (ownConnect: SharePoint and OneDrive) gets its own Connect button instead. Prop-driven (no Meteor), so
// the tests render it directly.
import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { EMPTY_PICKS, loadPicks, morePicks, pickWords, runPick } from '../../../api/common/chat-intents/import-flow.mjs'

/** Where the tool is not connected (or not set up here) and no Connect card was handed in: plain words and the way to connect. */
function ConnectFallback({ source, state, shareId = null, onConnected }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const words = pickWords(source, state)
  if (state.kind === 'unset') return (
    <Typography variant="body2" data-picker-unset="" sx={{
      color: "text.secondary"
    }}>{state.message}</Typography>
  );
  const who = source.connectName || source.name
  const label = state.again ? `Connect ${who} again` : `Connect ${who}`
  // The tool's own sign-in in this browser where it has one (Miro's import; SharePoint and OneDrive in this same
  // tab, back to this chat), else its tile on Integrations. A sign-in that did not finish says why, in its words.
  const connect = () => {
    setBusy(true)
    setNote('')
    return Promise.resolve(source.connect({ shareId }))
      .then((outcome) => {
        if (outcome?.leaving) return
        if (outcome && outcome.ok === false && outcome.message) setNote(outcome.message)
        setBusy(false)
        onConnected()
      })
      .catch((error) => {
        setNote(error?.reason || error?.message || 'That did not work. Try again.')
        setBusy(false)
      })
  }
  const way = source.connect
    ? { onClick: connect, disabled: busy }
    : source.connectHref && { href: source.connectHref, target: '_blank', rel: 'noopener' }
  return (
    <Box data-picker-connect={source.cardId}>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mb: 1
        }}>{words.connect}</Typography>
      {source.connectNote && <Typography
        variant="caption"
        component="p"
        data-picker-connect-about=""
        sx={{
          color: "text.secondary",
          mb: 1
        }}>{source.connectNote}</Typography>}
      {way && <Button size="small" variant="outlined" data-picker-connect-go="" {...way}>{busy ? 'Connecting…' : label}</Button>}
      <Button size="small" color="inherit" sx={{ ml: 1 }} onClick={onConnected}>I connected it</Button>
      {note && <Typography role="status" variant="body2" sx={{ mt: 0.5 }} data-picker-connect-note="">{note}</Typography>}
    </Box>
  );
}

/**
 * source: one import.from pick entry ({ cardId, name, pick, run, shape, connect?, connectHref? }).
 * call(method, input): the registry action call (Meteor.callAsync in the app). shareId: the open slate.
 * onDone(outcome, item): an import finished (a suggestion to keep or discard, a new slate, built here).
 * initial: a pick state to start from (else the card loads). ConnectCard: the chat's Connect card.
 */
export default function PickerCard({ source, call, shareId = null, onDone = () => {}, initial = null, ConnectCard = null }) {
  const [state, setState] = useState(initial || EMPTY_PICKS)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(null)
  const [note, setNote] = useState('')
  const live = useRef(true)
  useEffect(() => () => { live.current = false }, [])
  const load = (words = '') => {
    setState((before) => ({ ...before, kind: before.kind === 'ready' ? 'ready' : 'loading' }))
    setBusy('list')
    return loadPicks(source, call, { query: words }).then((next) => live.current && setState(next)).finally(() => live.current && setBusy(null))
  }
  useEffect(() => { if (!initial) load() }, [])
  const more = () => {
    setBusy('more')
    return loadPicks(source, call, { query, more: state.more }).then((next) => live.current && setState((shown) => morePicks(shown, next))).finally(() => live.current && setBusy(null))
  }
  const pick = async (item) => {
    setBusy(item.id)
    setNote(`Bringing in ${item.title}…`)
    const outcome = await runPick(source, item, call, { shareId })
    if (!live.current) return
    setBusy(null)
    if (outcome.kind === 'connect' || outcome.kind === 'unset') {
      setNote('')
      setState({ kind: outcome.kind, items: [], more: null, message: outcome.reply, again: Boolean(outcome.again) })
      return
    }
    setNote(outcome.kind === 'error' ? outcome.reply : '')
    if (outcome.kind !== 'error') onDone(outcome, item)
  }
  const words = pickWords(source, state, { query })
  if (state.kind === 'connect' || state.kind === 'unset') {
    return (
      <Box data-picker-card={source.entryId} data-picker-state={state.kind} sx={{ mt: 0.5 }}>
        {ConnectCard && !source.ownConnect ? <ConnectCard cardId={source.cardId} name={source.name} state={state.kind} message={state.message} again={state.again} connect={source.connect || null} href={source.connectHref || null} onConnected={() => load(query)} />
          : <ConnectFallback source={source} state={state} shareId={shareId} onConnected={() => load(query)} />}
      </Box>
    )
  }
  return (
    <Box data-picker-card={source.entryId} data-picker-state={state.kind} sx={{ mt: 0.5, border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 1 }}>
      <Typography variant="subtitle2" component="h3">{words.heading}</Typography>
      {state.kind === 'loading' && <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>{words.loading}</Typography>}
      {state.kind === 'error' && (
        <Box data-picker-error="">
          <Typography variant="body2" role="alert">{state.message}</Typography>
          <Button size="small" onClick={() => load(query)}>Try again</Button>
        </Box>
      )}
      {state.kind === 'ready' && (
        <>
          <Box component="form" onSubmit={(e) => { e.preventDefault(); load(query.trim()) }} sx={{ display: 'flex', gap: 1, mt: 1 }}>
            <TextField size="small" label={`Search your ${source.name} ${source.shape?.noun || 'item'}s`} value={query} onChange={(e) => setQuery(e.target.value)} sx={{ flex: 1 }} slotProps={{
              htmlInput: { 'data-picker-search': '', maxLength: source.shape?.queryMax || 120 }
            }} />
            <Button type="submit" size="small" disabled={Boolean(busy)}>Search</Button>
          </Box>
          {state.items.length ? (
            <List dense aria-label={words.heading} sx={{ maxHeight: 260, overflow: 'auto', mt: 1 }} data-picker-list="">
              {state.items.map((item) => (
                <ListItemButton key={item.id} disabled={Boolean(busy)} onClick={() => pick(item)} data-picker-item={item.id}>
                  {item.thumbnail && <Box component="img" src={item.thumbnail} alt="" sx={{ width: 48, height: 32, objectFit: 'cover', mr: 1.5, borderRadius: 0.5 }} />}
                  <ListItemText primary={item.title} secondary={item.when ? new Date(item.when).toLocaleDateString() : null} />
                </ListItemButton>
              ))}
            </List>
          ) : (
            <Typography
              variant="body2"
              data-picker-empty=""
              sx={{
                color: "text.secondary",
                mt: 1
              }}>{busy === 'list' ? 'Searching…' : words.empty}</Typography>
          )}
          {state.more && <Button size="small" data-picker-more="" disabled={Boolean(busy)} onClick={more}>{busy === 'more' ? 'Loading…' : 'More'}</Button>}
          <Typography
            variant="caption"
            component="p"
            sx={{
              color: "text.secondary",
              mt: 0.5
            }}>
            {source.shape?.slate ? `The Slatebox agent builds this slate from the ${source.shape.noun} you pick.` : 'What you pick comes in as notes on this slate, to keep or discard.'}
          </Typography>
        </>
      )}
      {note && <Typography role="status" variant="body2" sx={{ mt: 0.5 }} data-picker-note="">{note}</Typography>}
    </Box>
  );
}

// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// After the call, beside Listen to a call: Action items (n), once the agent heard any on this slate's calls.
//   Action items     the table (live.actions.list): each action's words, owner (the team member it names),
//                    due date, status and when it was said. Status moves its card on the Action items board
//                    (live.actions.update, saved as you). Send to sends the picked ones, or the next ones
//                    not done and not sent, to an issue tracker you invited here (live.actions.push): each
//                    issue waits on the slate as a card until you approve it. With no tracker of yours here,
//                    one sentence says how to invite one (never a button that does nothing).
//   Meeting history  the slate's calls, newest first (live.history), and a question box that finds when
//                    something came up, with the call and time to cite.
import React, { useCallback, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { TRACKED_UI_WORDS as W } from '../../common/live/words.mjs'
import { PUSH_LIMITS } from '../../common/live/protocol.mjs'

const day = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '')
const reasonOf = (e) => e?.reason || e?.message || W.failed

/** The slate's action items from calls, asked again when asked (after a call ends). → [list, reload] */
export function useCallActions(shareId, on = true) {
  const [list, setList] = useState(null)
  const load = useCallback(() => {
    if (!shareId || !on) return
    Meteor.callAsync('live.actions.list', { shareId }).then(setList).catch(() => setList(null))
  }, [shareId, on])
  useEffect(() => { load() }, [load])
  return [list, load]
}

export default function ActionItems({ shareId, list, reload }) {
  const [open, setOpen] = useState(false)
  const count = list?.actions?.length || 0
  if (!count) return null
  return (
    <>
      <Button size="small" variant="outlined" sx={{ bgcolor: 'background.paper' }} data-live-actions="" onClick={() => { reload(); setOpen(true) }}>
        {W.button(count)}
      </Button>
      {open && <ActionItemsDialog shareId={shareId} list={list} reload={reload} onClose={() => setOpen(false)} />}
    </>
  )
}

function ActionItemsDialog({ shareId, list, reload, onClose }) {
  const [tab, setTab] = useState('actions')
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth aria-labelledby="live-actions-title">
      <DialogTitle id="live-actions-title">{W.title}</DialogTitle>
      <Tabs value={tab} onChange={(_e, v) => setTab(v)} sx={{ px: 3 }}>
        <Tab value="actions" label={W.tabActions} />
        <Tab value="history" label={W.tabHistory} />
      </Tabs>
      <DialogContent dividers sx={{ minHeight: 280 }}>
        {tab === 'actions' ? <ActionTable shareId={shareId} list={list} reload={reload} /> : <History shareId={shareId} />}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>{W.close}</Button></DialogActions>
    </Dialog>
  )
}

function ActionTable({ shareId, list, reload }) {
  const [picked, setPicked] = useState([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const mine = (list?.trackers || []).filter((t) => t.mine)
  const others = (list?.trackers || []).filter((t) => !t.mine)
  const [tracker, setTracker] = useState(mine[0]?.connectionId || '')
  const [where, setWhere] = useState('')
  const actions = list?.actions || []

  async function setStatus(actionId, status) {
    setNote('')
    try {
      await Meteor.callAsync('live.actions.update', { shareId, actionId, status })
      reload()
    } catch (e) { setNote(reasonOf(e)) }
  }
  function toggle(actionId) {
    setPicked((now) => (now.includes(actionId) ? now.filter((id) => id !== actionId) : now.length < PUSH_LIMITS.perPush ? [...now, actionId] : now))
  }
  async function send() {
    const to = tracker || mine[0]?.connectionId
    if (!to || busy) return
    setBusy(true)
    setNote('')
    try {
      const out = await Meteor.callAsync('live.actions.push', { shareId, connectionId: to, ...(picked.length && { actionIds: picked }), ...(where.trim() && { where: where.trim() }) })
      setNote(out.message)
      setPicked([])
      reload()
    } catch (e) { setNote(reasonOf(e)) } finally { setBusy(false) }
  }

  return (
    <Box sx={{ display: 'grid', gap: 1.5 }}>
      <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', '& td, & th': { py: 0.5, px: 1, textAlign: 'left', verticalAlign: 'middle', fontSize: 14 }, '& th': { color: 'text.secondary', fontWeight: 500 } }}>
        <thead>
          <tr><th aria-label="Pick" /><th>{W.action}</th><th>{W.owner}</th><th>{W.due}</th><th>{W.status}</th><th>{W.said}</th></tr>
        </thead>
        <tbody>
          {actions.map((a) => (
            <tr key={a.actionId} data-action-id={a.actionId}>
              <td><Checkbox size="small" checked={picked.includes(a.actionId)} onChange={() => toggle(a.actionId)} slotProps={{
                input: { 'aria-label': a.text }
              }} /></td>
              <td>
                {a.text}
                {a.pushed && <Typography variant="caption" component="div" sx={{
                  color: "text.secondary"
                }}>{W.sentTo(a.pushed.system)}</Typography>}
              </td>
              <td>{a.ownerName || a.owner || <Typography component="span" variant="body2" sx={{
                color: "text.secondary"
              }}>{W.noOwner}</Typography>}</td>
              <td>{a.due || ''}</td>
              <td>
                {a.onBoard ? (
                  <Select size="small" variant="standard" value={a.status || ''} onChange={(e) => setStatus(a.actionId, e.target.value)} inputProps={{ 'aria-label': `${W.status}: ${a.text}` }}>
                    {!a.status && <MenuItem value="" disabled>{a.lane}</MenuItem>}
                    {Object.entries(W.statuses).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
                  </Select>
                ) : <Typography component="span" variant="body2" sx={{
                  color: "text.secondary"
                }}>{W.noCard}</Typography>}
              </td>
              <td><Typography component="span" variant="body2" sx={{
                color: "text.secondary"
              }}>{W.saidAt(day(a.meetingAt), a.said)}</Typography></td>
            </tr>
          ))}
        </tbody>
      </Box>
      {mine.length ? (
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          {mine.length > 1 && (
            <TextField select size="small" label={W.sendTo} value={tracker} onChange={(e) => setTracker(e.target.value)} sx={{ minWidth: 140 }}>
              {mine.map((t) => <MenuItem key={t.connectionId} value={t.connectionId}>{t.name}</MenuItem>)}
            </TextField>
          )}
          <TextField size="small" label={W.where} placeholder={W.whereHint} value={where} onChange={(e) => setWhere(e.target.value.slice(0, PUSH_LIMITS.where))} sx={{ minWidth: 220 }} />
          <Button variant="contained" size="small" onClick={send} disabled={busy} data-live-push="">
            {busy ? W.sending : `${W.send(picked.length)}${mine.length === 1 ? ` · ${mine[0].name}` : ''}`}
          </Button>
          <Typography
            variant="caption"
            sx={{
              color: "text.secondary",
              flexBasis: '100%'
            }}>{W.sendHint} {W.pickUpTo(PUSH_LIMITS.perPush)}</Typography>
        </Box>
      ) : (
        <Typography variant="body2" sx={{
          color: "text.secondary"
        }}>{others.length ? W.othersTracker(others.map((t) => t.name).join(', ')) : W.noTracker}</Typography>
      )}
      {note && <Typography variant="body2" role="status">{note}</Typography>}
    </Box>
  );
}

function History({ shareId }) {
  const [data, setData] = useState(null)
  const [query, setQuery] = useState('')
  const [note, setNote] = useState('')
  const ask = useCallback((q = '') => {
    setNote('')
    Meteor.callAsync('live.history', { shareId, ...(q.trim() && { query: q.trim() }) }).then(setData, (e) => setNote(reasonOf(e)))
  }, [shareId])
  useEffect(() => { ask('') }, [ask])
  if (note) return <Typography role="alert" color="error" variant="body2">{note}</Typography>
  if (!data) return null
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <Box component="form" sx={{ display: 'flex', gap: 1 }} onSubmit={(e) => { e.preventDefault(); ask(query) }}>
        <TextField size="small" fullWidth label={W.askLabel} placeholder={W.askPlaceholder} value={query} onChange={(e) => setQuery(e.target.value.slice(0, 200))} />
        <Button type="submit" variant="outlined" size="small">{W.ask}</Button>
      </Box>
      {query.trim() && data.matches && (
        data.matches.length
          ? <Box component="ul" sx={{ m: 0, pl: 2.5 }} data-live-matches="">{data.matches.map((m, i) => <li key={i}><Typography variant="body2"><b>{m.text}</b>: {m.cite}</Typography></li>)}</Box>
          : <Typography variant="body2" sx={{
          color: "text.secondary"
        }}>{W.noMatch}</Typography>
      )}
      {!data.meetings.length && <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>{W.noHistory}</Typography>}
      {data.meetings.map((m) => (
        <Box key={m.sessionId}>
          <Typography variant="subtitle2">{day(m.startedAt)} {W.startedBy(m.startedBy)}</Typography>
          {m.summary && <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>{m.summary}</Typography>}
          {[[W.decisions, m.decisions], [W.actions, m.actions], [W.questions, m.questions]].filter(([, items]) => items.length).map(([label, items]) => (
            <Box key={label} sx={{ mt: 0.5 }}>
              <Typography variant="caption" sx={{
                color: "text.secondary"
              }}>{label}</Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5 }}>{items.map((item, i) => <li key={i}><Typography variant="body2">{item.text} <Typography component="span" variant="caption" sx={{
                color: "text.secondary"
              }}>{item.at}</Typography></Typography></li>)}</Box>
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  );
}

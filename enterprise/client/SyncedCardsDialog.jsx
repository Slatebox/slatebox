// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// "Linear cards" on a board's slate menu (slot canvas.syncedCards): the board's cards that are live
// Linear issues, with their status. Add a card from an issue (ENG-212 or its link), make a new issue
// from a card's words, unbind, and Sync now. Moving a bound card on the board moves its issue in
// Linear by itself, and Linear's changes move the card (enterprise/server/synced-cards). Free for
// everyone; it needs the person's own Linear connection (Integrations › Linear).
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { LINKED_CARD_WORDS } from '/imports/api/common/linked-cards.mjs'
import { connectLinear } from './linear'
import { LINEAR_NOT_SET_UP } from './LinearIntegration'

const errorText = (error) => {
  enterpriseSlots.lockIfRefused(error)
  return error?.reason || error?.message || 'That did not work. Try again.'
}

const OUTCOME_WORDS = Object.freeze({
  push: 'sent to Linear', pull: 'moved to Linear\'s status', refused: 'moved back to its status', held: 'kept by a board rule',
  needs_sign_in: 'connect Linear again', needs_access: 'the person who added it can no longer edit this slate', push_failed: 'Linear did not take the move', missing: 'Linear no longer shows this issue',
})

// boards: the slate's boards as the canvas has them, [{ id, workshop }] (main first).
export default function SyncedCardsDialog({ shareId, boards = [], onClose }) {
  const [boardId, setBoardId] = useState(boards[0]?.id || null)
  const [status, setStatus] = useState(null)
  const [cards, setCards] = useState(null)
  const [studentsWait, setStudentsWait] = useState(false)
  const [issue, setIssue] = useState('')
  const [fromCard, setFromCard] = useState('')
  const [teams, setTeams] = useState(null)
  const [team, setTeam] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const board = boards.find((b) => b.id === boardId)
  const boundIds = new Set((cards || []).filter((c) => c.boardId === boardId).map((c) => c.cardId))
  const unbound = (board?.workshop?.cards || []).filter((c) => !boundIds.has(c.id) && c.label)
  const call = (id, input) => Meteor.callAsync(id, { shareId, ...(boards.length > 1 && boardId && { boardId }), ...input })

  const load = async () => {
    try {
      const s = await Meteor.callAsync('linear.status', {})
      setStatus(s)
      if (s?.connected) {
        const synced = await call('cards.sync', { dryRun: true })
        setCards(synced.cards.filter((c) => c.boardId === boardId))
        setStudentsWait(Boolean(synced.studentMovesWait))
      }
    } catch (error) {
      setNote(errorText(error))
    }
  }
  useEffect(() => { load() }, [boardId])

  const run = async (what, input, done = 'Done.') => {
    setBusy(true); setNote('')
    try {
      const out = await call(what, input)
      if (what === 'cards.sync') {
        const changed = out.cards.filter((c) => OUTCOME_WORDS[c.outcome]).map((c) => `${c.identifier || 'A card'}: ${OUTCOME_WORDS[c.outcome]}`)
        setNote(changed.length ? changed.join('. ') + '.' : 'Every card matches Linear.')
      } else setNote(out?.card?.said || done)
      setIssue(''); setTeams(null)
      setCards((await call('cards.sync', { dryRun: true })).cards.filter((c) => c.boardId === boardId))
    } catch (error) {
      // the registry's refusal carries its details (the teams to pick from) under details.details
      const offered = error?.details?.details?.teams || error?.details?.teams
      if (error?.error === 'team_required' && Array.isArray(offered)) setTeams(offered)
      setNote(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  const connect = async () => {
    setNote('')
    try {
      const outcome = await connectLinear()
      if (outcome?.ok === false) setNote(outcome.message || 'Linear was not connected.')
      await load()
    } catch (error) {
      setNote(errorText(error))
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="synced-cards-title" data-synced-cards="">
      <DialogTitle id="synced-cards-title">Linear cards</DialogTitle>
      <DialogContent dividers sx={{ display: 'grid', gap: 2 }}>
        <Typography variant="body2" color="text.secondary">
          A card here can be a live Linear issue: move the card and the issue moves in Linear; change the issue in Linear and the card follows.
        </Typography>
        {status?.configured && <Typography variant="body2">{LINKED_CARD_WORDS}</Typography>}
        {studentsWait && <Typography variant="body2" color="text.secondary" data-student-moves="">Cards moved by students go to Linear with your next change.</Typography>}
        {!status && !note && <CircularProgress size={20} aria-label="Loading" />}
        {status && !status.configured && <Typography variant="body2">{LINEAR_NOT_SET_UP}</Typography>}
        {status?.configured && !status.connected && (
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
            <Typography variant="body2">Connect your Linear workspace first. It takes one click.</Typography>
            <Button variant="contained" onClick={connect}>Connect Linear</Button>
          </Box>
        )}
        {status?.connected && (
          <>
            {boards.length > 1 && (
              <TextField select size="small" label="Board" value={boardId || ''} onChange={(e) => setBoardId(e.target.value)}>
                {boards.map((b, i) => <MenuItem key={b.id} value={b.id}>{b.workshop?.title || `Board ${i + 1}`}</MenuItem>)}
              </TextField>
            )}
            <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1 }} aria-label="Cards bound to Linear issues">
              {cards && !cards.length && <Typography component="li" variant="body2" color="text.secondary">No card on this board is a Linear issue yet.</Typography>}
              {(cards || []).map((c) => (
                <Box component="li" key={`${c.boardId}:${c.cardId}`} sx={{ display: 'flex', gap: 1, alignItems: 'center', justifyContent: 'space-between' }}>
                  <Typography variant="body2">
                    {c.url ? <Link href={c.url} target="_blank" rel="noopener noreferrer">{c.identifier}</Link> : c.draft ? 'Draft' : c.identifier}
                    {c.status ? ` · ${c.status}` : ''}{c.lane ? ` · ${c.lane}` : ''}{c.yours === false ? ' · linked by a teammate, through their connection' : ''}
                  </Typography>
                  <Button size="small" disabled={busy} onClick={() => run('cards.bind', { card: c.cardId, unbind: true }, 'Unbound. The issue in Linear is unchanged.')}>Unbind</Button>
                </Box>
              ))}
            </Box>
            <Box component="form" sx={{ display: 'flex', gap: 1 }} onSubmit={(e) => { e.preventDefault(); if (issue.trim()) run('cards.bind', { issue: issue.trim() }, 'Added. The card follows the issue now.') }}>
              <TextField size="small" fullWidth label="Add a Linear issue" placeholder="ENG-212 or its link" value={issue} onChange={(e) => setIssue(e.target.value)} />
              <Button type="submit" variant="outlined" disabled={busy || !issue.trim()}>Add</Button>
            </Box>
            {unbound.length > 0 && (
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                <TextField select size="small" sx={{ flex: 1, minWidth: 180 }} label="Make a Linear issue from a card" value={fromCard} onChange={(e) => setFromCard(e.target.value)}>
                  {unbound.slice(0, 24).map((c) => <MenuItem key={c.id} value={c.id}>{c.label}</MenuItem>)}
                </TextField>
                {teams && (
                  <TextField select size="small" sx={{ minWidth: 140 }} label="Team" value={team} onChange={(e) => setTeam(e.target.value)}>
                    {teams.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
                  </TextField>
                )}
                <Button variant="outlined" disabled={busy || !fromCard || (teams && !team)} onClick={() => run('cards.bind', { card: fromCard, create: true, title: unbound.find((c) => c.id === fromCard)?.label, ...(team && { team }) }, 'Made in Linear. The card follows the issue now.')}>Make issue</Button>
              </Box>
            )}
          </>
        )}
        {note && <Typography role="status" variant="body2">{note}</Typography>}
      </DialogContent>
      <DialogActions>
        {status?.connected && <Button disabled={busy} onClick={() => run('cards.sync', {})}>Sync now</Button>}
        <Button onClick={onClose}>Done</Button>
      </DialogActions>
    </Dialog>
  )
}

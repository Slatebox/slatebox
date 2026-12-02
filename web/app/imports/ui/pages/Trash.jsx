// /trash — deleted slates, kept 30 days (server/trash), free for everyone. Your own, and those in
// projects you own. Restore puts a slate back with its sharing and comments; Delete for good ends it,
// and Delete all for good (up top, owner 2026-12-02) empties the trash after one confirm.
// The page calls trash.list, trash.restore, trash.purge and trash.purgeAll, the actions an agent calls too.
import React, { useCallback, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Link as RouterLink } from '../router'
import { useTheme } from '@mui/material/styles'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Typography from '@mui/material/Typography'
import AppPage from '../common/AppPage'
import EmptyState from '../components/EmptyState'
import confirmService from '../common/confirm'

// The confirm's words name the count: "Delete 23 slates for good".
export const slatesWord = (n) => `${n} ${n === 1 ? 'slate' : 'slates'}`
// One call deletes at most 1,000 (more: true); the page calls again a few times at most.
const EMPTY_CALLS = 5

const day = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

export default function Trash() {
  const theme = useTheme()
  const [rows, setRows] = useState(null)
  const [total, setTotal] = useState(0)
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(null)
  const [note, setNote] = useState(null)

  const load = useCallback(async () => {
    try {
      const answer = await Meteor.callAsync('trash.list', {})
      setRows(answer.slates || [])
      setTotal(Number.isInteger(answer.total) ? answer.total : (answer.slates || []).length)
      setFailed('')
    } catch (error) {
      setFailed(error.reason || 'The trash could not be read. Try again.')
    }
  }, [])
  useEffect(() => { load() }, [load])

  async function restore(row) {
    setBusy(row.shareId)
    setNote(null)
    try {
      await Meteor.callAsync('trash.restore', { shareId: row.shareId })
      setNote({ text: `${row.name} is back.`, to: `/canvas/${row.shareId}` })
      await load()
    } catch (error) {
      setNote({ text: error.reason || `${row.name} could not be restored.` })
    } finally {
      setBusy(null)
    }
  }

  async function purge(row) {
    const sure = await confirmService.show({
      theme,
      title: `Delete ${row.name} for good?`,
      message: 'Its notes, sharing, comments, chat and versions are deleted. This cannot be undone.',
      actionItems: [{ key: 'delete', label: 'Delete for good', return: true }, { key: 'keep', label: 'Keep it', return: false }],
    })
    if (!sure) return
    setBusy(row.shareId)
    setNote(null)
    try {
      await Meteor.callAsync('trash.purge', { shareId: row.shareId })
      setNote({ text: `${row.name} is deleted.` })
      await load()
    } catch (error) {
      setNote({ text: error.reason || `${row.name} could not be deleted.` })
    } finally {
      setBusy(null)
    }
  }

  async function purgeAll() {
    const count = total
    if (!count) return
    const sure = await confirmService.show({
      theme,
      title: `Delete ${slatesWord(count)} for good?`,
      message: `All ${slatesWord(count)} in the trash are deleted, with their notes, sharing, comments, chat and versions. This cannot be undone.`,
      actionItems: [{ key: 'delete', label: `Delete ${slatesWord(count)} for good`, return: true }, { key: 'keep', label: 'Cancel', return: false }],
    })
    if (!sure) return
    setBusy('all')
    setNote(null)
    let purged = 0
    let notDeleted = 0
    let more = false
    try {
      for (let call = 0; call < EMPTY_CALLS; call += 1) {
        // one call after another: each answers whether there is more
        // eslint-disable-next-line no-await-in-loop
        const answer = await Meteor.callAsync('trash.purgeAll', {})
        purged += answer.purged || 0
        notDeleted += answer.failed || 0
        more = Boolean(answer.more)
        // a slate that failed: stop here, and say so
        if (!more || answer.failed) break
      }
      const done = purged ? `${slatesWord(purged)} deleted for good.` : 'Nothing was left to delete.'
      if (notDeleted) setNote({ text: `${done} ${slatesWord(notDeleted)} could not be deleted now; they are deleted for good when their 30 days end.` })
      else if (more) setNote({ text: `${done} Some are left: select Delete all for good again.` })
      else setNote({ text: done })
    } catch (error) {
      // what went before the error is gone all the same: say how many
      const why = error.reason || 'Try again.'
      setNote({ text: purged ? `${slatesWord(purged)} deleted for good; the rest could not be. ${why}` : `The trash could not be emptied. ${why}` })
    } finally {
      setBusy(null)
      await load()
    }
  }

  const actions = rows && rows.length > 0 && total > 0 ? (
    <Button variant="outlined" color="error" disabled={Boolean(busy)} onClick={() => purgeAll()} data-trash-empty="">
      {busy === 'all' ? 'Deleting…' : `Delete all for good (${total})`}
    </Button>
  ) : null

  return (
    <AppPage title="Trash" subtitle="Deleted slates stay here for 30 days. Restore one to bring it back with its sharing and comments." actions={actions}>
      {note && (
        <Typography role="status" sx={{ mb: 2 }}>
          {note.text}{' '}
          {note.to && <Button component={RouterLink} to={note.to} size="small">Open it</Button>}
        </Typography>
      )}
      {failed && <Typography role="alert" color="error" sx={{ mb: 2 }}>{failed}</Typography>}
      {!rows && !failed && <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress aria-label="Reading the trash" /></Box>}
      {rows && rows.length === 0 && (
        <EmptyState title="The trash is empty" body="Slates you delete stay here for 30 days, then they are deleted for good." action={{ label: 'Open My slates', to: '/' }} />
      )}
      {rows && rows.length > 0 && (
        <Box component="ul" aria-label="Deleted slates" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1 }}>
          {rows.map((row) => (
            <Box component="li" key={row.shareId} data-trash-row={row.shareId}
              sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5, p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2 }}>
              <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
                <Typography sx={{ fontWeight: 600 }} noWrap>{row.name}</Typography>
                <Typography variant="body2" color="text.secondary">
                  Deleted {day(row.deletedAt)} · deleted for good on {day(row.purgeAt)}{row.yours ? '' : ' · in a project you own'}
                </Typography>
              </Box>
              <Button variant="contained" disableElevation disabled={Boolean(busy)} onClick={() => restore(row)} aria-label={`Restore ${row.name}`}>Restore</Button>
              <Button variant="outlined" color="error" disabled={Boolean(busy)} onClick={() => purge(row)} aria-label={`Delete ${row.name} for good`}>Delete for good</Button>
            </Box>
          ))}
        </Box>
      )}
    </AppPage>
  )
}

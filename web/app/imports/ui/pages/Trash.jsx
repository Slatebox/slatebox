// /trash — deleted slates, kept 30 days (server/trash), free for everyone. Your own, and those in
// projects you own. Restore puts a slate back with its sharing and comments; Delete for good ends it,
// and Delete all for good (up top, owner 2026-12-02) empties the trash after one confirm.
// The page calls trash.list, trash.restore, trash.purge and trash.purgeAll. An agent may call the
// first two; only a person deletes for good. What it shows while slates go, and how it ended, is
// decided in api/common/trash-page.mjs.
import React, { useEffect, useRef, useSyncExternalStore } from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { useTracker } from 'meteor/react-meteor-data'
import { Link as RouterLink } from '../router'
import { useTheme } from '@mui/material/styles'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Typography from '@mui/material/Typography'
import AppPage from '../common/AppPage'
import EmptyState from '../components/EmptyState'
import confirmService from '../common/confirm'
import { createTrashPage, deletingWords, slatesWord } from '../../api/common/trash-page.mjs'

const day = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

// one for the tab: a deletion goes on while the person is on another page
const trashPage = createTrashPage({ call: (name, input, options) => Meteor.callAsync(name, input, ...(options ? [options] : [])), newKey: () => Random.id(24) })

const card = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5, p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2 }

export default function Trash() {
  const theme = useTheme()
  const { rows: listed, total, unread, emptying, going, restoring, note } = useSyncExternalStore(trashPage.subscribe, trashPage.snapshot, trashPage.snapshot)
  const connected = useTracker(() => Meteor.status().connected, [])
  const userId = useTracker(() => Meteor.userId(), [])
  const said = useRef(null)

  useEffect(() => {
    trashPage.open(userId)
    return () => trashPage.close()
  }, [userId])

  // Another tab may have emptied it meanwhile: the list is read again when this one is looked at.
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') trashPage.load() }
    document.addEventListener('visibilitychange', look)
    window.addEventListener('focus', look)
    return () => {
      document.removeEventListener('visibilitychange', look)
      window.removeEventListener('focus', look)
    }
  }, [])

  // What is being deleted is out of the list from the press on.
  const rows = listed && !emptying ? listed.filter((row) => !going.some((one) => one.shareId === row.shareId)) : null
  const left = emptying ? 0 : Math.max(0, total - (listed ? listed.length - rows.length : 0))
  const deleting = deletingWords({ emptying, going }, { connected })
  const text = deleting || note?.text || ''

  // The button that was pressed is gone with its row, so the keyboard goes to the sentence that says what happens.
  const start = (work) => {
    work()
    said.current?.focus({ preventScroll: true })
  }

  async function purge(row) {
    const sure = await confirmService.show({
      theme,
      title: `Delete ${row.name}?`,
      message: 'Its notes, sharing, comments, chat and versions are deleted, and so are the presentations made from it, also those other people made. This cannot be undone.',
      actionItems: [{ key: 'delete', label: 'Delete', return: true }, { key: 'keep', label: 'Keep it', return: false }],
    })
    if (sure) start(() => trashPage.remove(row))
  }

  async function purgeAll() {
    const count = left
    if (!count) return
    const sure = await confirmService.show({
      theme,
      title: `Delete ${slatesWord(count)}?`,
      message: `All ${slatesWord(count)} in the trash are deleted, with their notes, sharing, comments, chat and versions, and the presentations made from them, also those other people made. This cannot be undone.`,
      actionItems: [{ key: 'delete', label: `Delete ${slatesWord(count)}`, return: true }, { key: 'keep', label: 'Cancel', return: false }],
    })
    if (sure) start(() => trashPage.empty(count))
  }

  const actions = rows && rows.length > 0 && left > 0 ? (
    <Button variant="outlined" color="error" onClick={() => purgeAll()} data-trash-empty="">
      {`Delete all (${left.toLocaleString('en-US')})`}
    </Button>
  ) : null

  return (
    <AppPage title="Trash" subtitle="Deleted slates stay here for 30 days. Restore one to bring it back with its sharing and comments." actions={actions}>
      {/* always here, so a screen reader hears the sentence change: the start and the end of a deletion */}
      <Box role="status" ref={said} tabIndex={-1} data-trash-note="" sx={{ outline: 'none', ...(text && { ...card, mb: 2 }) }}>
        {text && <Typography sx={{ flex: '1 1 220px', minWidth: 0, overflowWrap: 'anywhere' }}>{text}</Typography>}
        {!deleting && note?.to && <Button component={RouterLink} to={note.to} variant="outlined">Open it</Button>}
        {!deleting && note?.again && (
          <Button variant="contained" disableElevation onClick={() => start(() => (note.again.shareId ? trashPage.remove(note.again) : trashPage.empty(total || note.again.count)))}>Try again</Button>
        )}
      </Box>
      {/* the sentence above has its own Try again when the list couldn't be read after a deletion */}
      {unread && !deleting && !(note?.again && !listed) && (
        <Box role="alert" sx={{ ...card, mb: 2 }}>
          <Typography color="error" sx={{ flex: '1 1 220px', minWidth: 0 }}>{unread}</Typography>
          <Button variant="outlined" onClick={() => trashPage.load()}>Try again</Button>
        </Box>
      )}
      {!listed && !unread && !emptying && <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress aria-label="Reading the trash" /></Box>}
      {rows && rows.length === 0 && (
        <EmptyState title="The trash is empty" body="Slates you delete stay here for 30 days, then they are removed." action={{ label: 'Open My slates', to: '/' }} />
      )}
      {rows && rows.length > 0 && (
        <Box component="ul" aria-label="Deleted slates" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1 }}>
          {rows.map((row) => {
            const busy = restoring.includes(row.shareId)
            return (
              <Box component="li" key={row.shareId} data-trash-row={row.shareId} sx={card}>
                <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600 }} noWrap>{row.name}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    Deleted {day(row.deletedAt)} · removed on {day(row.purgeAt)}{row.yours ? '' : ' · in a project you own'}
                  </Typography>
                </Box>
                <Button variant="contained" disableElevation disabled={busy} onClick={() => trashPage.restore(row)} aria-label={`Restore ${row.name}`}>Restore</Button>
                <Button variant="outlined" color="error" disabled={busy} onClick={() => purge(row)} aria-label={`Delete ${row.name}`}>Delete</Button>
              </Box>
            )
          })}
        </Box>
      )}
    </AppPage>
  )
}

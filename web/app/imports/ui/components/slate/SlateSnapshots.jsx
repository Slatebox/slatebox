/* eslint-disable no-underscore-dangle */
/* eslint-disable new-cap */
import Container from '@mui/material/Container'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { useTracker } from 'meteor/react-meteor-data'
import React, { useEffect } from 'react'
import MuiDialogTitle from '@mui/material/DialogTitle'
import CloseIcon from '@mui/icons-material/Close'
import Grid from '@mui/material/Grid2'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import DialogContent from '@mui/material/DialogContent'
import Dialog from '@mui/material/Dialog'
import Alert from '@mui/material/Alert'
import CircularProgress from '@mui/material/CircularProgress'
import Skeleton from '@mui/material/Skeleton'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useAtomValue, useSetAtom } from 'jotai'
import ReplacedWords from './ReplacedWords'
import SignedOffVersions from './SignedOffVersions'
import BoardChanges, { readBoardChanges } from './BoardChanges'
import { globalMessage, signOffCount, signOffDialog } from '../../jotai/atoms'
import { Slatebox } from 'slateboxjs'
import '../../../api/client/stickyShape'
import CONSTANTS from '../../../api/common/constants'
import { followWebLink } from '../../../api/common/web-link.mjs'
import { mirrorLoadedOptions } from '../../../api/client/slate-load-slices.mjs'
import { failedWords, putBack, replacedNotice, restoreDoor } from '../../../api/client/putBack.mjs'
import { REPLACED_WORDS, noteWith } from '../../../api/common/replaced-words.mjs'
import { KEPT_AS_BEFORE, NOT_CONNECTED, isSlip, sinceWords } from '../../../api/common/version-since.mjs'
import { DRAWING_LEFT, exportForSave, readVersion } from '../../../api/client/saveSlateLite'
import { besidePutBack, cardIds, comingBack, holdsNoNotes, notesPutBack, withAnswersOf } from '../../../api/common/notes-back.mjs'
import { keepsVersionsHere } from '../../../api/common/kept-versions-flag.mjs'

const SINCE_MS = 8000 // (less than what a restore itself tells of: core.mjs JUST_BEFORE)
const OFFLINE_MS = 4000

/** A version's picture: the whole slate, however large it is and whatever becomes of the box. Only looked at: nothing in it takes a press. */
function SlateSnap({ slateSnapshot }) {
  const id = React.useId().replace(/[^A-Za-z0-9]/g, '')
  useEffect(() => {
    let ss = null
    let gone = false
    const box = document.getElementById(`snap_${id}`)
    const fit = () => { try { if (!gone && box.clientWidth) ss?.controller.scaleToFitAndCenter() } catch { /* closed meanwhile */ } }
    const watch = new ResizeObserver(() => window.requestAnimationFrame(fit))
    async function create() {
      const made = await new Slatebox.slate(
        {
          container: `snap_${id}`,
          viewPort: { allowDrag: false, useInertiaScrolling: false },
          allowDrag: false,
          name: ``,
          description: ``,
          showbirdsEye: false,
          showLocks: false,
          showMultiSelect: false,
          showUndoRedo: false,
          showZoom: false,
          showAddNodes: false,
          allowCollaboration: false,
          // A version's picture: a video note shows its poster and never plays here.
          mediaPlayback: false,
        },
        { onFollowLink: (link) => followWebLink(link) }
      ).init()
      if (gone) { made.destroy?.(); return }
      ss = made
      // (the version opens on the view it was saved with: the whole of it is shown once it is all there)
      await ss.loadJSON(slateSnapshot)
      await ss.v2?.whenBuilt?.()
      fit()
      watch.observe(box)
    }
    create().catch((error) => { if (!gone) console.warn('A version’s picture could not be drawn.', error) }) // eslint-disable-line no-console
    return () => {
      gone = true
      watch.disconnect()
      try { ss?.destroy?.() } catch { /* closed already */ }
    }
  }, [])
  return <Box id={`snap_${id}`} inert aria-hidden="true" sx={{ width: '100%', height: '100%', overflow: 'hidden' }} />
}

function DialogTitle({ id, title, description, onClose }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, pb: 2 }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <MuiDialogTitle id={id} variant="h6" color="secondary" sx={{ p: 0, pt: 0.5 }}>{title}</MuiDialogTitle>
        {description && <Typography variant="body2" sx={{ mt: 0.5 }}>{description}</Typography>}
      </Box>
      <IconButton aria-label="close" className="closeButton" onClick={onClose}><CloseIcon /></IconButton>
    </Box>
  )
}

/** One version, large, before anything is restored. asks() → what the server says of who changed the slate since (sinceWords). */
function VersionLook({ version, says, waits, failed, asks, onBack, onRestore }) {
  const back = React.useRef(null)
  // undefined: not known yet, null: it could not be read
  const [since, setSince] = React.useState(undefined)
  const [offline, setOffline] = React.useState(false)
  const opened = React.useRef(0)
  useEffect(() => { back.current?.focus(); opened.current = performance.now() }, [])
  // The browser's Back (a phone's swipe) leads to the list too, not off the slate: a step of its own at the same address, gone with this view.
  const leave = React.useRef(onBack)
  leave.current = onBack
  useEffect(() => {
    const step = `look-${version._id}`
    const popped = () => leave.current()
    window.history.pushState({ ...window.history.state, versionLook: step }, '')
    window.addEventListener('popstate', popped)
    return () => { window.removeEventListener('popstate', popped); if (window.history.state?.versionLook === step) window.history.back() }
  }, [])
  // (somebody may change the slate while it is looked at)
  useEffect(() => {
    if (!asks) return undefined
    let live = true
    const ask = () => asks().then((answer) => live && setSince(answer), () => live && setSince((had) => had ?? null))
    ask()
    const again = window.setInterval(() => { if (Meteor.status().connected) ask() }, SINCE_MS)
    return () => { live = false; window.clearInterval(again) }
  }, [])
  // (without a connection nothing is answered and nothing restored: said while that is so)
  useEffect(() => {
    const looks = window.setInterval(() => setOffline(!Meteor.status().connected), OFFLINE_MS)
    return () => window.clearInterval(looks)
  }, [])
  return (
    <Box data-version-look="" sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, flex: 1, minHeight: 0 }}>
      <Box><Button ref={back} color="secondary" onClick={onBack} sx={{ ml: -1 }}>← All versions</Button></Box>
      <Box sx={{ height: { xs: '45vh', sm: '52vh' }, minHeight: 200, flexShrink: 0, border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
        <SlateSnap slateSnapshot={version.snapshot} />
      </Box>
      <Typography variant="body2">{new Date(version.created).toLocaleString()}{says}</Typography>
      {failed && <Alert severity="error">{failed}</Alert>}
      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, alignItems: { xs: 'stretch', sm: 'center' }, gap: { xs: 1, sm: 2 } }}>
        <Button variant="contained" disabled={waits || offline || !onRestore || (Boolean(asks) && since === undefined)} onClick={(event) => { if (!isSlip({ detail: event.detail, ms: performance.now() - opened.current })) onRestore() }} sx={{ flexShrink: 0 }}>Restore this version</Button>
        <Typography variant="body2" color="text.secondary" data-version-since="" role="status">
          {offline ? NOT_CONNECTED : asks ? since !== undefined && `${sinceWords(since)} ${KEPT_AS_BEFORE}` : 'Only the notes that went come back. Nothing on the slate now is replaced.'}
        </Typography>
      </Box>
    </Box>
  )
}

export default function SlateSnapshots({
  open,
  slate,
  onDialogClosed,
  onRestored,
  save,
  projectKey = null,
  manage = false,
  // the workshops of a slate with a board, as far as the page has them: a version brings back what lies beside the board
  boards = null,
  canReview = false,
  // shows a card on the canvas by its note's id
  onShowCard = () => {},
  putWordsBack = null,
}) {
  // Versions: the signed-off versions (everyone who can open the slate), and the versions kept in the last three days: when
  // this person undid or redid (the slate's owner and its project's managers), and the slate as it was right before each
  // restore of theirs (whoever may edit it), words of theirs that a teammate's save went over (`words`), and the slate while people
  // work on it (unless the server's operator turned that off) and before a save took all or most of its notes away (whoever looks after the slate).
  const [tab, setTab] = React.useState('signed')
  const openSignOff = useSetAtom(signOffDialog)
  const reloadKey = useAtomValue(signOffCount)
  const snapsPerPage = 4
  const [isLoading, setLoading] = React.useState(true)
  const [snapshots, setSnapshots] = React.useState([])
  const [totalSnaps, setTotalSnaps] = React.useState(0)
  const [snapPage, setSnapPage] = React.useState(0)
  const [failed, setFailed] = React.useState('')
  const [waits, setWaits] = React.useState(false)
  const tell = useSetAtom(globalMessage)
  // the version that is looked at, large; and which one was, for the focus as the list is back
  const [look, setLook] = React.useState(null)
  const looked = React.useRef(null)
  const small = useMediaQuery((theme) => theme.breakpoints.down('sm'))
  const place = React.useRef(null) // (a new one each time the panel or its tab is opened)
  useEffect(() => {
    place.current = {}
    return () => { place.current = null }
  }, [open, tab])
  useEffect(() => { setLook(null); looked.current = null }, [open, tab])
  const toLook = (version) => { looked.current = version._id; setFailed(''); setLook(version) }
  const toList = () => { setFailed(''); setLook(null) }
  const focusLooked = (el, id) => { if (el && looked.current === id) { looked.current = null; el.focus() } }
  const door = React.useRef(null)
  door.current ??= restoreDoor({ waits: setWaits, where: () => place.current, tell })
  const [words, setWords] = React.useState([])
  // whether this person is told of the versions Slatebox keeps by itself (server/slate-versions/emptied-for.mjs)
  const [emptied, setEmptied] = React.useState(false)
  // whether the slate has a board, and its cards, as the server says it
  const [held, setHeld] = React.useState({ board: false, cards: [] })
  const board = Boolean(boards) || held.board
  const recent = board ? manage && (emptied || totalSnaps > 0) : manage || totalSnaps > 0 || words.length > 0
  // who changed what on its boards ({ changes, total }): read each time the window opens, null for who may not read it
  const [changed, setChanged] = React.useState(null)
  // (asked anew when this person's team changes with the window open: who left it reads none of it)
  const team = useTracker(() => Meteor.user()?.orgId ?? null, [])
  useEffect(() => {
    setChanged(null)
    if (!open || !board || !slate?.shareId) return undefined
    let live = true
    readBoardChanges(slate.shareId).then((first) => live && setChanged(first), () => {}) // (refused: the window has no such tab)
    return () => { live = false }
  }, [open, board, slate?.shareId, team])
  const shown = (tab === 'recent' && !recent) || (tab === 'changes' && !changed) ? 'signed' : tab
  // how many notes each version kept before notes went brings back, counted as the list arrives
  const [counts, setCounts] = React.useState({})

  async function get() {
    if (open) {
      const getSnaps = await Meteor.callAsync(
        CONSTANTS.methods.slates.getSnapshots,
        {
          slateId: slate?.options.id,
          skip: snapPage * snapsPerPage,
          limit: snapsPerPage,
          ...(projectKey && { projectKey }),
        }
      )
      // (someone who may only read is answered with nothing)
      setTotalSnaps(getSnaps.count ?? 0)
      const allSnaps = getSnaps.snaps ?? []
      setWords(getSnaps.words ?? [])
      setEmptied(getSnaps.emptied === true)
      setHeld({ board: getSnaps.board === true, cards: getSnaps.cards ?? [] })
      setCounts(countsOf(allSnaps, cardsOn(getSnaps.cards ?? [])))
      setLoading(false)
      setSnapshots(allSnaps)
    } else {
      setSnapshots([])
      setWords([])
    }
  }

  useEffect(() => {
    setLoading(true)
    setFailed('')
  }, [open])

  useEffect(() => {
    window.requestAnimationFrame(() => {
      get()
    })
  }, [snapPage, open])

  // `read` gives the version's own slate: a signed-off one is read from the server first, and that may fail too.
  const restore = (which, read) => door.current(async () => {
    const json = await read()
    const answer = await putBack(slate, {
      which,
      version: JSON.parse(json),
      save,
      // (asked once: a connection lost meanwhile is an answer too, never a version put back minutes later)
      send: (input) => Meteor.applyAsync('versions.putBack', [input, projectKey ? { projectKey } : {}], { noRetry: true, returnServerResultPromise: true }),
      behind: (all) => readVersion(slate, all),
      exported: () => exportForSave(slate),
      connected: () => Meteor.status().connected,
      newId: () => Random.id(32),
    })
    if (answer.warnings?.length) window.dispatchEvent(new CustomEvent(DRAWING_LEFT, { detail: answer.warnings[0] }))
    mirrorLoadedOptions(slate, slate.v2)
    onRestored(replacedNotice(answer))
  })
  // What the slate holds with the version put back, as the server makes it (server/slate-versions/core.mjs).
  const cardsOn = (theirs) => new Set([...theirs, ...cardIds(boards ?? [])])
  const cards = () => cardsOn(held.cards)
  const docOf = ({ snapshot, kept, gone, cards: were }) => {
    const [now, version] = [exportForSave(slate), JSON.parse(snapshot)]
    if (kept === 'emptied') return { ...now, nodes: notesPutBack(now.nodes, version.nodes, gone ?? [], cards()) }
    if (board) return { ...now, nodes: besidePutBack(now.nodes, version.nodes, cards(), new Set(were)) }
    return { ...version, nodes: withAnswersOf(now.nodes, version.nodes) }
  }
  /** What a version kept before notes went says of itself: how many of them come back. */
  const countOf = ({ snapshot, gone }, onBoards = cards()) => comingBack(exportForSave(slate).nodes, JSON.parse(snapshot).nodes, gone ?? [], onBoards).length
  const countsOf = (versions, onBoards) => Object.fromEntries([...versions.filter(({ kept }) => kept === 'emptied').map((version) => {
    try { return [version._id, countOf(version, onBoards)] } catch { return [version._id, null] } // (one that can't be read says so when it is pressed)
  }),
  // (a version without a note has nothing to go back to: a page that left right after an undo kept such ones)
  ...versions.filter(({ kept, snapshot }) => kept !== 'emptied' && holdsNoNotes(snapshot)).map(({ _id }) => [_id, 0])])
  const nothingIn = ({ _id }) => counts[_id] === 0
  const comesOf = (version) => {
    const count = counts[version._id] ?? null
    if (count === null) return ''
    if (!count) return version.kept === 'emptied' ? ' · its notes are all here' : ' · no notes in it'
    return count === 1 ? ' · 1 note comes back' : ` · ${count} notes come back`
  }
  // (whose later work goes: every time one is looked at, not only what was saved in the last seconds)
  const askSince = (version) => async () => (await Meteor.callAsync(CONSTANTS.methods.slates.getSnapshots, { slateId: slate?.options.id, changedSince: version._id, ...(projectKey && { projectKey }) })).since ?? null
  const saysOf = (version) => (version.kept === 'before' ? ' · Before the restore' : '') + comesOf(version)
  const restoreRecent = async (version) => {
    setFailed('')
    if (version.kept !== 'emptied' && nothingIn(version)) return
    try {
      // (a teammate may have put them back since the list came)
      if (version.kept === 'emptied' && !countOf(version)) { setCounts((had) => ({ ...had, [version._id]: 0 })); return }
      await restore({ versionId: version._id }, () => JSON.stringify(docOf(version)))
    } catch (error) {
      setFailed(failedWords(error))
    }
  }

  // The slate as it was right before words of theirs went, read when it is asked for.
  const versionOf = async ({ _id }) => {
    const { version } = await Meteor.callAsync(CONSTANTS.methods.slates.getSnapshots, { slateId: slate?.options.id, versionId: _id, ...(projectKey && { projectKey }) })
    if (!version) throw new Error(REPLACED_WORDS.notRead)
    return version.snapshot
  }
  const restoreWhole = async (row) => {
    setFailed('')
    try {
      await restore({ versionId: row._id }, () => versionOf(row))
    } catch (error) {
      setFailed(failedWords(error))
    }
  }
  // One of these texts into its note again. The panel closes: nothing is drawn on the slate while it is open.
  const putBackWords = async (row, word) => {
    const onSlate = (slate?.nodes?.allNodes ?? []).some((note) => note.options.id === word.id)
    let note = null
    try { note = noteWith(word, onSlate, onSlate ? null : JSON.parse(await versionOf(row))) } catch { return REPLACED_WORDS.notRead }
    if (!note || !putWordsBack) return REPLACED_WORDS.gone
    const cannot = () => tell({ visible: true, severity: 'warning', autoHide: 12000, text: REPLACED_WORDS.notNow })
    if (!putWordsBack([note], () => tell({ visible: true, severity: 'success', autoHide: 12000, text: REPLACED_WORDS.back }), cannot)) return REPLACED_WORDS.notNow
    closeSlateSnapshots()
    return null
  }

  const closeSlateSnapshots = () => {
    setLoading(true)
    setSnapshots([])
    setSnapPage(0)
    onDialogClosed()
  }

  const aboutTab = () => {
    if (shown === 'changes') return 'Who changed what on the board in the last 30 days. Press a change to see its card.'
    if (shown === 'signed') return 'Versions someone reviewed and signed off. Free for everyone.'
    const back = board ? 'Open one to see it large and restore it: the notes beside the board become what they were then, and the board stays as it is.' : 'Open one to see it large and restore it: the slate as it is now is kept here too.'
    if (!emptied) return `A version is kept for three days when you undo, redo or restore. ${back}`
    if (keepsVersionsHere()) return `Saved automatically while you work, for three days. ${back} One that says how many notes come back puts only those back.`
    return `A version is kept for three days when you undo, redo or restore. ${back} One is also kept when all or most of the notes${board ? ' beside the board' : ''} are removed at once: open it to put those notes back.`
  }

  return (
    <Dialog
      maxWidth="lg"
      fullWidth
      fullScreen={small}
      // Escape leads from the large look to the list, and from there out
      onClose={(event, reason) => (look && reason === 'escapeKeyDown' ? toList() : closeSlateSnapshots())}
      aria-labelledby="slate-snapshot-title"
      open={open}
    >
      <DialogContent sx={{ minHeight: '300px', p: { xs: 2, sm: 3 } }}>
        <DialogTitle
          id="slate-snapshot-title"
          onClose={closeSlateSnapshots}
          title={look ? 'Restore an earlier version' : 'Versions'}
          description={look ? '' : aboutTab()}
        />
        {!look && (recent || changed) && (
          <Tabs value={shown} onChange={(e, next) => setTab(next)} aria-label="Versions">
            <Tab value="signed" label="Signed off" />
            {recent && <Tab value="recent" label="Recent" />}
            {changed && <Tab value="changes" label="Changes" />}
          </Tabs>
        )}
        {waits && <Alert severity="info" role="status" icon={<CircularProgress size={20} />} sx={{ my: 2 }}>Restoring this version…</Alert>}
        {shown === 'changes' && <BoardChanges shareId={slate.shareId} first={changed} onRefused={() => setChanged(null)} onShow={(noteId) => { closeSlateSnapshots(); onShowCard(noteId) }} />}
        {shown === 'signed' && (
          <SignedOffVersions
            busy={waits}
            open={open}
            shareId={slate?.shareId}
            canRestore={manage && !board}
            reloadKey={reloadKey}
            onRestore={restore}
            onMarkReviewed={canReview ? () => openSignOff('review') : undefined}
          />
        )}
        {shown === 'recent' && look && (
          <VersionLook
            key={look._id}
            version={look}
            says={saysOf(look)}
            waits={waits}
            failed={failed}
            asks={look.kept === 'emptied' ? null : askSince(look)}
            onBack={toList}
            onRestore={nothingIn(look) ? null : () => { restoreRecent(look) }}
          />
        )}
        {shown === 'recent' && !look && (
        <Container component="main" disableGutters sx={{ mt: 2 }}>
          {failed && <Alert severity="error" sx={{ mb: 2 }}>{failed}</Alert>}
          <ReplacedWords rows={words} busy={waits} onPut={putBackWords} onWhole={restoreWhole} />
          {!isLoading && snapshots.length === 0 ? words.length === 0 && (
            <Box p={2} m={2}>
              No recent versions yet
            </Box>
          ) : (
            <Box component="ul" data-versions="" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 2, gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' } }}>
              {isLoading ? Array.from({ length: snapsPerPage }, (_, i) => (
                <li key={i}><Skeleton variant="rounded" animation="wave" width="100%" height={260} /></li>
              )) : snapshots.map((ssnap) => (
                <Box component="li" key={ssnap._id} sx={{ position: 'relative', display: 'flex', flexDirection: 'column', border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
                  <Box sx={{ height: { xs: 180, sm: 260 }, opacity: nothingIn(ssnap) ? 0.5 : 1 }}>
                    <SlateSnap slateSnapshot={ssnap.snapshot} />
                  </Box>
                  <Box sx={{ px: 2, py: 1.25, borderTop: 1, borderColor: 'divider' }}>
                    <Typography variant="body2">{new Date(ssnap?.created).toLocaleString()}</Typography>
                    {saysOf(ssnap) && <Typography variant="body2" color="text.secondary">{saysOf(ssnap).replace(/^ · /, '')}</Typography>}
                  </Box>
                  {/* (all of the card, whatever is drawn in it) */}
                  <ButtonBase
                    ref={(el) => focusLooked(el, ssnap._id)}
                    aria-label={`Look at the version of ${new Date(ssnap?.created).toLocaleString()}${saysOf(ssnap)}`}
                    disabled={nothingIn(ssnap)}
                    onClick={() => toLook(ssnap)}
                    sx={{ position: 'absolute', inset: 0, borderRadius: 1, '&:hover': { boxShadow: (theme) => `inset 0 0 0 1px ${theme.palette.secondary.main}` }, '&.Mui-focusVisible': { boxShadow: (theme) => `inset 0 0 0 3px ${theme.palette.secondary.main}` } }}
                  />
                </Box>
              ))}
            </Box>
          )}
          <Grid
            container
            justifyContent="space-between"
            sx={{ marginTop: '20px' }}
          >
            <Grid>
              {!isLoading && snapPage > 0 && (
                <Button
                  color="secondary"
                  fullWidth
                  variant="outlined"
                  onClick={() => {
                    setSnapPage(snapPage - 1)
                  }}
                >
                  Previous
                </Button>
              )}
            </Grid>
            <Grid>
              {!isLoading && (snapPage + 1) * snapsPerPage < totalSnaps && (
                <Button
                  color="secondary"
                  fullWidth
                  variant="outlined"
                  onClick={(e) => {
                    setSnapPage(snapPage + 1)
                  }}
                >
                  Next
                </Button>
              )}
            </Grid>
          </Grid>
        </Container>
        )}
      </DialogContent>
    </Dialog>
  )
}

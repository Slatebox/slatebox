/* eslint-disable no-underscore-dangle */
/* eslint-disable new-cap */
import Container from '@mui/material/Container'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { useTracker } from 'meteor/react-meteor-data'
import React, { useEffect } from 'react'
import MuiDialogTitle from '@mui/material/DialogTitle'
import CloseIcon from '@mui/icons-material/Close'
import ImageList from '@mui/material/ImageList'
import ImageListItemBar from '@mui/material/ImageListItemBar'
import ImageListItem from '@mui/material/ImageListItem'
import Grid from '@mui/material/Grid2'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import DialogContent from '@mui/material/DialogContent'
import Dialog from '@mui/material/Dialog'
import Alert from '@mui/material/Alert'
import CircularProgress from '@mui/material/CircularProgress'
import Skeleton from '@mui/material/Skeleton'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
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
import { DRAWING_LEFT, exportForSave, readVersion } from '../../../api/client/saveSlateLite'
import { besidePutBack, cardIds, comingBack, holdsNoNotes, notesPutBack, withAnswersOf } from '../../../api/common/notes-back.mjs'
import { keepsVersionsHere } from '../../../api/common/kept-versions-flag.mjs'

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
  const place = React.useRef(null) // (a new one each time the panel or its tab is opened)
  useEffect(() => {
    place.current = {}
    return () => { place.current = null }
  }, [open, tab])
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

  // eslint-disable-next-line react/no-unstable-nested-components
  function SlateSnap({ slateSnapshot, onSlateClicked, off = false }) {
    const id = Random.id()
    useEffect(() => {
      async function create() {
        const events = {
          onCanvasClicked() {
            if (onSlateClicked) onSlateClicked()
          },
          onFollowLink: (link) => followWebLink(link),
        }
        const ss = await new Slatebox.slate(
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
          events
        ).init()
        ss.loadJSON(slateSnapshot)
        window.requestAnimationFrame(() => {
          ss.controller.scaleToFitAndCenter()
        })
      }
      create()
    }, [])
    return (
      <Box
        id={`snap_${id}`}
        sx={{
          height: 'inherit',
          width: 'inherit',
          cursor: off ? 'default' : 'pointer',
          transition: 'all 200ms',
          ...(off ? { opacity: 0.5 } : { '&:hover': { transform: 'scale(1.3)' } }),
        }}
      />
    )
  }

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
    const back = board ? 'Click one to go back to it: the notes beside the board become what they were then, and the board stays as it is.' : 'Click one to go back to it: the slate as it is now is kept here too.'
    if (!emptied) return `A version is kept for three days when you undo, redo or restore. ${back}`
    if (keepsVersionsHere()) return `Saved automatically while you work, for three days. ${back} One that says how many notes come back puts only those back.`
    return `A version is kept for three days when you undo, redo or restore. ${back} One is also kept when all or most of the notes${board ? ' beside the board' : ''} are removed at once: click it to put those notes back.`
  }

  const DialogTitle = (props) => {
    const { children, classes, onClose, title, description, ...other } = props
    return (
      // eslint-disable-next-line react/jsx-props-no-spreading
      <Grid container>
        <Grid size={11}>
          <MuiDialogTitle {...other}>
            <Typography variant="h6" color="secondary">
              {title}
            </Typography>
            <Typography variant="body2">{description}</Typography>
          </MuiDialogTitle>
        </Grid>
        <Grid size={1}>
          {onClose ? (
            <IconButton
              aria-label="close"
              className="closeButton"
              onClick={onClose}
            >
              <CloseIcon />
            </IconButton>
          ) : null}
        </Grid>
      </Grid>
    )
  }

  return (
    <Dialog
      maxWidth="lg"
      fullWidth
      onClose={closeSlateSnapshots}
      aria-labelledby="slate-snapshot-dialog"
      open={open}
      PaperProps={{
        sx: {
          opacity: '0.93',
        },
      }}
    >
      <DialogContent sx={{ minHeight: '300px', overflow: 'hidden' }}>
        <DialogTitle
          id="slate-snapshot-title"
          onClose={closeSlateSnapshots}
          title="Versions"
          description={aboutTab()}
        />
        {(recent || changed) && (
          <Tabs value={shown} onChange={(e, next) => setTab(next)} sx={{ px: 3 }} aria-label="Versions">
            <Tab value="signed" label="Signed off" />
            {recent && <Tab value="recent" label="Recent" />}
            {changed && <Tab value="changes" label="Changes" />}
          </Tabs>
        )}
        {waits && <Alert severity="info" role="status" icon={<CircularProgress size={20} />} sx={{ mx: 3, my: 2 }}>Restoring this version…</Alert>}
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
        {shown === 'recent' && (
        <Container component="main" sx={{ margin: '5px' }}>
          {failed && <Alert severity="error" sx={{ mb: 2 }}>{failed}</Alert>}
          <ReplacedWords rows={words} busy={waits} onPut={putBackWords} onWhole={restoreWhole} />
          {!isLoading && snapshots.length === 0 ? words.length === 0 && ( // eslint-disable-line no-nested-ternary
            <Box p={2} m={2}>
              No recent versions yet
            </Box>
          ) : (
            <div>
              {isLoading ? (
                <ImageList gap={5} cols={2} rowHeight={300}>
                  {Array.from({ length: snapsPerPage }).map((i, ind) => {
                    ;<ImageListItem key={ind}>
                      <Skeleton
                        variant="rect"
                        animation="wave"
                        width="100%"
                        height="100%"
                      />
                    </ImageListItem>
                  })}
                </ImageList>
              ) : (
                <ImageList gap={5} cols={2} rowHeight={300}>
                  {snapshots.map((ssnap) => (
                    <ImageListItem
                      key={ssnap._id}
                      aria-disabled={nothingIn(ssnap) || undefined}
                      sx={{ cursor: waits ? 'progress' : nothingIn(ssnap) ? 'default' : 'pointer', overflow: 'hidden' }} // eslint-disable-line no-nested-ternary
                    >
                      <SlateSnap
                        off={nothingIn(ssnap)}
                        slateSnapshot={ssnap.snapshot}
                        onSlateClicked={() => {
                          restoreRecent(ssnap)
                        }}
                      />
                      <ImageListItemBar
                        sx={{ height: '40px' }}
                        title={
                          <Typography variant="body2">
                            {new Date(ssnap?.created).toLocaleString()}{saysOf(ssnap)}
                          </Typography>
                        }
                      />
                    </ImageListItem>
                  ))}
                </ImageList>
              )}
            </div>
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

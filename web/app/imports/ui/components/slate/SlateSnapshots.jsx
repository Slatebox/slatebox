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
import Skeleton from '@mui/material/Skeleton'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import { useAtomValue, useSetAtom } from 'jotai'
import SignedOffVersions from './SignedOffVersions'
import BoardChanges, { readBoardChanges } from './BoardChanges'
import { signOffCount, signOffDialog } from '../../jotai/atoms'
import { Slatebox } from 'slateboxjs'
import '../../../api/client/stickyShape'
import CONSTANTS from '../../../api/common/constants'
import { followWebLink } from '../../../api/common/web-link.mjs'
import { mirrorLoadedOptions, versionOnto } from '../../../api/client/slate-load-slices.mjs'
import { cardIds, comingBack, holdsNoNotes, notesPutBack, withAnswersOf, withQuestionsOf } from '../../../api/common/notes-back.mjs'
import { exportForSave } from '../../../api/client/saveSlateLite'
import { replaceInOwnStep } from '../../../api/client/replaceSlate.mjs'

export default function SlateSnapshots({
  open,
  slate,
  onDialogClosed,
  onRestored,
  mayEdit,
  manage = false,
  // the workshops of a slate with a board, as far as the page has them: its only versions are those kept before notes went
  boards = null,
  canReview = false,
  // shows a card on the canvas by its note's id
  onShowCard = () => {},
}) {
  // Versions: the signed-off versions (everyone who can open the slate), and the versions kept in the last three days,
  // when this person undid or redid and before a save took all or most of the notes away (the slate's owner and its
  // project's managers, who can restore them).
  const [tab, setTab] = React.useState('signed')
  const openSignOff = useSetAtom(signOffDialog)
  const reloadKey = useAtomValue(signOffCount)
  const snapsPerPage = 4
  const [isLoading, setLoading] = React.useState(true)
  const [snapshots, setSnapshots] = React.useState([])
  const [totalSnaps, setTotalSnaps] = React.useState(0)
  // whether this person is told of versions kept before the notes went (server/slate-versions/emptied-for.mjs); on a slate with a
  // board there are no others
  const [emptied, setEmptied] = React.useState(false)
  // whether the slate has a board, and its cards, as the server says it
  const [held, setHeld] = React.useState({ board: false, cards: [] })
  const board = Boolean(boards) || held.board
  const recent = manage && (emptied || !board)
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
  const [snapPage, setSnapPage] = React.useState(0)
  const [failed, setFailed] = React.useState('')
  const restoring = React.useRef(false)

  async function get() {
    if (open && manage) {
      const getSnaps = await Meteor.callAsync(
        CONSTANTS.methods.slates.getSnapshots,
        {
          slateId: slate?.options.id,
          skip: snapPage * snapsPerPage,
          limit: snapsPerPage,
        }
      )
      setTotalSnaps(getSnaps.count ?? 0)
      setEmptied(getSnaps.emptied === true)
      setHeld({ board: getSnaps.board === true, cards: getSnaps.cards ?? [] })
      const allSnaps = getSnaps.snaps ?? [] // (somebody who may only edit is given none)
      setLoading(false)
      setCounts(countsOf(allSnaps, cardsOn(getSnaps.cards ?? [])))
      setSnapshots(allSnaps)
    } else {
      setSnapshots([])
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

  // One step of this person's own, as a style is: here, in the room for everyone who has the slate open, and in the next save.
  // One at a time: true once it is drawn, false for a click while another is under way. The server is asked first whether they
  // may still edit the slate: a version drawn without that would stand on this page alone.
  const restore = async (doc, more) => {
    if (restoring.current) return false
    restoring.current = true
    try {
      // (asked once: a connection lost meanwhile is an answer too, never a version drawn minutes later)
      const may = Meteor.status().connected ? await mayEdit().catch((error) => { if (error?.error !== 'invocation-failed') throw error; return null }) : null
      if (may === null) throw new Error('You are offline. Restore this version once you are back online.')
      if (!may) throw new Error('You can no longer edit this slate, so the version was not restored.')
      await replaceInOwnStep(slate.v2, doc(), 'restored', [], more)
      slate.restored = true // (once it is drawn: its save, a moment later, says what could not be kept: saveSlateLite.js)
      mirrorLoadedOptions(slate, slate.v2)
      onRestored()
      return true
    } finally {
      restoring.current = false
    }
  }
  // (kept before notes went: those come back, and nothing that stands is touched)
  const cardsOn = (theirs) => new Set([...theirs, ...cardIds(boards ?? [])])
  const cards = () => cardsOn(held.cards)
  const docOf = ({ snapshot, kept, gone }) => {
    const now = exportForSave(slate)
    if (kept === 'emptied') return { ...now, nodes: notesPutBack(now.nodes, JSON.parse(snapshot).nodes, gone ?? [], cards()) }
    const doc = versionOnto(slate, snapshot)
    return { ...doc, nodes: withAnswersOf(now.nodes, doc.nodes) }
  }
  const signedDocOf = (json) => {
    const doc = versionOnto(slate, json)
    return { ...doc, nodes: withQuestionsOf(exportForSave(slate).nodes, doc.nodes) }
  }
  /** What a version kept before notes went says of itself: how many of them come back. */
  const countOf = ({ snapshot, gone }, onBoards = cards()) => comingBack(exportForSave(slate).nodes, JSON.parse(snapshot).nodes, gone ?? [], onBoards).length
  const countsOf = (versions, onBoards) => Object.fromEntries([...versions.filter(({ kept }) => kept === 'emptied').map((version) => {
    try { return [version._id, countOf(version, onBoards)] } catch { return [version._id, null] } // (one that can't be read says so when it is pressed)
  }),
  // (a version without a note has nothing to go back to: a page that left right after an undo kept such ones)
  ...versions.filter(({ kept, snapshot }) => kept !== 'emptied' && holdsNoNotes(snapshot)).map(({ _id }) => [_id, 0])])
  const nothingIn = ({ _id }) => counts[_id] === 0
  const saysOf = (version) => {
    const count = counts[version._id] ?? null
    if (count === null) return ''
    if (!count) return version.kept === 'emptied' ? ' · its notes are all here' : ' · no notes in it'
    return count === 1 ? ' · 1 note comes back' : ` · ${count} notes come back`
  }
  const restoreRecent = async (version) => {
    setFailed('')
    const emptiedOne = version.kept === 'emptied'
    if (!emptiedOne && nothingIn(version)) return
    try {
      // (a teammate may have put them back since the list came)
      if (emptiedOne && !countOf(version)) { setCounts((had) => ({ ...had, [version._id]: 0 })); return }
      await restore(() => docOf(version), emptiedOne ? { notesBack: true } : {})
    } catch (error) {
      setFailed(error.reason || error.message || 'This version could not be restored. Reload the page and try again.')
    }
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
    if (!emptied) return 'A version is kept when you undo or redo, for three days. Click one to go back to it: changes made since are lost.'
    if (board) return 'A version is kept when all or most of the notes beside the board are removed at once, for three days. Click one to put those notes back.'
    return 'A version is kept for three days when you undo or redo: click one to go back to it, and changes made since are lost. One is also kept when all or most of the notes are removed at once: click it to put those notes back.'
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
        {shown === 'changes' && <BoardChanges shareId={slate.shareId} first={changed} onRefused={() => setChanged(null)} onShow={(noteId) => { closeSlateSnapshots(); onShowCard(noteId) }} />}
        {shown === 'signed' && (
          <SignedOffVersions
            open={open}
            shareId={slate?.shareId}
            canRestore={manage && !board}
            reloadKey={reloadKey}
            onRestore={(json) => restore(() => signedDocOf(json))}
            onMarkReviewed={canReview ? () => openSignOff('review') : undefined}
          />
        )}
        {shown === 'recent' && (
        <Container component="main" sx={{ margin: '5px' }}>
          {failed && <Alert severity="error" sx={{ mb: 2 }}>{failed}</Alert>}
          {!isLoading && snapshots.length === 0 ? (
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
                      sx={{ cursor: nothingIn(ssnap) ? 'default' : 'pointer', overflow: 'hidden' }}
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

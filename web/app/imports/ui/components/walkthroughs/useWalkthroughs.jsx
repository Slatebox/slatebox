import React, { Suspense, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useSearchParams } from '../../router'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import MicIcon from '@mui/icons-material/Mic'
import PlayCircleOutline from '@mui/icons-material/PlayCircleOutline'
import { clock, transcriptNotice, walkthroughPath } from '../../../api/common/walkthroughs.mjs'
import { canRecord } from './recording.mjs'
import { useAtomValue } from 'jotai'
import { checksAnswered, slatePrivacy } from '../../jotai/atoms'
import { COPY_LINK_WORDS } from '../../../api/common/copy-link.mjs'
import { lazy } from '../../common/guarded'

// The recorder and the player load when first used: a slate's first paint never needs them.
const WalkthroughRecorder = lazy(() => import('./WalkthroughRecorder'))
WalkthroughRecorder.what = 'The recorder'
const WalkthroughPlayer = lazy(() => import('./WalkthroughPlayer'))
WalkthroughPlayer.what = 'The walkthrough'

const WALKTHROUGH_ID = /^[A-Za-z0-9]{1,40}$/

/**
 * Walkthroughs in the canvas header's Present menu: "Record a walkthrough" for people who may edit the
 * slate (in a browser that records audio), and "Walkthroughs" once the slate has any: play one, copy
 * its link or delete it. A walkthrough's link is the slate's own address with ?walkthrough=<id>, which
 * opens the player over the slate. Both play on the slate drawn on this page (window.slate), as the live
 * presenter does. → { items, view }
 */
export function useWalkthroughs({ enabled, shareId, slate, title, workshop, mayRecord, userId }) {
  const [search, setSearch] = useSearchParams()
  const asked = search.get('walkthrough')
  const [rows, setRows] = useState([])
  // on a course's knowledge check: learners get these once they have answered it (said to whoever may edit)
  const [learnersAnswerFirst, setLearnersAnswerFirst] = useState(false)
  const answered = useAtomValue(checksAnswered)
  const [recording, setRecording] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const [told, setTold] = useState('')
  // A walkthrough's link is the slate's address: on a private slate it opens only for people the slate is shared with,
  // and the person copying it is told so (copy-link.mjs).
  const closed = useAtomValue(slatePrivacy)?.isPrivate === true

  async function refresh() {
    if (!enabled || !shareId || !userId) { setRows([]); return }
    try {
      const got = await Meteor.callAsync('walkthroughs.list', { shareId })
      setRows(got.walkthroughs)
      setLearnersAnswerFirst(got.learnersAnswerFirst === true)
    }
    catch { setRows([]) }
  }
  useEffect(() => { refresh() }, [enabled, shareId, userId, answered])

  const play = (id) => {
    const next = new URLSearchParams(search)
    next.set('walkthrough', id)
    setSearch(next)
  }
  const stopPlaying = () => {
    const next = new URLSearchParams(search)
    next.delete('walkthrough')
    setSearch(next, { replace: true })
  }
  async function copy(id) {
    try { await navigator.clipboard.writeText(new URL(walkthroughPath(shareId, id), window.location.origin).href); setTold(closed ? COPY_LINK_WORDS.walkthroughPrivate : 'Link copied') }
    catch { setTold('Open it, then copy the link from the address bar') }
  }
  async function remove(id) {
    try { await Meteor.callAsync('walkthroughs.delete', { shareId, id }); setTold('Walkthrough deleted'); refresh() }
    catch (err) { setTold(err.reason || err.message || 'The walkthrough could not be deleted.') }
  }

  const items = enabled ? [
    mayRecord && canRecord() && { key: 'walkthrough', label: 'Record a walkthrough', hint: 'Talk over your slate; others replay it with the slate moving', icon: <MicIcon />, run: () => setRecording(true) },
    rows.length > 0 && { key: 'walkthroughs', label: `Walkthroughs (${rows.length})`, hint: 'Play one, copy its link or delete it', icon: <PlayCircleOutline />, run: () => setListOpen(true) },
  ].filter(Boolean) : []

  const playing = enabled && slate && WALKTHROUGH_ID.test(asked || '') ? asked : null
  const view = <>
    {(recording || playing) && <Suspense fallback={null}>
      {recording && <WalkthroughRecorder slate={window.slate} shareId={shareId} title={title} workshop={workshop}
        onSaved={() => refresh()} onClose={(saved) => { setRecording(false); if (saved?.id) play(saved.id) }} />}
      {!recording && playing && <WalkthroughPlayer key={`${playing}:${answered}`} slate={window.slate} shareId={shareId} id={playing} title={title} workshop={workshop} onClose={stopPlaying} />}
    </Suspense>}
    <Dialog open={listOpen} onClose={() => setListOpen(false)} fullWidth maxWidth="sm" aria-labelledby="sb-walkthroughs-title">
      <DialogTitle id="sb-walkthroughs-title">Walkthroughs</DialogTitle>
      <DialogContent>
        {told && <Typography variant="body2" role="status" sx={{ mb: 1 }}>{told}</Typography>}
        {learnersAnswerFirst && <Typography variant="body2" data-walkthroughs-after-answer sx={{ mb: 1, color: 'text.secondary' }}>Learners get these once they have answered this check.</Typography>}
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {rows.map((row) => <Box component="li" key={row.id} data-walkthrough-row={row.id} sx={{ py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
            <Typography sx={{ fontWeight: 700 }}>{row.title}</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {[row.by, new Date(row.createdAt).toLocaleDateString(), clock(row.seconds * 1000), `${row.chapters} chapter${row.chapters === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
            </Typography>
            {row.summary && <Typography variant="body2" sx={{ mt: .5 }}>{row.summary}</Typography>}
            {!row.summary && row.transcript !== 'done' && <Typography variant="caption" sx={{ color: 'text.secondary' }}>{transcriptNotice(row.transcript, row.transcriptReason)}</Typography>}
            <Box sx={{ display: 'flex', gap: 1, mt: 1, flexWrap: 'wrap' }}>
              <Button size="small" variant="contained" startIcon={<PlayCircleOutline />} onClick={() => { setListOpen(false); play(row.id) }}>Play</Button>
              <Button size="small" variant="outlined" onClick={() => copy(row.id)}>Copy link</Button>
              {mayRecord && <Button size="small" color="error" onClick={() => remove(row.id)}>Delete</Button>}
            </Box>
          </Box>)}
        </Box>
      </DialogContent>
      <DialogActions><Button onClick={() => setListOpen(false)}>Close</Button></DialogActions>
    </Dialog>
  </>
  return { items, view }
}

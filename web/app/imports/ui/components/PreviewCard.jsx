import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import { CHECK_INK } from './ConversationPanel'
import { listWords } from '../../api/common/chat-words.mjs'
import { besideWhat } from '../common/beforeAfter.mjs'
import { shownPaste } from '../../api/common/pasted.mjs'

/** What waits to be kept, in Slatebox's own bubble: its name, one line of what to do, and only what cannot be seen on the slate (children). */
export default function PreviewCard({ label = 'Review the preview', heading, what = null, line, children = null }) {
  return <Box aria-label={label} role="group" data-preview-card="" sx={{ typography: 'body2', '& ul': { my: .5, pl: 2.5 } }}>
    <Typography variant="body2" sx={{ mb: .25, fontWeight: 700, overflowWrap: 'anywhere' }}>{heading}</Typography>
    {/* what it does to what is there, in one or two lines the code wrote (what-changed.mjs): before what the agent says of it */}
    {what?.length > 0 && <Typography variant="body2" data-what-changed="">{what.join(' ')}</Typography>}
    <Typography variant="body2" data-preview-line="">{line}</Typography>
    {children}
  </Box>
}

// a phone held sideways, or its keyboard up
const LOW = '@media (max-height:500px)'

// A button here goes away with what it did: pressed with a key, the message box has the focus then. (Pressed with a finger, a phone's keyboard stays away.)
const toBox = (event) => { if (!event.detail && event.target.closest('button')) event.currentTarget.closest('aside')?.querySelector('[data-message-box] textarea')?.focus({ preventScroll: true }) }

/**
 * Keep and Discard, stuck to the lower edge of the talk for as long as the preview waits, whatever is said after it.
 * check: what to look at before it is kept (a contact, a price). charged: that showing it was charged. note: why Keep waits, while another one is drawn. It has the whole width, so that it is one row (text set larger takes more); on a small screen that row moves sideways; beside the canvas it reaches into the margin, for a scroll bar takes 15px of it.
 */
export function KeepRow({ check = '', charged = '', note = '', label = 'Keep or discard this preview', children }) {
  return <Box component="li" sx={{ listStyle: 'none', position: 'sticky', bottom: 0, zIndex: 1, bgcolor: 'background.paper', backgroundImage: 'var(--Paper-overlay)', pt: .5, pb: 1, mt: -1, [LOW]: { pt: .25, pb: .25, '& .MuiTypography-root': { typography: 'caption', mb: .25 } } }}>
    {check && <Typography data-preview-check="" role="note" aria-live="polite" variant="body2" sx={{ color: theme => CHECK_INK[theme.palette.mode], mb: .5, overflowWrap: 'anywhere' }}>{check}</Typography>}
    {charged && <Typography data-preview-charged="" role="note" aria-live="polite" variant="body2" sx={{ mb: .5, overflowWrap: 'anywhere' }}>{charged}</Typography>}
    {note && <Typography role="note" variant="body2" color="text.secondary" sx={{ mb: .5 }}>{note}</Typography>}
    <Box role="group" aria-label={label} data-keep-row="" onClick={toBox} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: .25, '@media (min-width:1000px)': { mr: '-14px' }, '@media (max-width:999.98px) and (max-height:700px)': { flexWrap: 'nowrap', overflowX: 'auto', '& > *': { flex: 'none' } } }}>{children}</Box>
  </Box>
}
export const Keep = (props) => <Button variant="contained" size="small" {...props} />
export const Drop = (props) => <Button size="small" {...props} />
/** The presentation as it would be with this change (PlayPreview.jsx). */
export const Play = (props) => <Drop data-play-change="" aria-label="Play it as it would be" title="Play it as it would be" startIcon={<PlayArrowIcon />} sx={{ minWidth: 0, px: 1, '& .MuiButton-startIcon': { mr: .5 } }} {...props}>Play</Drop>
/** Back to the preview as it was before the last change. It says only Undo, so that it stands beside Keep and Discard. */
export const UndoChange = (props) => <Drop data-undo-change="" aria-label="Undo this change" title="Undo this change" sx={{ minWidth: 0, px: 1 }} {...props}>Undo</Drop>

/**
 * Answers to tap under a question, the last turn's own. inSight: the talk scrolls to them, under a short question (newestTurn.mjs).
 * On a narrow phone they start under Slatebox's mark, so that two stand beside each other; held sideways they are one row.
 */
export function Answers({ label = 'Suggested answers', inSight = false, items }) {
  return <Box role="group" aria-label={label} data-answers="" data-turn-choices={inSight ? '' : undefined} sx={{ display: 'flex', flexWrap: 'wrap', gap: .75, mt: .5, '@media (max-width:479.98px)': { ml: '-34px', rowGap: .5, '& > *': { px: 1.25 } }, [LOW]: { flexWrap: 'nowrap', overflowX: 'auto', '& > *': { flex: 'none' } } }}>
    {items.map(({ label: name, ...rest }) => <Button key={name} size="small" variant="outlined" {...rest} sx={{ borderRadius: 5, px: 1.5, minHeight: 32, fontWeight: 500, textAlign: 'left', textTransform: 'none', color: 'text.primary', borderColor: 'divider', '@media (max-width:999.98px)': { minHeight: 44 } }}>{name}</Button>)}
  </Box>
}

/** What a preview does that cannot be seen by looking at the slate: words it changes, notes it takes away. */
export function PreviewChanges({ draft }) {
  const { changes, lineWords } = besideWhat(draft)
  return <>
    {changes.length > 0 && <Box component="section" aria-label="Notes this rewrites" sx={{ mt: .5 }}>
      <Typography variant="body2">Rewrites {changes.length === 1 ? '1 note' : changes.length + ' notes'}:</Typography>
      <ul>{changes.map(c => <li key={c.id}><s>{c.before}</s> → {c.after}</li>)}</ul>
    </Box>}
    {lineWords.length > 0 && <Box component="section" aria-label="Words this changes on lines" sx={{ mt: .5 }}>
      <Typography variant="body2">Changes the words on {lineWords.length === 1 ? '1 line' : lineWords.length + ' lines'}:</Typography>
      <ul>{lineWords.map(({ id, on, before, after }) => <li key={id}>{on && `${on}: `}{before && <s>{before}</s>}{before ? ' → ' : ''}{after || 'no words'}</li>)}</ul>
    </Box>}
    {draft.removed?.length > 0 && <Box component="section" aria-label="Notes this removes" sx={{ mt: .5 }}>
      <Typography variant="body2">Removes {draft.removed.length === 1 ? '1 note' : draft.removed.length + ' notes'}:</Typography>
      <ul>{draft.removed.map(r => <li key={r.id}>{r.text}</li>)}</ul>
    </Box>}
    {draft.files?.some(file => file.used) && <Typography variant="body2" sx={{ mt: .5 }} data-from-files="">From {listWords(draft.files.filter(file => file.used).map(file => shownPaste(file.name)))}.</Typography>}
    {draft.files?.filter(file => file.say).map(file => <Typography key={file.id} variant="body2" sx={{ mt: .5 }}>{file.say}</Typography>)}
  </>
}

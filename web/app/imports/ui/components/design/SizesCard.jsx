// A line of a design changed by hand, and the other sizes of it still say the old one: one small card at the foot offers the change there
// too. Where the pages are handed on (the page bar's Download, "is it ready?"), SizesDiffer names every such line, with a press for each
// wording. Neither changes anything by itself: a story may well say it in other words on purpose.
import React from 'react'
import Paper from '@mui/material/Paper'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import executeSlateOperations from '../../../api/client/executeSlateOperations'
import { useBottomTurn } from '../../../api/client/bottom-popups.mjs'
import { differWords, differing, stillWords, wordings } from '../../../api/common/design/differ.mjs'
import { readPages } from '../../../api/common/design/pages.mjs'
import { plainError } from '../../../api/common/plain-error.mjs'
import { PHOTO_CARD_MOVED, WORDS_CHANGED } from '../photos/photoBus'

const pagesOf = (slate) => readPages((slate?.v2 ?? slate)?.nodes?.allNodes ?? [])
const reason = (error) => plainError(error, 'That did not work. Try again.')
/** The lines said alike on every page, in one step to undo. */
async function agree(slate, pageId, lineIds, text = null) {
  const [{ agreeing }, pages] = [await import('../../../api/common/design/act.mjs'), pagesOf(slate)], page = pages.find(({ id }) => id === pageId)
  if (!page) return
  const { ops } = agreeing(pages, page, { lines: differing(pages, page).filter(({ o }) => lineIds.includes(o.id)), text })
  if (!ops.length) throw new Error('Those lines are locked. Unlock them first.')
  await executeSlateOperations({ slate, plan: { message: 'The pages say the same now.', operations: ops }, userMessage: '', as: 'own' })
}
const short = (text) => (text.length > 40 ? `${text.slice(0, 38).trimEnd()}…` : text)

/** After a change by hand (Canvas.jsx tells of it, WORDS_CHANGED). place: where the photo layer's one card stands. */
export default function SizesCard({ slate, place }) {
  const [on, setOn] = React.useState(null) // { page, line, words }
  const [error, setError] = React.useState('')
  const look = React.useCallback((noteId) => {
    const pages = pagesOf(slate), page = pages.find(({ parts }) => parts.some(({ id }) => id === noteId)), line = page && differing(pages, page).find(({ o }) => o.id === noteId)
    return line ? { page: page.id, line: noteId, words: stillWords(line) } : null
  }, [slate])
  React.useEffect(() => {
    let timer = null
    // (when all of it has landed: a sentence changes every size, one note after another)
    const heard = ({ detail }) => { clearTimeout(timer); timer = setTimeout(() => { setError(''); setOn((was) => look(detail?.id) ?? (was && look(was.line))) }, 400) }
    window.addEventListener(WORDS_CHANGED, heard)
    return () => { clearTimeout(timer); window.removeEventListener(WORDS_CHANGED, heard) }
  }, [look])
  const up = Boolean(on), turn = useBottomTurn('sizes', up)
  React.useLayoutEffect(() => { window.dispatchEvent(new Event(PHOTO_CARD_MOVED)) }, [up, turn])
  const change = async () => { try { await agree(slate, on.page, [on.line]); setOn(null) } catch (problem) { setError(reason(problem)) } }
  if (!on || !turn) return null
  return (
    <Paper elevation={3} role="status" data-photo-card={'top' in place ? 'top' : 'foot'} data-sizes-card="" sx={{ ...place, width: 'min(460px, calc(100% - 24px))', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto 44px', alignItems: 'center', gap: 1, pl: 2, pr: 0.5, py: 0.5, borderRadius: 2, fontSize: 14, lineHeight: 1.4 }}>
      <Box sx={{ py: 0.75, overflowWrap: 'anywhere' }}>{on.words}{error && <Box role="alert" sx={{ color: 'error.main' }}>{error}</Box>}</Box>
      <Button size="small" sx={{ minHeight: 44, textTransform: 'none' }} onClick={change} data-sizes-too="">Change it too</Button>
      <IconButton aria-label="Leave it" sx={{ width: 44, height: 44 }} onClick={() => setOn(null)}><CloseIcon fontSize="small" /></IconButton>
    </Paper>
  )
}

/** Every line a page says otherwise than its other sizes, each with the wordings to choose from. Nothing when they agree. children(differ): what the check found, over it. */
export function SizesDiffer({ slate, pageId, children = null }) {
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const pages = pagesOf(slate), page = pages.find(({ id }) => id === pageId), lines = differing(pages, page)
  const press = (ids, text) => async () => {
    setBusy(true); setError('')
    try { await agree(slate, pageId, ids, text) } catch (problem) { setError(reason(problem)) }
    setBusy(false)
  }
  const small = { minHeight: 32, minWidth: 0, maxWidth: '100%', px: 1.25, py: 0.25, borderRadius: 4, textTransform: 'none', textAlign: 'left', lineHeight: 1.35 }
  return <>
    {children?.(lines.length > 0)}
    {lines.length > 0 && <Box component="ul" aria-label="What the pages say differently" data-sizes-differ={lines.length} sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 1.25, fontSize: 13, lineHeight: 1.45 }}>
      {lines.map((line) => <Box component="li" key={line.o.id} data-sizes-line={line.o.partName ?? ''} sx={{ display: 'grid', gridTemplateColumns: '18px minmax(0, 1fr)', columnGap: 1, rowGap: 0.75, alignItems: 'start' }}>
        <ErrorOutlineIcon color="warning" sx={{ fontSize: 18, mt: '1px' }} aria-hidden />
        <Box component="span" sx={{ overflowWrap: 'anywhere' }}>{differWords(page, line)}</Box>
        <Box sx={{ gridColumn: 2, display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
          {wordings(line).map((text) => <Button key={text} size="small" variant="outlined" disabled={busy} onClick={press([line.o.id], text)} aria-label={`Use “${text}” on every page`} title={`Use “${text}” on every page`} sx={small} data-sizes-say="">Use “{short(text)}”</Button>)}
        </Box>
      </Box>)}
      {lines.length > 2 && <Box component="li"><Button size="small" variant="outlined" disabled={busy} onClick={press(lines.map(({ o }) => o.id))} sx={small} data-sizes-all="">Make them all say what this page says</Button></Box>}
    </Box>}
    {error && <Box role="alert" sx={{ fontSize: 13, color: 'error.main' }}>{error}</Box>}
  </>
}

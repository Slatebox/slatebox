import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import { calmMotion, focusNote } from '../../common/note-focus.mjs'

const read = () => import('../../../api/common/design/unfinished.mjs')
const settled = new Set() // what somebody said may go out as it stands, until something of it changes

/**
 * Before pages that still hold a stand-in or an empty photo place are downloaded, sent or printed: asked once for the same state
 * of them, and nothing is held back.
 * → { ask(pages, go): go now, or once the person says so; line: what stands under the button while it asks, or null }. alone: the design has one page.
 */
export function useUnfinishedLine(slate, { alone = false, verb = 'Download' } = {}) {
  const [asked, setAsked] = React.useState(null) // { left, say, seen, go, verb }
  React.useEffect(() => { read().catch(() => {}) }, []) // (there before the press: a phone sends a file only right after one)
  const ask = async (pages, go, called = verb) => {
    let unfinished
    try { unfinished = await read() } catch { return go() } // (a page that lost its server: the file is theirs all the same)
    const left = unfinished.unfinishedOn(pages)
    if (!left || settled.has(left.state)) return go()
    setAsked({ left, say: unfinished.unfinishedWords(left, { alone }), seen: unfinished.unfinishedSeen(left, 'file'), go, verb: called })
  }
  const small = { minHeight: 36, borderRadius: 5, textTransform: 'none' }
  const line = asked && <Box role="alert" data-unfinished="download" sx={{ display: 'grid', gap: 1, fontSize: 13, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
    <span>{asked.say} {asked.seen}</span>
    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
      <Button variant="outlined" sx={small} onClick={() => { setAsked(null); focusNote(slate?.v2 ?? slate, asked.left.first, { reduced: calmMotion() }) }} data-unfinished-go="">Go to it</Button>
      <Button variant="contained" disableElevation sx={small} onClick={() => { settled.add(asked.left.state); setAsked(null); asked.go() }} data-unfinished-anyway="">{asked.verb} anyway</Button>
    </Box>
  </Box>
  return { ask, line, forget: () => setAsked(null) }
}

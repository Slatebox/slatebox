import React, { useEffect, useId, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import InputBase from '@mui/material/InputBase'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import MakeTag from './MakeTag'
import MessageFiles, { DropHere, Paperclip } from '../MessageFiles'
import { notUp, pastedFiles } from '../useChatFiles'
import { PANE_WORDS } from '../../../api/common/ask-pane.mjs'
import { useArt } from './MakeTile'
import TooLong from '../TooLong'
import ReadableRed from '../../common/ReadableRed'
import { DOOR } from '../../../api/common/make/list.mjs'
import { tooLongLine } from '../../../api/common/words-limit.mjs'

/**
 * The box under "What should we make?", with what was picked as a tag in it: on the page (big) and on the card. The words and the
 * tag are the caller's, and files (useChatFiles) is its paperclip: pressed, dropped on the box or pasted into it (over: a file is held over the page, which takes it anywhere). Backspace at the start of the words takes the tag off. Enter makes it; Shift+Enter starts a line.
 */
export default function MakeBox({ text, onText, row = null, onClear, onSubmit, ready, inputRef, big = false, focus = false, button = true, input = {}, files = null, over = false }) {
  const pictures = useArt(), longId = useId()
  const phone = useMediaQuery((theme) => theme.breakpoints.down('sm'), { noSsr: true })
  // more words than are read at once stay in the box, whole, and nothing is made of them until they fit
  const long = tooLongLine(text), go = ready && !long
  // a file that did not go up belongs to what they ask for: nothing is made without it
  const failed = notUp(files?.items), [stuck, setStuck] = useState(false)
  useEffect(() => { if (!failed) setStuck(false) }, [failed])
  const said = stuck && failed ? PANE_WORDS.fileFirst(failed) : files?.error, under = said || long
  const make = () => { if (failed) setStuck(true); else if (go) onSubmit() }
  const taken = (event, got) => { if (got.length && files) { event.preventDefault(); files.add(got) } }
  return <ReadableRed><Box component="form" aria-label={DOOR.question} onPaste={(event) => taken(event, pastedFiles(event))} onDrop={(event) => taken(event, [...event.dataTransfer?.files ?? []])} onDragOver={(event) => { if (files && event.dataTransfer?.types?.includes('Files')) event.preventDefault() }}
    onSubmit={(event) => { event.preventDefault(); make() }}
    sx={{ display: 'flex', gap: 1, alignItems: 'flex-end', flexWrap: under ? 'wrap' : { xs: big ? 'wrap' : 'nowrap', sm: 'nowrap' } }}>
    <Box sx={{ position: 'relative', flex: under ? '1 1 0' : '1 1 100%', minWidth: 0, minHeight: big ? 56 : 48, boxSizing: 'border-box', display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1, pl: files ? .75 : row ? 1.25 : 2.25, pr: 1.25, py: .75,
      border: 1, borderColor: 'text.secondary', borderRadius: big ? '28px' : '24px', bgcolor: 'background.paper', cursor: 'text',
      '&:focus-within': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: '-2px' } }}
      onClick={(event) => { if (event.target === event.currentTarget) inputRef.current?.focus() }}>
      {files?.items.length > 0 && <Box role="list" aria-label="Goes with your message" sx={{ flex: '1 1 100%', display: 'flex', flexWrap: 'wrap', gap: .75, pt: .5, px: .5 }}><MessageFiles files={files} inputRef={inputRef} onWords={(words) => onText([text.trim(), words].filter(Boolean).join('\n\n'))} /></Box>}
      {files && <Paperclip files={files} sx={{ width: 44, height: 44, flex: 'none', color: 'text.secondary', mr: -.5 }} />}
      {row && <MakeTag art={pictures[row.id]} onClear={onClear}>{row.label}</MakeTag>}
      <InputBase inputRef={inputRef} value={text} autoFocus={focus} multiline maxRows={4} onChange={(event) => onText(event.target.value)}
        placeholder={row ? row.ask : big && phone ? DOOR.hintShort : DOOR.hint} onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); make() }
          if (event.key === 'Backspace' && row && !event.target.selectionStart && !event.target.selectionEnd) { event.preventDefault(); onClear() }
        }}
        inputProps={{ 'aria-invalid': long ? true : undefined, 'aria-describedby': long ? longId : undefined, enterKeyHint: 'go', 'aria-label': row ? `${row.label}. ${row.ask}` : DOOR.question, ...input }}
        sx={{ flex: { xs: row ? '1 1 100%' : '1 1 160px', sm: '1 1 160px' }, minWidth: 0, fontSize: big ? 17 : 16, lineHeight: 1.4, py: .5, ...(row && { px: { xs: .75, sm: 0 } }), '& textarea::placeholder': { color: 'text.secondary', opacity: 1 } }} />
      {over && <DropHere sx={{ inset: 4, borderRadius: big ? '24px' : '20px' }} />}
    </Box>
    {button && <Button type="submit" variant="contained" disableElevation disabled={!go} sx={{ minHeight: big ? 56 : 48, px: 3, borderRadius: 7, fontWeight: 700, fontSize: 16, flex: 'none', whiteSpace: 'nowrap', width: { xs: big ? '100%' : 'auto', sm: 'auto' } }}>{DOOR.make}</Button>}
    {said && <Typography role="alert" color="error" variant="body2" sx={{ flex: '1 1 100%' }}>{said}</Typography>}
    <Box sx={{ flex: '1 1 100%', display: long ? 'block' : 'none' }}><TooLong id={longId} line={long} /></Box>
  </Box></ReadableRed>
}

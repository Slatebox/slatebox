import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import InputBase from '@mui/material/InputBase'
import MakeTag from './MakeTag'
import { useArt } from './MakeTile'
import { DOOR } from '../../../api/common/make/list.mjs'

/**
 * The box under "What should we make?", with what was picked as a tag in it: on the page (big) and on the card. The words and the
 * tag are the caller's. Backspace at the start of the words takes the tag off. Enter makes it; Shift+Enter starts a line.
 */
export default function MakeBox({ text, onText, row = null, onClear, onSubmit, ready, inputRef, big = false, focus = false, button = true, input = {} }) {
  const pictures = useArt()
  return <Box component="form" aria-label={DOOR.question} onSubmit={(event) => { event.preventDefault(); if (ready) onSubmit() }}
    sx={{ display: 'flex', gap: 1, alignItems: 'flex-end', flexWrap: { xs: big ? 'wrap' : 'nowrap', sm: 'nowrap' } }}>
    <Box sx={{ flex: '1 1 100%', minWidth: 0, minHeight: big ? 56 : 48, boxSizing: 'border-box', display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1, px: row ? 1.25 : 2.25, py: .75,
      border: 1, borderColor: 'text.secondary', borderRadius: big ? '28px' : '24px', bgcolor: 'background.paper', cursor: 'text',
      '&:focus-within': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: '-2px' } }}
      onClick={(event) => { if (event.target === event.currentTarget) inputRef.current?.focus() }}>
      {row && <MakeTag art={pictures[row.id]} onClear={onClear}>{row.label}</MakeTag>}
      <InputBase inputRef={inputRef} value={text} autoFocus={focus} multiline maxRows={4} onChange={(event) => onText(event.target.value)}
        placeholder={row ? row.ask : DOOR.hint} onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (ready) onSubmit() }
          if (event.key === 'Backspace' && row && !event.target.selectionStart && !event.target.selectionEnd) { event.preventDefault(); onClear() }
        }}
        inputProps={{ maxLength: 1200, enterKeyHint: 'go', 'aria-label': row ? `${row.label}. ${row.ask}` : DOOR.question, ...input }}
        sx={{ flex: { xs: row ? '1 1 100%' : '1 1 160px', sm: '1 1 160px' }, minWidth: 0, fontSize: big ? 17 : 16, lineHeight: 1.4, py: .5, ...(row && { px: { xs: .75, sm: 0 } }), '& textarea::placeholder': { color: 'text.secondary', opacity: 1 } }} />
    </Box>
    {button && <Button type="submit" variant="contained" disableElevation disabled={!ready} sx={{ minHeight: big ? 56 : 48, px: 3, borderRadius: 7, fontWeight: 700, fontSize: 16, flex: 'none', whiteSpace: 'nowrap', width: { xs: big ? '100%' : 'auto', sm: 'auto' } }}>{DOOR.make}</Button>}
  </Box>
}

// The one search field of a list of slates (My slates, Team slates, a project), at every size: it searches as the person
// types. From three letters the server is asked (what the search index holds of a word, server/slate-search-fields.mjs);
// one or two, or no more than "the", filter the slates already on the page (`onHere`, common/slatesHere.mjs). Enter asks at once, whatever
// is typed. Escape and the X clear it. No Meteor (scripts/search-slates.test.mjs).
import React, { useEffect, useRef, useState } from 'react'
import TextField from '@mui/material/TextField'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import SearchIcon from '@mui/icons-material/Search'
import ClearIcon from '@mui/icons-material/Clear'

export const SEARCH_AFTER_MS = 250
export const LIVE_FROM = 3
// The words of a name's start that the index does not hold: "The" on the way to "The budget" finds nothing there.
const LITTLE = /^(?:(?:a|an|and|are|for|from|how|in|my|of|on|or|our|that|the|this|to|what|with|your?)\s+)*(?:and|are|for|from|how|our|that|the|this|what|with|your?)$/i
const tooLittle = (words) => words.length < LIVE_FROM || LITTLE.test(words)

/** `words`: what the list was asked for (the page's address). It starts with them, and follows them when they change by
 *  something else than this field: Back, a tag, Clear filters. */
export default function SearchSlates({ words: listed = '', onSearch, onHere, sx, after = SEARCH_AFTER_MS }) {
  const [words, setWords] = useState(listed)
  const asked = useRef(listed)
  const timer = useRef(null)
  const latest = useRef(onSearch)
  latest.current = onSearch
  const here = useRef(onHere)
  here.current = onHere
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (listed === asked.current) return
    clearTimeout(timer.current)
    asked.current = listed
    setWords(listed)
    here.current?.('')
  }, [listed])
  const ask = (next) => {
    clearTimeout(timer.current)
    if (next === asked.current) return
    asked.current = next
    latest.current?.(next)
  }
  const type = (value) => {
    setWords(value)
    clearTimeout(timer.current)
    const next = value.trim()
    // (from three letters on, what one or two found stays until the server's answer)
    if (tooLittle(next)) here.current?.(next)
    if (!next) ask('')
    else if (!tooLittle(next)) timer.current = setTimeout(() => ask(next), after)
    // back to a letter or two: every slate again, never the answer to words no longer there
    else timer.current = setTimeout(() => ask(''), after)
  }
  return (
    <TextField size="small" fullWidth id="search-text" placeholder="Search slates" value={words} sx={sx}
      slotProps={{
        htmlInput: { 'aria-label': 'Search slates', enterKeyHint: 'search', autoComplete: 'off', maxLength: 100 },
        input: {
          startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
          endAdornment: words ? (
            <InputAdornment position="end" sx={{ mr: -1 }}>
              <IconButton size="small" aria-label="Clear the search" onClick={() => type('')}><ClearIcon fontSize="small" /></IconButton>
            </InputAdornment>
          ) : null,
        },
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent?.isComposing) return
        if (event.key === 'Enter') { event.preventDefault(); ask(words.trim()) }
        if (event.key === 'Escape' && words) { event.stopPropagation(); type('') }
      }}
      onChange={(event) => type(event.target.value)} />
  )
}

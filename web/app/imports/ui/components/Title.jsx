import React from 'react'
import Grid from '@mui/material/Grid2'
import Typography from '@mui/material/Typography'
import TextField from '@mui/material/TextField'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import AddIcon from '@mui/icons-material/Add'
import SearchIcon from '@mui/icons-material/Search'
import ClearIcon from '@mui/icons-material/Clear'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import PerPage from './slates/PerPage'

// The words a list is filtered by, sent with Enter or the magnifier. What it holds follows the list (Back, Clear filters).
function FilterBox({ words, onWords, sx }) {
  const [inputValue, setInputValue] = React.useState(words)
  React.useEffect(() => { setInputValue(words) }, [words])
  return (
    <TextField size="small" id="search-text" placeholder="Filter by name or words" value={inputValue} sx={sx}
      slotProps={{
        htmlInput: { 'aria-label': 'Filter slates', enterKeyHint: 'search', maxLength: 200 },
        input: {
          endAdornment: (
            <InputAdornment position="end" sx={{ mr: -1 }}>
              {inputValue && (
                <IconButton size="small" aria-label="Clear the filter" onClick={() => { setInputValue(''); onWords('') }}><ClearIcon fontSize="small" /></IconButton>
              )}
              <IconButton size="small" aria-label="Search" onClick={() => onWords(inputValue)}><SearchIcon fontSize="small" /></IconButton>
            </InputAdornment>
          ),
        },
      }}
      onKeyDown={(ev) => { if (ev.key === 'Enter') { onWords(inputValue); ev.preventDefault() } }}
      onChange={(e) => setInputValue(e.target.value)} />
  )
}

/**
 * The first row of a list of slates: its name, the filter and New. compact (a project page, which draws its own title):
 * how many a page shows and the filter, small, in the page's toolbar; the page numbers go under its slates.
 * count: how many slates there are, beside the name (a phone, which has no line of its own for it).
 */
export default function Title({ showAdd, headerMessage, subHeaderMessage, onAdd, words = '', onWords, showFilter = true, count = null, showPaging, perPage, least, onPerPage, compact = false }) {
  if (compact) {
    return (
      <Box data-title-compact="" sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'nowrap', ml: { xs: 0, md: 'auto' }, flex: { xs: '1 1 140px', md: '0 1 auto' } }}>
        {showPaging && <PerPage value={perPage} least={least} onChange={onPerPage} />}
        <FilterBox words={words} onWords={onWords} sx={{ width: { xs: 'auto', md: 220 }, flex: { xs: '1 1 120px', md: '0 1 auto' }, minWidth: { xs: 120, md: 0 } }} />
      </Box>
    )
  }
  return (
    <Grid container columnSpacing={2} rowSpacing={1} alignItems="center">
      {/* Below md the title and New share the first row (the title ellipsizes, New keeps its width), the filter takes the second. */}
      <Grid size={{ xs: 'grow', md: 'grow' }} sx={{ minWidth: 0 }}>
        {/* A page that draws its own title (a project) passes none: no empty heading. */}
        <Box sx={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 1.25 }}>
          {headerMessage && <Typography variant="h5" component="h1" noWrap sx={{ fontWeight: 700, letterSpacing: '-.01em' }}>{headerMessage}</Typography>}
          {count}
        </Box>
        {subHeaderMessage?.trim() && <Typography variant="body2" color="textSecondary">{subHeaderMessage}</Typography>}
      </Grid>
      {showFilter && (
        <Grid size={{ xs: 12, md: 'auto' }} order={{ xs: 3, md: 2 }}>
          <FilterBox words={words} onWords={onWords} sx={{ width: { xs: '100%', md: 320 } }} />
        </Grid>
      )}
      {showAdd && (
        <Grid size={{ xs: 'auto', md: 'auto' }} order={{ xs: 2, md: 3 }}>
          <Button variant="contained" onClick={onAdd} startIcon={<AddIcon />} sx={{ height: 40 }}>New</Button>
        </Grid>
      )}
    </Grid>
  )
}

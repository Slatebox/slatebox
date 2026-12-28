import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Pagination from '@mui/material/Pagination'
import Typography from '@mui/material/Typography'
import { choiceWords, hasChoice, tagLabel } from '../../../api/common/slate-kinds.mjs'
import PerPage from './PerPage'

const count = (n) => n.toLocaleString('en-US')
const slates = (n) => `${count(n)} ${n === 1 ? 'slate' : 'slates'}`

/** How many slates the list has, and what is chosen, in words, with the one press that clears it. */
export function ListWords({ total, tags, address, onClear }) {
  const chosen = hasChoice(address)
  const filtered = chosen || Boolean(address.words)
  const labels = new Map((tags?.tags ?? []).map((tag) => [tag.id, tag.label]))
  const apart = (tags?.tags ?? []).some((tag) => tag.apart && address.only.includes(tag.id))
  const all = tags?.total ?? 0
  const parts = [
    ...(total === null ? [] : [filtered && !apart && all > total ? `${count(total)} of ${slates(all)}` : slates(total)]),
    ...(chosen ? [choiceWords(address, (id) => labels.get(id) ?? tagLabel(id))] : []),
    ...(address.words ? [`matching “${address.words}”`] : []),
    ...(tags?.left ? ['older slates are still being sorted'] : []),
  ]
  return (
    <Box data-list-words="" sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1, minWidth: 0 }}>
      <Typography role="status" variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{parts.join(' · ')}</Typography>
      {filtered && <Button size="small" onClick={onClear} data-clear-filters="" sx={{ px: 0.75, ml: { xs: -0.75, md: 0 } }}>Clear filters</Button>}
    </Box>
  )
}

/**
 * The line over the cards of My slates and Team slates: what the list holds on the left, its pages on the right. With
 * slates selected the left says how many, and what can be done with them. select: null where nothing is selected here
 * (a phone, a team's list), else { onPage, picked, selected, onAll, onNone, onDelete }. paging: false on a phone, which
 * pages under its slates.
 */
export default function SlateListBar({ total, tags, address, onClear, select, perPage, least, onPerPage, onPage, paging = true }) {
  const pages = Math.ceil((total ?? 0) / perPage)
  const selected = select?.selected ?? 0
  return (
    <Box data-slates-bar="" sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 2, rowGap: 0.5, minHeight: { md: 40 } }}>
      {select && select.onPage > 0 && (
        <FormControlLabel sx={{ m: 0, ml: '-9px', '& .MuiFormControlLabel-label': { fontSize: 14, fontWeight: 600 } }}
          control={(
            <Checkbox size="small" checked={select.picked === select.onPage} indeterminate={select.picked > 0 && select.picked < select.onPage}
              inputProps={{ 'aria-label': select.picked === select.onPage ? 'Select none' : `Select the ${slates(select.onPage)} on this page` }} data-select-all=""
              onChange={() => (select.picked === select.onPage ? select.onNone() : select.onAll())} />
          )}
          label={selected ? `${count(selected)} selected` : 'Select all'} />
      )}
      {selected > 0 ? (
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button size="small" variant="outlined" color="error" onClick={select.onDelete}>Delete</Button>
          <Button size="small" color="inherit" onClick={select.onNone}>Cancel</Button>
        </Box>
      ) : <ListWords total={total} tags={tags} address={address} onClear={onClear} />}
      {paging && total > least && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, ml: 'auto' }}>
          <PerPage value={perPage} least={least} onChange={onPerPage} />
          {pages > 1 && <Pagination aria-label="Pages of slates" size="small" color="secondary" count={pages} page={address.page} onChange={onPage} />}
        </Box>
      )}
    </Box>
  )
}

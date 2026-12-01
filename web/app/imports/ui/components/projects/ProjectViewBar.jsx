// The project page's view row: list the slates in subfolders too, the sort (Updated, Name, Created,
// Owner) and its direction, the view (Grid, List, Large), the folder tree when hidden, Auto-organize
// with the agent (editors, not on a phone), and, while slates are selected, how many and Move to…
// (the keyboard's way to do what dragging does; M opens it too). inline: its controls sit in the page's
// one toolbar row (DisplaySlates' data-project-toolbar) beside the filter and paging.
import React from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import GridViewIcon from '@mui/icons-material/GridView'
import ViewListIcon from '@mui/icons-material/ViewList'
import ViewAgendaOutlinedIcon from '@mui/icons-material/ViewAgendaOutlined'
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined'
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined'
import DriveFileMoveOutlinedIcon from '@mui/icons-material/DriveFileMoveOutlined'
import ClearIcon from '@mui/icons-material/Clear'
import { PROJECT_SORTS, PROJECT_VIEWS, nextSort } from './projectsModel.mjs'

const VIEW_ICONS = { grid: <GridViewIcon fontSize="small" />, list: <ViewListIcon fontSize="small" />, large: <ViewAgendaOutlinedIcon fontSize="small" /> }

export default function ProjectViewBar({ view, onView, phone, showTreeToggle, onShowTree, canOrganize, onOrganize, selected, onMoveSelected, onClearSelection, inline = false }) {
  const sortLabel = PROJECT_SORTS.find((s) => s.id === view.sort)?.label || 'Updated'
  // the toolbar stays one row beside the tree on a laptop: below xl, Auto-organize is its icon
  const wide = useMediaQuery(useTheme().breakpoints.up('xl'))
  return (
    <Box data-project-view-bar="" sx={inline ? { display: 'contents' } : { display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1 }}>
      {showTreeToggle && !phone && (
        <Tooltip title="Show folders">
          <IconButton size="small" aria-label="Show the folder tree" onClick={onShowTree}><AccountTreeOutlinedIcon fontSize="small" /></IconButton>
        </Tooltip>
      )}
      <Tooltip title="Include the slates in subfolders">
        <FormControlLabel sx={{ mr: 0.5 }} control={<Checkbox size="small" checked={view.nested} onChange={(e) => onView({ ...view, nested: e.target.checked })} inputProps={{ 'aria-label': 'Include subfolders' }} />} label="Subfolders" />
      </Tooltip>
      <Select size="small" value={view.sort} inputProps={{ id: 'project-sort', 'aria-label': 'Sort slates by' }}
        renderValue={(v) => `Sort: ${PROJECT_SORTS.find((s) => s.id === v)?.label || 'Updated'}`}
        onChange={(e) => onView({ ...view, ...nextSort(view, e.target.value) })} sx={{ minWidth: 132, fontSize: 14 }}>
        {PROJECT_SORTS.map((s) => <MenuItem key={s.id} value={s.id}>{s.label}</MenuItem>)}
      </Select>
      <Tooltip title={view.dir === 'asc' ? 'Ascending' : 'Descending'}>
        <IconButton size="small" aria-label={`${sortLabel}, ${view.dir === 'asc' ? 'ascending' : 'descending'}: change the order`} onClick={() => onView({ ...view, dir: view.dir === 'asc' ? 'desc' : 'asc' })}>
          {view.dir === 'asc' ? <ArrowUpwardIcon fontSize="small" /> : <ArrowDownwardIcon fontSize="small" />}
        </IconButton>
      </Tooltip>
      <ToggleButtonGroup size="small" exclusive value={view.view} onChange={(e, next) => next && onView({ ...view, view: next })} aria-label="View">
        {PROJECT_VIEWS.map((v) => (
          <ToggleButton key={v.id} value={v.id} aria-label={`${v.label} view`} data-project-view={v.id}>
            <Tooltip title={v.label}><Box component="span" sx={{ display: 'flex' }}>{VIEW_ICONS[v.id]}</Box></Tooltip>
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {canOrganize && !phone && (
        <Tooltip title="Auto-organize with the agent">
          {wide
            ? <Button size="small" variant="outlined" startIcon={<AutoAwesomeOutlinedIcon />} onClick={onOrganize} data-auto-organize="" aria-label="Auto-organize with the agent">Auto-organize</Button>
            : <IconButton size="small" onClick={onOrganize} data-auto-organize="" aria-label="Auto-organize with the agent" sx={{ border: 1, borderColor: 'divider' }}><AutoAwesomeOutlinedIcon fontSize="small" /></IconButton>}
        </Tooltip>
      )}
      {selected > 0 && (
        <Box role="region" aria-label="Selected slates" sx={{ display: 'flex', alignItems: 'center', gap: 1, ml: 'auto', px: 1, py: 0.25, borderRadius: 2, bgcolor: 'action.selected' }}>
          <Typography variant="body2" aria-live="polite">{selected} selected</Typography>
          <Button size="small" startIcon={<DriveFileMoveOutlinedIcon />} onClick={onMoveSelected} data-move-selected="">Move to…</Button>
          <IconButton size="small" aria-label="Clear the selection" onClick={onClearSelection}><ClearIcon fontSize="small" /></IconButton>
        </Box>
      )}
    </Box>
  )
}

ProjectViewBar.propTypes = {
  view: PropTypes.shape({ view: PropTypes.string, sort: PropTypes.string, dir: PropTypes.string, nested: PropTypes.bool }).isRequired,
  onView: PropTypes.func.isRequired,
  phone: PropTypes.bool,
  showTreeToggle: PropTypes.bool,
  onShowTree: PropTypes.func,
  canOrganize: PropTypes.bool,
  onOrganize: PropTypes.func,
  selected: PropTypes.number,
  onMoveSelected: PropTypes.func,
  onClearSelection: PropTypes.func,
  inline: PropTypes.bool,
}

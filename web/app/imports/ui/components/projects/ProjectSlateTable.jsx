// The project page's List view: one row per slate, with its kind (a slate, infographic, smart component or deck), its name, its folder (when subfolders are
// listed too), when it changed, its owner and who can open it, a box to select it and its menu. Rows
// are dragged like cards (the selection when the row is selected). narrow: one column, the rest a line under the name,
// so a phone never scrolls sideways (&&: the library's own rule for a small table's checkbox cells would win over one &).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Checkbox from '@mui/material/Checkbox'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import getUserName from '../../../api/common/getUserName'
import { slateAuthorLabel } from '../slateAuthorLabel.mjs'
import SlateMenu from '../SlateMenu'
import { sharedLabel, shortDate } from './projectsModel.mjs'
import { endDrag } from './projectDrag'
import ProjectItemIcon from './ProjectItemIcon'
import { projectItemKind } from '../../../api/common/project-items.mjs'

const visuallyHidden = { position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }

export default function ProjectSlateTable({ slates, projectRole, linkOnly = false, linkRole = null, projectSharedByLink, selectedIds, onSelect, canSelect, onDragSlates, onMoveToFolder, folderLabel, onOpen, narrow = false }) {
  const me = Meteor.userId()
  return (
    <Table size="small" aria-label="Slates" data-slates-view="list" sx={narrow ? { tableLayout: 'fixed', '&& .MuiTableCell-root': { px: 0.5 }, '&& .MuiTableCell-paddingCheckbox': { width: 44 } } : undefined}>
      <TableHead>
        <TableRow>
          {canSelect && <TableCell padding="checkbox"><Box component="span" sx={visuallyHidden}>Select</Box></TableCell>}
          <TableCell>Name</TableCell>
          {!narrow && folderLabel && <TableCell>Folder</TableCell>}
          {!narrow && <TableCell>Updated</TableCell>}
          {!narrow && <TableCell>Owner</TableCell>}
          {!narrow && <TableCell>Shared</TableCell>}
          <TableCell padding="checkbox"><Box component="span" sx={visuallyHidden}>Options</Box></TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {slates.map((slate) => {
          const name = slate.options?.name || 'Untitled slate'
          const picked = selectedIds.includes(slate.shareId)
          const owner = slate.options?.userNameOverride || slateAuthorLabel(slate, me, getUserName)
          return (
            <TableRow key={slate.shareId} hover selected={picked} data-slate-row={slate.shareId}
              draggable={canSelect && Boolean(onDragSlates)}
              onDragStart={canSelect && onDragSlates ? (event) => onDragSlates(event, slate) : undefined}
              onDragEnd={canSelect ? endDrag : undefined}
              // a row that drags says so: a grab cursor and, on hover or focus, a handle before its name
              sx={canSelect && onDragSlates ? { cursor: 'grab', '&:active': { cursor: 'grabbing' }, '&:hover [data-drag-handle], &:focus-within [data-drag-handle]': { opacity: 1 } } : undefined}>
              {canSelect && (
                <TableCell padding="checkbox">
                  <Checkbox size="small" checked={picked} inputProps={{ 'aria-label': `Select ${name}` }}
                    onClick={(e) => onSelect(slate.shareId, { shift: e.shiftKey })} />
                </TableCell>
              )}
              <TableCell sx={{ maxWidth: 360 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
                {canSelect && onDragSlates && !narrow && (
                  <Box data-drag-handle="" aria-hidden="true" title="Drag onto a folder to move it" sx={{ display: 'flex', color: 'text.secondary', opacity: 0, transition: 'opacity .15s', ml: -0.5 }}>
                    <DragIndicatorIcon fontSize="small" />
                  </Box>
                )}
                <Box component="span" sx={{ display: 'flex', color: 'text.secondary', flex: 'none' }}><ProjectItemIcon kind={projectItemKind(slate)} /></Box>
                <Link component="button" type="button" underline="hover" onClick={() => onOpen(slate)} sx={{ fontWeight: 600, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%', display: 'block' }}>{name}</Link>
                </Box>
                {narrow && (
                  <Typography variant="caption" color="text.secondary" component="div" data-slate-row-facts="" sx={{ overflowWrap: 'anywhere' }}>
                    {[folderLabel?.(slate.projectId), shortDate(slate.lastSaved), owner, sharedLabel(slate.options, { projectSharedByLink })].filter(Boolean).join(' · ')}
                  </Typography>
                )}
              </TableCell>
              {!narrow && folderLabel && <TableCell sx={{ color: 'text.secondary' }}>{folderLabel(slate.projectId)}</TableCell>}
              {!narrow && <TableCell sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>{shortDate(slate.lastSaved)}</TableCell>}
              {!narrow && <TableCell sx={{ color: 'text.secondary' }}>{owner}</TableCell>}
              {!narrow && <TableCell sx={{ color: 'text.secondary' }}>{sharedLabel(slate.options, { projectSharedByLink })}</TableCell>}
              <TableCell padding="checkbox"><SlateMenu slate={slate} projectRole={projectRole} linkOnly={linkOnly} linkRole={linkRole} dragNote={!narrow} onMoveToFolder={canSelect && onMoveToFolder ? () => onMoveToFolder(slate) : null} /></TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

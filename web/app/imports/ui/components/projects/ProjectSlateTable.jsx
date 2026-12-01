// The project page's List view: one row per slate, with its name, its folder (when subfolders are
// listed too), when it changed, its owner and who can open it, a box to select it and its menu. Rows
// are dragged like cards (the selection when the row is selected).
import React from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Checkbox from '@mui/material/Checkbox'
import Link from '@mui/material/Link'
import Box from '@mui/material/Box'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import getUserName from '../../../api/common/getUserName'
import { slateAuthorLabel } from '../slateAuthorLabel.mjs'
import SlateMenu from '../SlateMenu'
import { sharedLabel, shortDate } from './projectsModel.mjs'
import { endDrag } from './projectDrag'

const visuallyHidden = { position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }

export default function ProjectSlateTable({ slates, projectRole, projectSharedByLink, selectedIds, onSelect, canSelect, onDragSlates, onMoveToFolder, folderLabel, onOpen }) {
  const me = Meteor.userId()
  return (
    <Table size="small" aria-label="Slates" data-slates-view="list">
      <TableHead>
        <TableRow>
          {canSelect && <TableCell padding="checkbox"><Box component="span" sx={visuallyHidden}>Select</Box></TableCell>}
          <TableCell>Name</TableCell>
          {folderLabel && <TableCell>Folder</TableCell>}
          <TableCell>Updated</TableCell>
          <TableCell>Owner</TableCell>
          <TableCell>Shared</TableCell>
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
                {canSelect && onDragSlates && (
                  <Box data-drag-handle="" aria-hidden="true" title="Drag onto a folder to move it" sx={{ display: 'flex', color: 'text.secondary', opacity: 0, transition: 'opacity .15s', ml: -0.5 }}>
                    <DragIndicatorIcon fontSize="small" />
                  </Box>
                )}
                <Link component="button" type="button" underline="hover" onClick={() => onOpen(slate)} sx={{ fontWeight: 600, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%', display: 'block' }}>{name}</Link>
                </Box>
              </TableCell>
              {folderLabel && <TableCell sx={{ color: 'text.secondary' }}>{folderLabel(slate.projectId)}</TableCell>}
              <TableCell sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>{shortDate(slate.lastSaved)}</TableCell>
              <TableCell sx={{ color: 'text.secondary' }}>{owner}</TableCell>
              <TableCell sx={{ color: 'text.secondary' }}>{sharedLabel(slate.options, { projectSharedByLink })}</TableCell>
              <TableCell padding="checkbox"><SlateMenu slate={slate} projectRole={projectRole} onMoveToFolder={canSelect && onMoveToFolder ? () => onMoveToFolder(slate) : null} /></TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

ProjectSlateTable.propTypes = {
  slates: PropTypes.arrayOf(PropTypes.object).isRequired,
  projectRole: PropTypes.string,
  projectSharedByLink: PropTypes.bool,
  selectedIds: PropTypes.arrayOf(PropTypes.string).isRequired,
  onSelect: PropTypes.func,
  canSelect: PropTypes.bool,
  onDragSlates: PropTypes.func,
  onMoveToFolder: PropTypes.func,
  folderLabel: PropTypes.func,
  onOpen: PropTypes.func.isRequired,
}

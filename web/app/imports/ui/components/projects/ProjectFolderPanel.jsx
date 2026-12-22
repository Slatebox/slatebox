// A project's folders on a narrow screen (a phone, or a window under 900px, where the tree beside the slates left no room
// for them): one button that names the folder you are in, and the same tree in a panel over the page, closed until the
// button is pressed and closed again once a folder is chosen. Nothing here is kept: whether the tree shows on a wide
// screen stays the person's own choice (ProjectViewBar, projects.view.set).
import React, { useEffect } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Drawer from '@mui/material/Drawer'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined'
import ProjectTree from './ProjectTree'

// A folder was chosen in the panel. The page is drawn anew for it (SBRoutes, ProjectFor), so the new page's button takes
// the focus the panel had.
let chosen = false

export function ProjectFolderButton({ name, path, open, onOpen, buttonRef }) {
  useEffect(() => {
    if (chosen) buttonRef.current?.focus()
    chosen = false
  }, [])
  return (
    <Button ref={buttonRef} variant="outlined" color="inherit" data-project-folder-button="" onClick={onOpen} title={path}
      aria-haspopup="dialog" aria-expanded={open} startIcon={<FolderOutlinedIcon />} endIcon={<ExpandMoreIcon />}
      sx={{ flex: '1 1 0', minWidth: 0, maxWidth: { sm: 420 }, minHeight: 44, justifyContent: 'flex-start', textAlign: 'left', borderColor: 'divider', bgcolor: 'background.paper', '& .MuiButton-endIcon': { ml: 'auto', pl: 1 } }}>
      <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Folders: {name}</Box>
    </Button>
  )
}

/** The tree, over the page. `buttonRef`: focus goes back there when it closes. The folder you are in only closes it. */
export default function ProjectFolderPanel({ open, onClose, onOpen, buttonRef, ...tree }) {
  return (
    <Drawer anchor="left" open={open} onClose={onClose} disableRestoreFocus
      SlideProps={{ onExited: () => buttonRef.current?.focus() }}
      slotProps={{
        paper: { role: 'dialog', 'aria-modal': true, 'aria-label': 'Choose a folder', 'data-project-folder-panel': '', sx: { width: 'min(320px, calc(100vw - 48px))' } },
      }}>
      {/* eslint-disable-next-line react/jsx-props-no-spreading */}
      <ProjectTree {...tree} panel onHide={onClose} onOpen={(id) => {
        if ((id || tree.drive._id) === (tree.folderId || tree.drive._id)) { onClose(); return }
        chosen = true
        onOpen(id)
      }} />
    </Drawer>
  )
}

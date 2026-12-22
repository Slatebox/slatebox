// The project page's folder tree, on the left of the Slates tab: the project, then its folders the way
// a code host shows a repository (folders by name, a chain of only folders in one row: "web/app"), each
// with how many slates it holds. A tree for screen readers and the keyboard (role tree; Up and Down move,
// Right opens or goes in, Left closes or goes up, Home and End, Enter opens the folder). Every row takes
// dropped slates and folders where the person may put them; resting on a closed folder for 600 ms while
// dragging opens it. The tree stays put while the slates scroll (it is pinned beside them, the whole
// height of the page) and scrolls itself when a drag nears its top or bottom edge, so every folder is
// reachable from any slate. While a drag is on, every row that takes it shows a dashed outline and the
// rest dim (dropSx). New folder is in its header: the tree is the one way to see and open folders
// (no second row of folder tiles beside it). Which folders are open is kept per project in this browser.
// panel: the same tree over a narrow page (ProjectFolderPanel.jsx): as wide as the panel, rows a finger's height, long
// names on as many lines as they need, and a cross that closes it.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined'
import FolderSpecialOutlinedIcon from '@mui/icons-material/FolderSpecialOutlined'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined'
import CloseIcon from '@mui/icons-material/Close'
import KeyboardDoubleArrowLeftIcon from '@mui/icons-material/KeyboardDoubleArrowLeft'
import CreateNewFolderOutlinedIcon from '@mui/icons-material/CreateNewFolderOutlined'
import { ancestorsOf, folderTreeRows, treeRowFolder } from './projectsModel.mjs'
import { startDrag, endDrag, useDropTarget, dropSx, useEdgeAutoScroll } from './projectDrag'
import DropHere from './DropHere'
import { NameField } from './ProjectFolders'

export const TREE_HOLD_MS = 600

const STORE = (driveId) => `sb-project-tree:${driveId}`
function loadOpen(driveId) {
  try { return new Set(JSON.parse(window.localStorage.getItem(STORE(driveId)) || '[]')) } catch { return new Set() }
}
function saveOpen(driveId, open) {
  try { window.localStorage.setItem(STORE(driveId), JSON.stringify([...open].slice(0, 500))) } catch { /* private mode */ }
}

function TreeRow({ row, selected, focused, onOpen, onToggle, onFocusRow, judge, onDropItem, draggableFolder, onDragFolder, rowRef, panel }) {
  const [dropProps, drop] = useDropTarget({ judge: (what) => judge(row.id, what), onDrop: (what) => onDropItem(row.id, what), onHold: row.hasChildren && !row.expanded ? () => onToggle(row, true) : null, holdMs: TREE_HOLD_MS })
  return (
    <Box
      ref={rowRef}
      role="treeitem"
      aria-level={row.level + 1}
      aria-selected={selected}
      aria-expanded={row.hasChildren ? row.expanded : undefined}
      aria-label={`${row.name}, ${row.total} ${row.total === 1 ? 'slate' : 'slates'}`}
      aria-disabled={drop.over && !drop.ok ? true : undefined}
      tabIndex={focused ? 0 : -1}
      data-tree-folder={row.id}
      data-drop-ok={drop.over ? String(drop.ok) : undefined}
      data-drop-armed={drop.armed || undefined}
      draggable={draggableFolder}
      onDragStart={draggableFolder ? (event) => onDragFolder(event, row) : undefined}
      onDragEnd={endDrag}
      onFocus={() => onFocusRow(row.id)}
      onClick={() => onOpen(row.id)}
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...dropProps}
      sx={dropSx(drop, {
        display: 'flex', alignItems: 'center', gap: 0.5, pl: row.level * (panel ? 1 : 1.5), pr: 1, py: 0.25, borderRadius: 1, ...(panel && { minHeight: 44 }),
        bgcolor: selected && !drop.over ? 'action.selected' : 'transparent',
        cursor: 'pointer',
        '&:hover': { bgcolor: drop.over ? undefined : 'action.hover' },
        '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
      })}
    >
      {row.hasChildren ? (
        <IconButton size="small" tabIndex={-1} aria-hidden="true" onClick={(e) => { e.stopPropagation(); onToggle(row, !row.expanded) }} sx={{ p: panel ? 1 : 0.25 }}>
          {row.expanded ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
        </IconButton>
      ) : <Box sx={{ width: panel ? 36 : 24, flex: 'none' }} />}
      {row.managed ? <FolderSpecialOutlinedIcon fontSize="small" color="action" /> : <FolderOutlinedIcon fontSize="small" color="action" />}
      <Typography variant="body2" noWrap={!panel} sx={{ flex: 1, minWidth: 0, fontWeight: selected ? 650 : 400, ...(panel && { overflowWrap: 'anywhere' }) }} title={row.name}>{row.name}</Typography>
      {drop.over && drop.ok ? <DropHere drop={drop} /> : <Typography variant="caption" color="text.secondary" aria-hidden="true">{row.total}</Typography>}
    </Box>
  )
}

export default function ProjectTree({ drive, folders, folderId, onOpen, judge, onDropItem, canMoveFolders, onHide, onNewFolder = null, panel = false }) {
  const [adding, setAdding] = useState(false)
  const newFolder = useRef(null)
  const [open, setOpen] = useState(() => loadOpen(drive._id))
  const [focus, setFocus] = useState(folderId || drive._id)
  const refs = useRef(new Map())
  // the way to the open folder is always open
  useEffect(() => {
    if (!folderId) return
    const above = ancestorsOf(folders, folderId).slice(1)
    if (above.some((id) => !open.has(id))) setOpen((had) => { const next = new Set([...had, ...above]); saveOpen(drive._id, next); return next })
  }, [folderId, folders])
  const rows = useMemo(() => {
    const byId = new Map(folders.map((f) => [f._id, f]))
    return folderTreeRows(drive, folders, open).map((row) => ({ ...row, managed: Boolean(byId.get(row.id)?.managed) }))
  }, [drive, folders, open])
  const all = [{ id: drive._id, name: drive.name, level: 1, hasChildren: false, total: drive.totalCount ?? drive.slateCount ?? 0, root: true }, ...rows.map((r) => ({ ...r, level: r.level + 1 }))]
  const here = folderId || drive._id
  const current = rows.find((r) => r.ids.includes(here))?.id || here
  // the row that takes Tab: the focused one while it shows, else the open folder's row
  const tabStop = all.some((r) => r.id === focus) ? focus : current
  const toggle = (row, to) => {
    setOpen((had) => {
      const next = new Set(had)
      if (to) next.add(row.id); else next.delete(row.id)
      saveOpen(drive._id, next)
      return next
    })
  }
  const move = (id) => { setFocus(id); refs.current.get(id)?.focus() }
  function onKeyDown(event) {
    const index = all.findIndex((r) => r.id === tabStop)
    const row = all[index]
    if (!row) return
    const parentRow = () => {
      const f = folders.find((x) => x._id === (rows.find((r) => r.id === row.id)?.ids[0] || row.id))
      return all.find((r) => r.id === f?.parentId || (r.ids || []).includes(f?.parentId))
    }
    const keys = {
      ArrowDown: () => all[index + 1] && move(all[index + 1].id),
      ArrowUp: () => all[index - 1] && move(all[index - 1].id),
      Home: () => move(all[0].id),
      End: () => move(all[all.length - 1].id),
      ArrowRight: () => { if (row.hasChildren && !row.expanded) toggle(row, true); else if (row.hasChildren && all[index + 1]) move(all[index + 1].id) },
      ArrowLeft: () => { if (row.hasChildren && row.expanded) toggle(row, false); else if (!row.root) { const up = parentRow(); if (up) move(up.id) } },
      Enter: () => onOpen(row.root ? null : row.id),
      ' ': () => onOpen(row.root ? null : row.id),
    }
    if (keys[event.key]) {
      event.preventDefault()
      keys[event.key]()
    }
  }
  const [rootDrop, rootState] = useDropTarget({ judge: (what) => judge(drive._id, what), onDrop: (what) => onDropItem(drive._id, what) })
  const navRef = useRef(null)
  // opened over the page: it starts at the folder you are in, once the folders above it are open and its row is drawn
  const started = useRef(!panel)
  useEffect(() => {
    const row = started.current ? null : refs.current.get(current)
    if (row) { started.current = true; row.focus() }
  }, [rows, current])
  useEdgeAutoScroll(navRef)
  return (
    <Box component="nav" ref={navRef} aria-label="Folders" data-project-tree="" sx={{ width: 248, flex: 'none', alignSelf: 'stretch', minHeight: 0, borderRight: 1, borderColor: 'divider', pr: 1, mr: 2, overflowY: 'auto', display: 'flex', flexDirection: 'column', ...(panel && { width: '100%', boxSizing: 'border-box', flex: '1 1 auto', borderRight: 0, mr: 0, px: 1.5, py: 1.5 }) }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
        <Typography variant="overline" color="text.secondary">Folders</Typography>
        <Box sx={{ display: 'flex', alignItems: 'center' }}>
          {onNewFolder && (
            <Tooltip title="New folder">
              <IconButton size="small" aria-label="New folder" data-tree-new-folder="" ref={newFolder} onClick={() => setAdding(true)}><CreateNewFolderOutlinedIcon fontSize="small" /></IconButton>
            </Tooltip>
          )}
          <Tooltip title={panel ? 'Close' : 'Hide folders'}>
            <IconButton size="small" aria-label={panel ? 'Close the folders' : 'Hide the folder tree'} onClick={onHide}>{panel ? <CloseIcon fontSize="small" /> : <KeyboardDoubleArrowLeftIcon fontSize="small" />}</IconButton>
          </Tooltip>
        </Box>
      </Box>
      {adding && onNewFolder && (
        <Box sx={{ mb: 1 }}>
          <NameField label="New folder" stacked onSave={async (name) => { await onNewFolder(name); setAdding(false) }} onCancel={() => { setAdding(false); newFolder.current?.focus() }} />
        </Box>
      )}
      <Box role="tree" aria-label={`Folders in ${drive.name}`} onKeyDown={onKeyDown}>
        <Box
          ref={(el) => refs.current.set(drive._id, el)}
          role="treeitem" aria-level={1} aria-selected={here === drive._id} aria-expanded
          aria-label={`${drive.name}, the whole project`}
          aria-disabled={rootState.over && !rootState.ok ? true : undefined}
          tabIndex={tabStop === drive._id ? 0 : -1}
          data-tree-folder={drive._id}
          data-drop-ok={rootState.over ? String(rootState.ok) : undefined}
          data-drop-armed={rootState.armed || undefined}
          onFocus={() => setFocus(drive._id)}
          onClick={() => onOpen(null)}
          // eslint-disable-next-line react/jsx-props-no-spreading
          {...rootDrop}
          sx={dropSx(rootState, {
            display: 'flex', alignItems: 'center', gap: 0.75, px: 1, py: 0.5, borderRadius: 1, cursor: 'pointer', ...(panel && { minHeight: 44 }),
            bgcolor: here === drive._id && !rootState.over ? 'action.selected' : 'transparent',
            '&:hover': { bgcolor: rootState.over ? undefined : 'action.hover' }, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
          })}
        >
          <DashboardOutlinedIcon fontSize="small" color="action" />
          <Typography variant="body2" noWrap={!panel} sx={{ flex: 1, fontWeight: 650, ...(panel && { minWidth: 0, overflowWrap: 'anywhere' }) }} title={drive.name}>{drive.name}</Typography>
          <DropHere drop={rootState} />
        </Box>
        <Box role="group">
          {rows.map((row) => (
            <TreeRow key={row.id} row={row} selected={current === row.id} focused={tabStop === row.id}
              rowRef={(el) => refs.current.set(row.id, el)}
              onOpen={(id) => onOpen(id)} onToggle={toggle} onFocusRow={setFocus} judge={judge} onDropItem={onDropItem}
              draggableFolder={canMoveFolders} panel={panel}
              onDragFolder={(event, row) => startDrag(event, { kind: 'folder', folder: treeRowFolder(folders, row) })} />
          ))}
        </Box>
      </Box>
    </Box>
  )
}

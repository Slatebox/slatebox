// The project page's folders: where you are (ProjectCrumbs: project › folder › folder, always shown
// and pinned to the top while the page scrolls, each crumb a place to drop slates and folders), then
// the folders inside this one, as tiles in the grid views and
// rows in the list view, each with its slate count. New folder for editors. A folder's menu renames it
// (editors), moves it (Move to…, managers) or deletes it (managers), moving what is in it up a level
// first. Folders nest at most 6 below the project. Tiles take dropped slates and folders where the
// person may put them; a manager drags a folder onto another.
import React, { useState } from 'react'
import PropTypes from 'prop-types'
import { Link } from 'react-router-dom'
import Box from '@mui/material/Box'
import Breadcrumbs from '@mui/material/Breadcrumbs'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import IconButton from '@mui/material/IconButton'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined'
import FolderSpecialOutlinedIcon from '@mui/icons-material/FolderSpecialOutlined'
import CreateNewFolderOutlinedIcon from '@mui/icons-material/CreateNewFolderOutlined'
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined'
import { useTheme } from '@mui/material/styles'
import confirmService from '../../common/confirm'
import projectsApi from '../../../api/client/projects'
import { useProjectsChanged } from './useProjects'
import { DRAG_HINT, NAME_MAX, breadcrumb, canNestUnder, childFolders, deleteFolderCopy, projectErrorWords, projectPath, stripTargets, validateProjectName } from './projectsModel.mjs'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import { dropSx, endDrag, startDrag, useCurrentDrag, useDropTarget } from './projectDrag'
import DropHere from './DropHere'

export function NameField({ initial = '', label, onSave, onCancel, stacked = false }) {
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const check = validateProjectName(name)
  async function save(event) {
    event.preventDefault()
    if (!check.ok) { setError(check.error); return }
    setBusy(true)
    try { await onSave(check.value) } catch (e) { setError(projectErrorWords(e)); setBusy(false) }
  }
  return (
    <Box component="form" onSubmit={save} sx={stacked ? { display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' } : { display: 'inline-flex', gap: 1, alignItems: 'center' }}>
      <TextField size="small" label={label} value={name} autoFocus onChange={(e) => setName(e.target.value)} disabled={busy}
        error={Boolean(error)} helperText={error || undefined} slotProps={{ htmlInput: { maxLength: NAME_MAX } }}
        onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }} />
      <Button type="submit" size="small" variant="contained" disableElevation disabled={busy || !check.ok}>Save</Button>
      <Button size="small" onClick={onCancel} disabled={busy}>Cancel</Button>
    </Box>
  )
}
NameField.propTypes = { initial: PropTypes.string, label: PropTypes.string.isRequired, onSave: PropTypes.func.isRequired, onCancel: PropTypes.func.isRequired, stacked: PropTypes.bool }

function Crumb({ crumb, last, driveId, judge, onDropItem }) {
  const [dropProps, drop] = useDropTarget({ judge: (what) => judge(crumb.id, what), onDrop: (what) => onDropItem(crumb.id, what) })
  const sx = dropSx(drop, { px: 0.5, borderRadius: 1, bgcolor: 'transparent' })
  return last
    // eslint-disable-next-line react/jsx-props-no-spreading
    ? <Typography color="text.primary" aria-current="page" data-crumb={crumb.id} data-drop-ok={drop.over ? String(drop.ok) : undefined} data-drop-armed={drop.armed || undefined} {...dropProps} sx={{ ...sx, fontWeight: 650 }}>{crumb.name}<DropHere drop={drop} /></Typography>
    : (
      // eslint-disable-next-line react/jsx-props-no-spreading
      <Box component={Link} to={projectPath(driveId, crumb.id)} data-crumb={crumb.id} data-drop-ok={drop.over ? String(drop.ok) : undefined} data-drop-armed={drop.armed || undefined} aria-disabled={drop.over && !drop.ok ? true : undefined} {...dropProps}
        sx={{ ...sx, color: 'inherit' }}>{crumb.name}<DropHere drop={drop} /></Box>
    )
}
Crumb.propTypes = { crumb: PropTypes.object.isRequired, last: PropTypes.bool, driveId: PropTypes.string.isRequired, judge: PropTypes.func.isRequired, onDropItem: PropTypes.func.isRequired }

function FolderTile({ folder, list, driveId, abilities, judge, onDropItem, onMenu }) {
  const [dropProps, drop] = useDropTarget({ judge: (what) => judge(folder._id, what), onDrop: (what) => onDropItem(folder._id, what) })
  const Icon = folder.managed ? FolderSpecialOutlinedIcon : FolderOutlinedIcon
  const total = folder.totalCount ?? folder.slateCount ?? 0
  return (
    <Box
      data-folder-tile={folder._id}
      data-drop-ok={drop.over ? String(drop.ok) : undefined}
      data-drop-armed={drop.armed || undefined}
      aria-disabled={drop.over && !drop.ok ? true : undefined}
      draggable={abilities.moveFolder}
      onDragStart={abilities.moveFolder ? (event) => startDrag(event, { kind: 'folder', folder }) : undefined}
      onDragEnd={endDrag}
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...dropProps}
      sx={dropSx(drop, {
        display: 'flex', alignItems: 'center', gap: 1, minWidth: 0,
        ...(list ? { py: 0.75, px: 1, borderBottom: 1, borderColor: 'divider' } : { px: 1.5, py: 1, border: 1, borderColor: 'divider', borderRadius: 1 }),
        bgcolor: 'background.paper',
      })}
    >
      <Icon color="action" />
      <Box component={Link} to={projectPath(driveId, folder._id)} sx={{ flex: 1, minWidth: 0, color: 'text.primary', textDecoration: 'none', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', '&:hover': { textDecoration: 'underline' } }}
        aria-label={`${folder.name}, folder, ${total} ${total === 1 ? 'slate' : 'slates'}`}>
        {folder.name}
      </Box>
      {drop.over && drop.ok ? <DropHere drop={drop} /> : <Typography variant="caption" color="text.secondary" aria-hidden="true">{total}</Typography>}
      {abilities.renameFolder && (
        <IconButton size="small" aria-label={`Options for the folder ${folder.name}`} onClick={(e) => onMenu(e.currentTarget, folder)}>
          <MoreVertIcon fontSize="small" />
        </IconButton>
      )}
    </Box>
  )
}
FolderTile.propTypes = { folder: PropTypes.object.isRequired, list: PropTypes.bool, driveId: PropTypes.string.isRequired, abilities: PropTypes.object.isRequired, judge: PropTypes.func.isRequired, onDropItem: PropTypes.func.isRequired, onMenu: PropTypes.func.isRequired }

function StripTarget({ target, judge, onDropItem }) {
  const [dropProps, drop] = useDropTarget({ judge: (what) => judge(target.id, what), onDrop: (what) => onDropItem(target.id, what) })
  const Icon = target.root ? DashboardOutlinedIcon : FolderOutlinedIcon
  return (
    // eslint-disable-next-line react/jsx-props-no-spreading
    <Box role="listitem" data-strip-target={target.id} data-drop-ok={drop.over ? String(drop.ok) : undefined} data-drop-armed={drop.armed || undefined} {...dropProps}
      title={target.path}
      sx={dropSx(drop, {
        display: 'flex', alignItems: 'center', gap: 0.75, flex: 'none', minWidth: 120, maxWidth: 220, minHeight: 44, px: 1.5, borderRadius: 1.5,
        border: 1, borderColor: 'divider', bgcolor: 'background.paper',
      })}>
      <Icon fontSize="small" color="action" />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>{target.root ? 'Project root' : target.name}</Typography>
        {(target.recent || target.root) && <Typography variant="caption" color="text.secondary" noWrap component="div">{target.root ? target.name : `Recent · ${target.path}`}</Typography>}
      </Box>
      <DropHere drop={drop} />
    </Box>
  )
}
StripTarget.propTypes = { target: PropTypes.object.isRequired, judge: PropTypes.func.isRequired, onDropItem: PropTypes.func.isRequired }

/**
 * The drop strip: while slates or a folder are dragged, a row of big drop zones under the breadcrumbs
 * (pinned with them at the top of the page): the project root, its top-level folders and the folders
 * used lately. A slate far down the page has a place to go right there. The keyboard's way to the
 * same places is Move to… (a slate's menu, the selection's button, or M).
 */
export function DropStrip({ drive, folders, recent, judge, onDropItem }) {
  const dragging = useCurrentDrag()
  if (!dragging) return null
  const targets = stripTargets({ drive, folders, recent })
  return (
    <Box data-drop-strip="" role="region" aria-label="Move to"
      sx={{ position: 'absolute', left: 0, right: 0, top: '100%', zIndex: 4, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'nowrap', p: 1,
        bgcolor: (theme) => theme.palette.shell?.background || theme.palette.background.default, borderBottom: 1, borderColor: 'divider', boxShadow: '0 8px 16px rgba(0,0,0,.08)' }}>
      <Typography variant="body2" title="Every folder is in the tree. Escape cancels." sx={{ fontWeight: 700, mr: 0.5, flex: 'none' }}>Move to…</Typography>
      <Box role="list" sx={{ display: 'flex', gap: 1, flexWrap: 'nowrap', flex: 1, minWidth: 0, overflowX: 'auto', py: 0.5, px: 0.5 }}>
        {targets.map((t) => <StripTarget key={t.id} target={t} judge={judge} onDropItem={onDropItem} />)}
      </Box>
    </Box>
  )
}
DropStrip.propTypes = { drive: PropTypes.object.isRequired, folders: PropTypes.arrayOf(PropTypes.object).isRequired, recent: PropTypes.arrayOf(PropTypes.string), judge: PropTypes.func.isRequired, onDropItem: PropTypes.func.isRequired }

/**
 * Where you are in the project, pinned to the top of the scrolling page (position sticky: it must be a
 * direct child of the page's scrolling column, so it sticks the whole way down), every crumb a drop
 * target, with the drop strip under it while dragging. Until the person has moved a slate once, a
 * one-line hint says slates can be dragged onto a folder (hint). data-project-pinned tells the edge
 * scroll where the list's visible top starts.
 */
export function ProjectCrumbs({ drive, folders, folderId, judge, onDropItem, hint = false, recent = [] }) {
  const crumbs = breadcrumb(drive, folders, folderId)
  return (
    <Box data-project-pinned="" data-project-crumbs=""
      sx={{ position: 'sticky', top: 0, zIndex: 3, bgcolor: (theme) => theme.palette.shell?.background || theme.palette.background.default, py: 1, mb: 1.5, borderBottom: 1, borderColor: 'divider',
        display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
      <Breadcrumbs aria-label="Where you are in the project">
        {crumbs.map((c, i) => <Crumb key={c.id} crumb={c} last={i === crumbs.length - 1} driveId={drive._id} judge={judge} onDropItem={onDropItem} />)}
      </Breadcrumbs>
      {hint && (
        <Typography variant="body2" color="text.secondary" data-drag-hint="" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, ml: 'auto' }}>
          <DragIndicatorIcon fontSize="small" aria-hidden="true" />{DRAG_HINT}
        </Typography>
      )}
      <DropStrip drive={drive} folders={folders} recent={recent} judge={judge} onDropItem={onDropItem} />
    </Box>
  )
}
ProjectCrumbs.propTypes = {
  drive: PropTypes.shape({ _id: PropTypes.string.isRequired, name: PropTypes.string }).isRequired,
  folders: PropTypes.arrayOf(PropTypes.object).isRequired,
  folderId: PropTypes.string,
  judge: PropTypes.func.isRequired,
  onDropItem: PropTypes.func.isRequired,
  hint: PropTypes.bool,
  recent: PropTypes.arrayOf(PropTypes.string),
}

export default function ProjectFolders({ drive, folders, folderId, abilities, slateCount, view = 'grid', tiles = true, judge, onDropItem, onMoveFolder, onChanged, onLeaveFolder }) {
  const theme = useTheme()
  const changed = useProjectsChanged()
  const [adding, setAdding] = useState(false)
  const [renaming, setRenaming] = useState(null)
  const [menu, setMenu] = useState(null)
  const [error, setError] = useState('')
  const hereId = folderId || drive._id
  const here = folderId ? folders.find((f) => f._id === folderId) : drive
  const inside = childFolders(folders, hereId)
  const done = () => { changed(); onChanged() }

  async function addFolder(name) {
    await projectsApi.create({ name, parentId: hereId })
    setAdding(false)
    done()
  }
  async function rename(folder, name) {
    await projectsApi.update({ projectId: folder._id, name })
    setRenaming(null)
    done()
  }
  async function remove(folder) {
    setMenu(null)
    const isHere = folder._id === folderId
    const parent = folder.parentId === drive._id ? drive : folders.find((f) => f._id === folder.parentId)
    const copy = deleteFolderCopy({
      slates: isHere ? slateCount : folder.slateCount,
      folders: childFolders(folders, folder._id).length,
      parentName: parent?.name ? `“${parent.name}”` : 'the project',
    })
    if (!await confirmService.show({ theme, title: copy.title, message: copy.body })) return
    try {
      await projectsApi.remove({ projectId: folder._id, ...(copy.moveContents && { moveContentsTo: folder.parentId }) })
      if (isHere) onLeaveFolder(folder.parentId === drive._id ? null : folder.parentId)
      done()
    } catch (e) { setError(projectErrorWords(e)) }
  }

  return (
    // tiles: the folders here as tiles or rows and New folder, only where the tree is not shown (hidden by
    // choice, or a phone); beside the tree this is just This folder… in the toolbar row
    <Box data-project-folders="" sx={tiles ? { display: 'grid', gap: 1.5, mb: 2 } : { display: 'contents' }}>
      {tiles && inside.length > 0 && (
        <Box role="list" aria-label="Folders here" data-folder-view={view}
          sx={view === 'list' ? { display: 'grid' } : { display: 'grid', gap: 1, gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
          {inside.map((f) => (renaming === f._id
            ? <Box role="listitem" key={f._id}><NameField initial={f.name} label="Folder name" onSave={(name) => rename(f, name)} onCancel={() => setRenaming(null)} /></Box>
            : <Box role="listitem" key={f._id} sx={{ minWidth: 0 }}><FolderTile folder={f} list={view === 'list'} driveId={drive._id} abilities={abilities} judge={judge} onDropItem={onDropItem} onMenu={(anchor, folder) => setMenu({ anchor, folder })} /></Box>))}
        </Box>
      )}
      <Box sx={tiles ? { display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' } : { display: 'contents' }}>
        {tiles && abilities.createFolder && canNestUnder(here) && (adding
          ? <NameField label="New folder" onSave={addFolder} onCancel={() => setAdding(false)} />
          : <Button size="small" startIcon={<CreateNewFolderOutlinedIcon />} onClick={() => setAdding(true)}>New folder</Button>)}
        {folderId && abilities.renameFolder && renaming !== folderId && (
          <Button size="small" onClick={(e) => setMenu({ anchor: e.currentTarget, folder: here })}>This folder…</Button>
        )}
        {folderId && renaming === folderId && <NameField initial={here?.name} label="Folder name" onSave={(name) => rename(here, name)} onCancel={() => setRenaming(null)} />}
      </Box>
      {error && <Typography role="alert" color="error" variant="body2">{error}</Typography>}
      <Menu anchorEl={menu?.anchor} open={Boolean(menu)} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => { setRenaming(menu.folder._id); setMenu(null) }}>Rename</MenuItem>
        {abilities.moveFolder && <MenuItem onClick={() => { const { folder } = menu; setMenu(null); onMoveFolder(folder) }}>Move to…</MenuItem>}
        {abilities.deleteFolder && <MenuItem onClick={() => remove(menu.folder)}>Delete folder</MenuItem>}
      </Menu>
    </Box>
  )
}

ProjectFolders.propTypes = {
  drive: PropTypes.shape({ _id: PropTypes.string.isRequired, name: PropTypes.string }).isRequired,
  folders: PropTypes.arrayOf(PropTypes.object).isRequired,
  folderId: PropTypes.string,
  abilities: PropTypes.object.isRequired,
  slateCount: PropTypes.number,
  view: PropTypes.string,
  tiles: PropTypes.bool,
  judge: PropTypes.func.isRequired,
  onDropItem: PropTypes.func.isRequired,
  onMoveFolder: PropTypes.func.isRequired,
  onChanged: PropTypes.func.isRequired,
  onLeaveFolder: PropTypes.func.isRequired,
}

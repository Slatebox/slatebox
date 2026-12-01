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
import { useTheme } from '@mui/material/styles'
import confirmService from '../../common/confirm'
import projectsApi from '../../../api/client/projects'
import { useProjectsChanged } from './useProjects'
import { NAME_MAX, breadcrumb, canNestUnder, childFolders, deleteFolderCopy, projectErrorWords, projectPath, validateProjectName } from './projectsModel.mjs'
import { dropSx, endDrag, startDrag, useDropTarget } from './projectDrag'

function NameField({ initial = '', label, onSave, onCancel }) {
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
    <Box component="form" onSubmit={save} sx={{ display: 'inline-flex', gap: 1, alignItems: 'center' }}>
      <TextField size="small" label={label} value={name} autoFocus onChange={(e) => setName(e.target.value)} disabled={busy}
        error={Boolean(error)} helperText={error || undefined} slotProps={{ htmlInput: { maxLength: NAME_MAX } }}
        onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }} />
      <Button type="submit" size="small" variant="contained" disableElevation disabled={busy || !check.ok}>Save</Button>
      <Button size="small" onClick={onCancel} disabled={busy}>Cancel</Button>
    </Box>
  )
}
NameField.propTypes = { initial: PropTypes.string, label: PropTypes.string.isRequired, onSave: PropTypes.func.isRequired, onCancel: PropTypes.func.isRequired }

function Crumb({ crumb, last, driveId, judge, onDropItem }) {
  const [dropProps, drop] = useDropTarget({ judge: (what) => judge(crumb.id, what), onDrop: (what) => onDropItem(crumb.id, what) })
  const sx = dropSx(drop, { px: 0.5, borderRadius: 1, bgcolor: 'transparent' })
  return last
    // eslint-disable-next-line react/jsx-props-no-spreading
    ? <Typography color="text.primary" aria-current="page" data-crumb={crumb.id} data-drop-ok={drop.over ? String(drop.ok) : undefined} {...dropProps} sx={{ ...sx, fontWeight: 650 }}>{crumb.name}</Typography>
    : (
      // eslint-disable-next-line react/jsx-props-no-spreading
      <Box component={Link} to={projectPath(driveId, crumb.id)} data-crumb={crumb.id} data-drop-ok={drop.over ? String(drop.ok) : undefined} aria-disabled={drop.over && !drop.ok ? true : undefined} {...dropProps}
        sx={{ ...sx, color: 'inherit' }}>{crumb.name}</Box>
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
      <Typography variant="caption" color="text.secondary" aria-hidden="true">{total}</Typography>
      {abilities.renameFolder && (
        <IconButton size="small" aria-label={`Options for the folder ${folder.name}`} onClick={(e) => onMenu(e.currentTarget, folder)}>
          <MoreVertIcon fontSize="small" />
        </IconButton>
      )}
    </Box>
  )
}
FolderTile.propTypes = { folder: PropTypes.object.isRequired, list: PropTypes.bool, driveId: PropTypes.string.isRequired, abilities: PropTypes.object.isRequired, judge: PropTypes.func.isRequired, onDropItem: PropTypes.func.isRequired, onMenu: PropTypes.func.isRequired }

/**
 * Where you are in the project, pinned to the top of the scrolling page (position sticky: it must be a
 * direct child of the page's scrolling column, so it sticks the whole way down), every crumb a drop
 * target. data-project-pinned tells the edge scroll where the list's visible top starts.
 */
export function ProjectCrumbs({ drive, folders, folderId, judge, onDropItem }) {
  const crumbs = breadcrumb(drive, folders, folderId)
  return (
    <Box data-project-pinned="" data-project-crumbs=""
      sx={{ position: 'sticky', top: 0, zIndex: 3, bgcolor: (theme) => theme.palette.shell?.background || theme.palette.background.default, py: 1, mb: 1.5, borderBottom: 1, borderColor: 'divider' }}>
      <Breadcrumbs aria-label="Where you are in the project">
        {crumbs.map((c, i) => <Crumb key={c.id} crumb={c} last={i === crumbs.length - 1} driveId={drive._id} judge={judge} onDropItem={onDropItem} />)}
      </Breadcrumbs>
    </Box>
  )
}
ProjectCrumbs.propTypes = {
  drive: PropTypes.shape({ _id: PropTypes.string.isRequired, name: PropTypes.string }).isRequired,
  folders: PropTypes.arrayOf(PropTypes.object).isRequired,
  folderId: PropTypes.string,
  judge: PropTypes.func.isRequired,
  onDropItem: PropTypes.func.isRequired,
}

export default function ProjectFolders({ drive, folders, folderId, abilities, slateCount, view = 'grid', judge, onDropItem, onMoveFolder, onChanged, onLeaveFolder }) {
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
    <Box data-project-folders="" sx={{ display: 'grid', gap: 1.5, mb: 2 }}>
      {inside.length > 0 && (
        <Box role="list" aria-label="Folders here" data-folder-view={view}
          sx={view === 'list' ? { display: 'grid' } : { display: 'grid', gap: 1, gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
          {inside.map((f) => (renaming === f._id
            ? <Box role="listitem" key={f._id}><NameField initial={f.name} label="Folder name" onSave={(name) => rename(f, name)} onCancel={() => setRenaming(null)} /></Box>
            : <Box role="listitem" key={f._id} sx={{ minWidth: 0 }}><FolderTile folder={f} list={view === 'list'} driveId={drive._id} abilities={abilities} judge={judge} onDropItem={onDropItem} onMenu={(anchor, folder) => setMenu({ anchor, folder })} /></Box>))}
        </Box>
      )}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        {abilities.createFolder && canNestUnder(here) && (adding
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
  judge: PropTypes.func.isRequired,
  onDropItem: PropTypes.func.isRequired,
  onMoveFolder: PropTypes.func.isRequired,
  onChanged: PropTypes.func.isRequired,
  onLeaveFolder: PropTypes.func.isRequired,
}

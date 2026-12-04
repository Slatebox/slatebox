// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Export dialog's Send to list (the export.saveTo place, drawn for PlaceEntries): one row per connected
// tool, its logo, its name and one Send button. A tool with one way in sends on the click; a tool with several
// (Canva: design or graphic; Gamma: doc or webpage; Drive: PNG, PDF or Slate file) opens a small menu of them.
// What it costs and that it waits for approval are said on its card, once picked (PlaceCard), never here.
// Tools not connected yet (and ones this server has not set up) sit behind Connect more, each with Hide;
// Show hidden brings hidden ones back. Props only, no Meteor: a test renders it. Groups: saveToGroups.
import React, { useId, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Typography from '@mui/material/Typography'
import AddIcon from '@mui/icons-material/Add'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import CloseIcon from '@mui/icons-material/Close'
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined'
import ExportCard from '/imports/ui/components/slate/ExportCard.jsx'
import IntegrationLogo from '../IntegrationLogo'
import { rowHint, rowLabel, showHiddenLabel, unsetRow } from './place-model.mjs'

export const SEND_TO_ABOUT = 'A copy in a tool you connected. You see what it sends and costs first.'

const logo = (icon) => (
  <IntegrationLogo card={icon} decorative size={24} mark={15} radius="6px"
    fallback={<Box component="span" sx={{ width: 24, height: 24, borderRadius: '6px', bgcolor: 'action.selected', flex: '0 0 auto' }} />} />
)

function useMenu() {
  const [open, setOpen] = useState(false)
  const anchor = useRef(null)
  const id = useId()
  const trigger = {
    ref: anchor, 'aria-haspopup': 'menu', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': open ? id : undefined,
    onClick: () => setOpen(true),
  }
  return { open, anchor, id, trigger, close: () => setOpen(false) }
}

function SendRow({ group, busy, onPick }) {
  const menu = useMenu()
  const one = group.items.length === 1 ? group.items[0] : null
  const name = `Send to ${group.label}`
  return (
    <Box component="li" data-place-group={group.key}
      sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 1, borderTop: 1, borderColor: 'divider', '&:first-of-type': { borderTop: 0, pt: 0.5 }, minWidth: 0 }}>
      {logo(group.icon)}
      <Typography component="h4" variant="subtitle2" sx={{ fontWeight: 700, flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{group.label}</Typography>
      {one ? (
        <Button variant="outlined" color="secondary" size="small" disabled={busy} aria-label={name} title={one.label}
          data-place-pick="" data-place-row={one.entry.id} data-place-state={one.entry.state}
          onClick={(e) => onPick(one.entry, e.currentTarget, one.format)} sx={{ minWidth: 96 }}>
          Send
        </Button>
      ) : (
        <>
          <Button variant="outlined" color="secondary" size="small" disabled={busy} aria-label={name} endIcon={<ArrowDropDownIcon />}
            data-place-send={group.key} sx={{ minWidth: 96 }} {...menu.trigger}>
            Send
          </Button>
          <Menu id={menu.id} anchorEl={menu.anchor.current} open={menu.open} onClose={menu.close}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            slotProps={{ list: { 'aria-label': name } }}>
            {group.items.map((item) => (
              <MenuItem key={item.key} data-place-pick="" data-place-row={item.entry.id} data-place-state={item.entry.state}
                onClick={() => { menu.close(); onPick(item.entry, menu.anchor.current, item.format) }}>
                <ListItemText primary={item.label} />
              </MenuItem>
            ))}
          </Menu>
        </>
      )}
    </Box>
  )
}

function ConnectMore({ connects, hidden, busy, onPick, onHide, onShowHidden }) {
  const menu = useMenu()
  // Only hidden ones and nothing to connect: the one control left is Show hidden itself.
  if (!connects.length) {
    return (
      <Button size="small" color="secondary" disabled={busy} startIcon={<VisibilityOutlined fontSize="small" />} sx={{ justifySelf: 'start' }}
        onClick={onShowHidden} data-place-show-hidden="">{showHiddenLabel(hidden)}</Button>
    )
  }
  return (
    <>
      <Button size="small" color="secondary" disabled={busy} startIcon={<AddIcon fontSize="small" />} endIcon={<ArrowDropDownIcon />}
        sx={{ justifySelf: 'start' }} data-place-connect-more="" {...menu.trigger}>
        Connect more
      </Button>
      <Menu id={menu.id} anchorEl={menu.anchor.current} open={menu.open} onClose={menu.close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ list: { 'aria-label': 'Connect more tools' } }}>
        {connects.map((entry) => (
          <MenuItem key={entry.id} data-place-pick="" data-place-row={entry.id} data-place-state={entry.state}
            onClick={() => { menu.close(); onPick(entry, menu.anchor.current) }} sx={{ gap: 1, pr: 1 }}>
            <ListItemIcon sx={{ minWidth: 0 }}>{logo(entry.icon)}</ListItemIcon>
            <ListItemText primary={rowLabel(entry)} secondary={unsetRow(entry) ? rowHint(entry) : undefined} />
            <IconButton size="small" edge="end" aria-label={`Hide ${rowLabel(entry)}`} title="Hide" data-place-dismiss=""
              onClick={(e) => { e.stopPropagation(); menu.close(); onHide(entry) }}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </MenuItem>
        ))}
        {hidden > 0 && (
          <MenuItem data-place-show-hidden="" onClick={() => { menu.close(); onShowHidden() }} sx={{ gap: 1 }}>
            <ListItemIcon sx={{ minWidth: 0 }}><VisibilityOutlined fontSize="small" /></ListItemIcon>
            <ListItemText primary={showHiddenLabel(hidden)} />
          </MenuItem>
        )}
      </Menu>
    </>
  )
}

export default function SaveToList({ place, groups = [], connects = [], hidden = 0, busy = false, onPick, onHide, onShowHidden }) {
  if (!groups.length && !connects.length && !hidden) return null
  return (
    <ExportCard title="Send to" description={SEND_TO_ABOUT} data-export-card="save-to" data-place={place}>
      {groups.length > 0 && (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {groups.map((group) => <SendRow key={group.key} group={group} busy={busy} onPick={onPick} />)}
        </Box>
      )}
      {(connects.length > 0 || hidden > 0) && (
        <Box sx={{ display: 'grid' }}>
          <ConnectMore connects={connects} hidden={hidden} busy={busy} onPick={onPick} onHide={onHide} onShowHidden={onShowHidden} />
        </Box>
      )}
    </ExportCard>
  )
}

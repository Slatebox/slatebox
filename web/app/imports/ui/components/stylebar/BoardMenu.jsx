import React from 'react'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import ListItemIcon from '@mui/material/ListItemIcon'
import Typography from '@mui/material/Typography'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined'
import { BOARD_AWAY_WORDS } from '../../../api/common/board-away.mjs'

/**
 * A board's own menu: Print for a sheet, and Delete board, or the one sentence why this person can't delete it.
 * Opened by the button given (`children`, a function of { ref, onClick, open }), once the server has said what they may do.
 */
export default function BoardMenu({ board, away, onOpen, children }) {
  const button = React.useRef(null)
  const [open, setOpen] = React.useState(null) // { no: null | why not }
  const show = async () => {
    onOpen?.(true)
    const may = await away.may()
    setOpen({ no: may[board.boardId] ?? null })
  }
  const close = () => { setOpen(null); onOpen?.(false) }
  const row = (run) => () => { close(); run() }
  return (
    <>
      {children({ ref: button, onClick: show, open: Boolean(open) })}
      <Menu open={Boolean(open)} anchorEl={button.current} onClose={close} data-board-menu="" anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }} slotProps={{ paper: { sx: { mt: 0.5, borderRadius: 2, minWidth: 200, maxWidth: 'min(300px, calc(100vw - 24px))' } } }}>
        {board.model?.kind === 'grid' && (
          <MenuItem onClick={row(() => window.dispatchEvent(new CustomEvent('slatebox:grid-print', { detail: { boardId: board.boardId } })))}>
            <ListItemIcon><PrintOutlinedIcon fontSize="small" /></ListItemIcon>Print
          </MenuItem>
        )}
        {open?.no
          ? <Typography component="li" role="none" variant="body2" color="text.secondary" data-board-stays="" sx={{ px: 2, py: 1 }}>{open.no}</Typography>
          : <MenuItem data-board-delete="" onClick={row(() => away.remove(board))} sx={{ color: 'error.main' }}>
            <ListItemIcon sx={{ color: 'inherit' }}><DeleteOutlineIcon fontSize="small" /></ListItemIcon>{BOARD_AWAY_WORDS.remove}
          </MenuItem>}
      </Menu>
    </>
  )
}

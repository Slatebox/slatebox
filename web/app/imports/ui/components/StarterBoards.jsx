import React, { useId } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { Link } from '../router'
import { CARD } from '../../api/common/card-tokens.mjs'
import { STARTER_BOARDS, starterPath } from '../common/starterBoards.mjs'

// My slates before the first slate: a few real boards from the library, each with the library's own picture of it.
// One opens as the person's own slate (the library's copy link), so nothing is put in an account nobody asked for.
export default function StarterBoards({ title, body, action }) {
  const headingId = useId()
  return (
    <Box component="section" aria-labelledby={headingId} data-starter-boards="" sx={{ width: '100%', maxWidth: 1120, mx: 'auto', py: { xs: 2, md: 4 }, boxSizing: 'border-box' }}>
      <Typography id={headingId} component="h2" sx={{ fontWeight: 750, letterSpacing: '-.02em', fontSize: { xs: 22, md: 24 }, lineHeight: 1.15 }}>{title}</Typography>
      <Typography sx={{ color: 'text.secondary', fontSize: 16, lineHeight: 1.5, mt: 1, maxWidth: 560 }}>{body}</Typography>
      <Box component="ul" aria-labelledby={headingId} sx={{ listStyle: 'none', m: 0, mt: 3, p: 0, display: 'grid', gap: 2,
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } }}>
        {STARTER_BOARDS.map((board) => (
          <Box component="li" key={board.id} sx={{ display: 'flex', minWidth: 0 }}>
            <Box component={Link} to={starterPath(board)} data-starter-board={board.id}
              sx={{ display: 'flex', flexDirection: 'column', width: '100%', overflow: 'hidden', textDecoration: 'none', color: 'text.primary',
                border: 1, borderColor: 'divider', borderRadius: `${CARD.radius}px`, bgcolor: 'background.paper',
                '&:hover': { borderColor: 'text.secondary' }, '&:focus-visible': { outline: '3px solid', outlineColor: 'primary.main', outlineOffset: 2 } }}>
              <Box component="img" src={`/library/${board.id}-still.svg`} alt="" width="160" height="90" sx={{ display: 'block', width: '100%', height: 'auto', aspectRatio: '16 / 9' }} />
              <Box sx={{ p: `${CARD.pad}px` }}>
                <Typography component="h3" sx={{ fontWeight: 700, fontSize: 16, lineHeight: 1.3 }}>{board.name}</Typography>
                <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>{board.line}</Typography>
              </Box>
            </Box>
          </Box>
        ))}
      </Box>
      {action && <Button component={Link} to={action.to} variant="contained" disableElevation size="large" sx={{ mt: 3, borderRadius: 6, px: 3 }}>{action.label}</Button>}
    </Box>
  )
}

// In a notice (client/main.jsx `Body`): texts of one note that were replaced one after the other, oldest first, each to put back or to
// copy by itself (offlineCanvas.js replacedNotice). Once every one is answered the notice closes.
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'

export default function ReplacedList({ notice, close }) {
  const [said, setSaid] = useState({}) // text number -> what became of it
  const { texts, more } = notice
  const answer = async (one, done, failed, run) => {
    const ok = await run()
    setSaid((all) => ({ ...all, [one.id]: ok ? done : failed }))
    if (ok && one.last()) close()
  }
  return (
    <Box component="ul" sx={{ listStyle: 'none', m: 0, mt: 1, p: 0, maxHeight: '40vh', overflowY: 'auto' }}>
      {texts.map((one) => (
        <Box component="li" key={one.id} sx={{ py: 0.75, borderTop: 1, borderColor: 'divider' }}>
          <Box sx={{ overflowWrap: 'anywhere' }}>{one.text}</Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, ml: -0.75, '& .MuiButton-root': { minWidth: 0 } }}>
            <Button color="inherit" size="small" onClick={() => answer(one, 'Put back', 'It can\'t be put back just now.', one.put)}>Put back</Button>
            <Button color="inherit" size="small" onClick={() => answer(one, 'Copied', 'Your browser did not let Slatebox copy.', one.copy)}>Copy</Button>
            {said[one.id] && <span role="status">{said[one.id]}</span>}
          </Box>
        </Box>
      ))}
      {more > 0 && <Box component="li" sx={{ py: 0.75, borderTop: 1, borderColor: 'divider' }}>And {more} more.</Box>}
    </Box>
  )
}

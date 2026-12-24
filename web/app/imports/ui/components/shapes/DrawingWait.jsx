// What is on screen while drawings are made (20 to 60 seconds): a sheet where a pencil line draws itself, and how long it has been. It claims no progress it does not know. With reduced motion the lines stand still
// and only the seconds move. Read out once, by the words beside it, so the clock is hidden from screen readers.
import React from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

const LINES = [
  'M18 74 C26 40 44 30 50 52 S74 82 84 34 M22 84 H80',
  'M50 18 C74 18 82 42 68 58 S34 66 32 46 S44 18 50 18 M26 82 C40 74 60 90 76 80',
  'M16 70 L36 40 L50 58 L66 28 L86 70 Z M66 24 a6 6 0 1 1 .1 0',
]

export default function DrawingWait({ takes = 1 }) {
  const [seconds, setSeconds] = React.useState(0)
  React.useEffect(() => {
    const started = Date.now()
    const tick = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000)
    return () => clearInterval(tick)
  }, [])
  return (
    <Box aria-hidden data-drawing-wait="" sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Box sx={{
        display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1,
        '@keyframes sb-pencil': { '0%': { strokeDashoffset: 1 }, '60%, 80%': { strokeDashoffset: 0, opacity: 1 }, '100%': { strokeDashoffset: 0, opacity: 0 } },
        '& path': { strokeDasharray: 1, animation: 'sb-pencil 4.5s ease-in-out infinite both' },
        '@media (prefers-reduced-motion: reduce)': { '& path': { animation: 'none', strokeDasharray: 'none' } },
      }}>
        {Array.from({ length: takes }, (_, i) => (
          <Box key={i} sx={{ aspectRatio: '1', borderRadius: 2, bgcolor: '#fbfaf7', border: '1px solid', borderColor: 'divider' }}>
            <svg viewBox="0 0 100 100" width="100%" height="100%" style={{ display: 'block' }}>
              <path d={LINES[i % LINES.length]} pathLength="1" fill="none" stroke="#39604c" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ animationDelay: `${i * 0.6}s` }} />
            </svg>
          </Box>
        ))}
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>{seconds} s</Typography>
    </Box>
  )
}

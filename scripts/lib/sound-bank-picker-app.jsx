// The picker of transition sounds on a page of its own, for scripts/sound-bank-picker.mjs: the app's component on the
// presenter's dark sheet, with the bank joined to it so that its buttons play.
import React, { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from '@mui/material/styles'
import Paper from '@mui/material/Paper'
import theme from '../../web/app/imports/ui/common/muiThemes.js'
import SoundBank from '../../web/app/imports/ui/components/presentations/SoundBank.jsx'
import { bankEffects, tryOut } from '../../web/app/imports/ui/components/presentations/sound/bank.mjs'

function Page() {
  const [choice, setChoice] = useState({ set: 'slatebox' }), [playing, setPlaying] = useState(null), now = useRef({})
  window.picked = choice
  async function play(id) {
    clearTimeout(now.current.timer); now.current.stop?.(); now.current = {}
    setPlaying(id)
    if (!id) return
    const ctx = (window.ctx ??= new AudioContext()), effects = bankEffects({ ...choice, set: id })
    void ctx.resume()
    effects.load(ctx)
    const one = tryOut({ ctx, effects })
    now.current = { stop: one.stop, timer: setTimeout(() => setPlaying(null), one.seconds * 1000) }
  }
  return (
    <ThemeProvider theme={theme}>
      <Paper sx={{ bgcolor: 'rgba(18,18,24,.94)', color: '#fff', borderRadius: '18px', p: 2, boxSizing: 'border-box', width: 'min(560px, calc(100vw - 24px))' }}>
        <SoundBank value={choice} playing={playing} onPick={setChoice} onPlay={play} />
      </Paper>
    </ThemeProvider>
  )
}
createRoot(document.getElementById('root')).render(<Page />)

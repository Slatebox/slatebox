// The presenter bar's sound button, its sheet and the hook behind them, as the app has them, on a server that is pretended
// (sound-control-meteor.mjs). ?viewer: somebody who may not edit.
import React, { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import { ThemeProvider, createTheme } from '@mui/material/styles'
import { phoneBarSx } from '../../web/app/imports/ui/components/presentations/presenterBar.mjs'
import { SoundButton, SoundOptions } from '../../web/app/imports/ui/components/presentations/SoundButton'
import useTalkSound from '../../web/app/imports/ui/components/presentations/useTalkSound'

const REFUSED = Object.assign(new Error('no'), { reason: 'I could hear a voice in it, so I did not use it. Your sound is as it was, and nothing was used up.' })
// ?library=<slug>: a presentation of the library. ?by=<address>&key=<project link>: a page that was opened by a link. late=<ms>: the server answers so much later
const asked = new URLSearchParams(window.location.search)
window.calls = []
window.sound = { on: false, music: 'own', level: 0, effects: { set: 'slatebox', soft: 0, dark: 0, short: 0 }, made: null, words: '', track: null, making: false, canDescribe: true, ...window.starts }
window.server = async (name, input) => {
  if (input.try) { await new Promise((done) => { setTimeout(done, window.slow ?? 50) }); return { index: 0, data: window.piece.sample, loud: -14 } }
  if (name === 'presentations.library.soundPart') { if (window.partless) throw new Error('gone'); await new Promise((done) => { setTimeout(done, window.slow ?? 0) }); return { index: input.index, data: window.piece.data[input.index] } }
  if (name === 'presentations.getSound' && asked.has('late')) await new Promise((done) => { setTimeout(done, +asked.get('late')) })
  if (name === 'presentations.getSound' && input.bank) return { ...window.sound, ...(window.bank ? { bank: { ...window.bank, before: window.bank.before.filter(({ id }) => id !== window.taken) } } : {}) }
  if (name === 'presentations.soundPart') return { index: input.index, data: window.piece.data[input.index] }
  if (name === 'presentations.setSound') {
    const { shareId, describe, vibe, ...rest } = input
    // window.saves: how long a choice takes to be kept
    if (window.saves) await new Promise((done) => { setTimeout(done, window.saves) })
    if (describe || vibe) {
      await new Promise((done) => { setTimeout(done, window.slow ?? 300) })
      if (window.refuses) throw REFUSED
      window.sound = { ...window.sound, on: !window.turnedOff, music: 'made', made: { id: 't1', name: 'Warm lo-fi', wish: 'warm' }, track: window.piece.track, words: 'Warm lo-fi, with Slatebox transitions.' }
      return { ...window.sound, say: describe?.includes('singer') ? 'Voices stay out, so that people can listen to you.' : '' }
    }
    if (rest.on === false) window.turnedOff = true
    // the bank (window.bank): a piece by its id, and one that was made before
    const { piece, reuse, ...others } = rest, one = window.bank?.pieces.find(({ id }) => id === piece), old = window.bank?.before.find(({ id }) => id === reuse)
    if (one) { window.sound = { ...window.sound, ...others, piece, name: one.name, about: one.about, ...(one.by ? { music: 'bank', track: window.piece.track, by: one.by } : { music: 'own', track: null, by: undefined }) }; return { ...window.sound } }
    if (old) { window.taken = reuse; window.sound = { ...window.sound, ...others, on: true, music: 'made', made: { id: 't2', name: old.name, wish: old.wish }, track: { ...window.piece.track, id: 't2' } }; return { ...window.sound } }
    window.sound = { ...window.sound, ...rest, ...(rest.music === 'own' ? { track: null, piece: null } : {}) }
  }
  return { ...window.sound }
}
/** ?bar: the presenter's own bar on a phone (presenterBar.mjs), with the tools an author has beside the sound. */
const Tool = ({ name, ...more }) => <IconButton aria-label={name} sx={{ color: '#fff' }} {...more}><svg width="24" height="24" /></IconButton>
const PhoneBar = ({ children }) => (
  <Box className="sb-presentation-controls" sx={{ position: 'absolute', bottom: 10, left: 0, right: 0, margin: '0 auto', width: 'fit-content', boxSizing: 'border-box', display: 'flex', justifyContent: 'center', alignItems: 'center', background: '#111827', py: 0.5, ...phoneBarSx({ ink: '#fff' }) }}>
    <Tool name="Play presentation" className="sb-presentation-play" /><Box className="sb-presentation-nav" sx={{ display: 'flex' }}><Tool name="Previous" /><Tool name="Next" /></Box>
    <Tool name="Refine presentation" />{children}<Tool name="Speaker notes" /><Tool name="More presenter options" data-present-more />
    <Box className="sb-presentation-steps" sx={{ display: 'flex', alignItems: 'center', background: '#fff' }}>12 / 12</Box>
  </Box>
)
function Bar() {
  const { hooks, talk, listen } = useTalkSound({ shareId: asked.has('library') ? null : 'share1', library: asked.get('library'), address: asked.get('by'), projectKey: asked.get('key'), canEdit: !asked.has('viewer') })
  useEffect(() => { window.hooks = hooks; window.listen = listen })
  // ?menu: a menu with a row of its own for it, as More presenter options has
  const [menu, setMenu] = useState(asked.has('menu'))
  window.talk = talk
  if (talk && asked.has('bar')) return <><PhoneBar><SoundButton talk={talk} full wide="xl" /></PhoneBar>{menu && <div data-menu style={{ position: 'fixed', left: 20, bottom: 90, width: 300, background: '#121218' }}><SoundOptions talk={talk} color="common.white" row onLeave={() => setMenu(false)} /></div>}</>
  return <div data-bar style={{ position: 'fixed', left: '50%', bottom: 20, transform: 'translateX(-50%)', display: 'flex', gap: 4, padding: 8, borderRadius: 14, background: '#111827' }}>{talk ? <><SoundButton talk={talk} />{menu && <div data-menu style={{ position: 'fixed', left: 20, bottom: 90, width: 300, background: '#121218' }}><SoundOptions talk={talk} color="common.white" row onLeave={() => setMenu(false)} /></div>}</> : <i data-none />}</div>
}
/** window.present(false): the presentation is left, as Escape leaves it; window.present(true): presented again. */
function Page() {
  const [presents, setPresents] = useState(true)
  window.present = (on) => flushSync(() => setPresents(on))
  return presents ? <Bar /> : null
}
createRoot(document.getElementById('root')).render(<ThemeProvider theme={createTheme()}><Page /></ThemeProvider>)

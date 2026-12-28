// Ask Slatebox as a phone has it on a builder slate: the panel, its message box and a refusal that needs Pro or a balance,
// all the app's own; the slate's first words as BuildBar.jsx puts them in the panel's place for them.
import React, { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { useAtomValue } from 'jotai'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import CssBaseline from '@mui/material/CssBaseline'
import Typography from '@mui/material/Typography'
import { ThemeProvider } from '@mui/material/styles'
import sbTheme from '@app/imports/ui/common/muiThemes.js'
import { conversationIntroSlot } from '@app/imports/ui/jotai/atoms.js'
import ConversationPanel, { ConversationComposer } from '@app/imports/ui/components/ConversationPanel.jsx'
import ChatTurn from '@app/imports/ui/components/ChatTurn.jsx'
import PayNotice from '@app/imports/ui/components/PayNotice.jsx'
import { glideOn, letGo } from '@app/imports/ui/common/glide.mjs'

Meteor.settings.public.metered = true
// what this person can buy comes a moment after the refusal, as it does from the server
Meteor.callAsync = () => new Promise((done) => setTimeout(() => done({ emailVerified: true, proState: null, proAvailable: true, topUpsAvailable: true }), 250))
const refusal = { code: 'pro', reason: 'Agents on Slatebox come with Slatebox Pro or a balance.', details: { pay: { action: 'pro', wallet: null } } }
const earlier = window.world.earlier || []
window.glide = { glideOn, letGo }

function FirstWords() {
  const slot = useAtomValue(conversationIntroSlot)
  return slot && createPortal(<Box data-build-greeting="" sx={{ display: 'flex', mt: 1, mb: .5, pl: 2, pr: 1, py: 1.25, borderRadius: 2, bgcolor: 'action.hover' }}>
    <Typography variant="body2" sx={{ pt: .5 }}>This is your copy of Retro. Say what to change, or edit the cards on the canvas. Category: Meetings.{window.world.long ? ' You can also ask for another lane, more cards, or another look.'.repeat(5) : ''}</Typography>
  </Box>, slot)
}
function Page() {
  const input = useRef(null)
  const [words, setWords] = useState('')
  const [turns, setTurns] = useState(earlier)
  const say = () => { setTurns([...turns, { role: 'user', content: words }, { pay: true }]); setWords('') }
  // under the canvas, or beside it from 1000px
  return <Box sx={{ display: 'flex', flexDirection: 'column', height: '100dvh', '@media (min-width:1000px)': { flexDirection: 'row' } }}>
    <Box sx={{ height: 64, flex: 'none' }} />
    <Box data-canvas="" sx={{ flex: '1 1 0', minHeight: 0 }} />
    <ConversationPanel onClose={() => {}} composer={<ConversationComposer inputRef={input} value={words} onChange={setWords} onSubmit={say} hold={null}
      canSubmit={Boolean(words)} starters={null} prompt={turns.length ? null : 'What should happen on this slate?'} />}>
      <Box component="ol" sx={{ listStyle: 'none', p: 0, my: 1 }}>
        {!turns.length && <ChatTurn who="slatebox">Your board is ready. What should change?</ChatTurn>}
        {turns.map((turn, i) => <ChatTurn key={i} who={turn.role === 'user' ? 'you' : 'slatebox'}>{turn.pay ? <PayNotice refusal={refusal} from="draft" retry={() => {}} inline ownKey /> : turn.content}</ChatTurn>)}
      </Box>
    </ConversationPanel>
    <Box sx={{ height: 56, flex: 'none' }} />
    <FirstWords />
  </Box>
}
createRoot(document.getElementById('root')).render(<ThemeProvider theme={sbTheme} defaultMode="light"><CssBaseline /><Page /></ThemeProvider>)

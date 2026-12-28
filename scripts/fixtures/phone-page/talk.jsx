// Ask Slatebox with one thing said last in it (window.world.last), on a page with the canvas over or beside it: a question with its
// answers and the line that goes on by itself, a preview with Keep, Discard and Undo, a refused file, words that are too many.
import React, { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Box from '@mui/material/Box'
import CssBaseline from '@mui/material/CssBaseline'
import Typography from '@mui/material/Typography'
import { ThemeProvider } from '@mui/material/styles'
import sbTheme from '@app/imports/ui/common/muiThemes.js'
import ConversationPanel, { ConversationComposer } from '@app/imports/ui/components/ConversationPanel.jsx'
import ChatTurn from '@app/imports/ui/components/ChatTurn.jsx'
import TalkAutoLine from '@app/imports/ui/components/start/TalkAutoLine.jsx'
import PreviewCard, { Answers, Drop, Keep, KeepRow, UndoChange } from '@app/imports/ui/components/PreviewCard.jsx'

const { last = 'question', dark = false, file = null } = window.world
const QUESTION = ['Sunday services', 'The bake sale', 'A bit of everything', 'Make the plan now']
const files = { items: file ? [{ key: 'f', name: file, size: 40000, state: 'ready' }] : [], accept: '.pdf', add() {}, remove() {}, error: last === 'refused' ? '"locked.pdf" is locked with a password. Save a copy without one, then attach that.' : '' }

function Page() {
  const input = useRef(null)
  const [more, setMore] = useState(0)
  if (last === 'preview') window.sayMore = () => setMore((n) => n + 1)
  const [words, setWords] = useState(last === 'long' ? 'word '.repeat(1300) : '')
  return <Box sx={{ display: 'flex', flexDirection: 'column', height: '100dvh', '@media (min-width:1000px)': { flexDirection: 'row' } }}>
    <Box sx={{ height: 64, flex: 'none' }} />
    <Box data-canvas="" sx={{ flex: '1 1 0', minHeight: 0 }} />
    <ConversationPanel onClose={() => {}} room="talk" previewRoom={last === 'preview'} composer={<ConversationComposer inputRef={input} value={words} onChange={setWords} onSubmit={() => {}} canSubmit files={files} />}>
      <Box component="ol" data-conversation="" sx={{ listStyle: 'none', p: 0, m: 0 }}>
        <ChatTurn who="you">a newsletter for my church</ChatTurn>
        {last === 'question' && <ChatTurn who="slatebox" after={<><Answers inSight items={QUESTION.map((label) => ({ label }))} /><TalkAutoLine auto={{ kind: 'ask', left: 6 }} onHold={() => {}} /></>}>What is in this issue?</ChatTurn>}
        {last === 'preview' && <><ChatTurn who="slatebox"><PreviewCard heading="3 notes" line="Warmer now: orange notes and friendlier words. Keep them, or tell me what to change." /></ChatTurn>
          {Array.from({ length: more }, (_, n) => <ChatTurn key={n} who="slatebox">{'The poster is on the slate too. '.repeat(12)}</ChatTurn>)}
          <KeepRow><Keep>Keep changes</Keep><Drop>Discard preview</Drop><UndoChange /></KeepRow></>}
        {last === 'refused' && <ChatTurn who="slatebox"><Typography variant="body2" color="error" data-card-error="">That did not work. Try again.</Typography></ChatTurn>}
      </Box>
    </ConversationPanel>
    <Box sx={{ height: 56, flex: 'none' }} />
  </Box>
}
createRoot(document.getElementById('root')).render(<ThemeProvider theme={sbTheme} defaultMode={dark ? 'dark' : 'light'}><CssBaseline /><Page /></ThemeProvider>)

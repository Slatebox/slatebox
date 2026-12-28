import React, { Suspense, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { proposeSceneChange, sceneObjects } from '../../api/common/scene-conversation.mjs'
import { PANE_WORDS, typedAnswer } from '../../api/common/ask-pane.mjs'
import { ConversationComposer } from './ConversationPanel'
import ChatTurn, { Told } from './ChatTurn'
import { Drop, Keep, KeepRow } from './PreviewCard'
import useAskTray from './useAskTray'
import { lazyInside as lazy } from '../common/guarded'

const AskTools = lazy(() => import('./AskTools'))
AskTools.what = 'Tools'

/**
 * Ask Slatebox under a scene (a gallery, a darkroom): the same talk, message box and tray as on any slate. Its sentences are read
 * here, with no agent: a name to change, an order to hang in. Words said while a change waits change that one.
 */
export default function SceneConversation({ model, config, revision, saving, preview, setPreview, selected, onClear, save }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [turns, setTurns] = useState([])
  const input = useRef(null)
  const objects = sceneObjects(model, config)
  const item = objects.find((object) => object.id === selected)
  const stale = Boolean(preview && preview.revision !== revision)
  const focus = () => requestAnimationFrame(() => input.current?.focus())
  const say = (message, reply) => setTurns((all) => [...all, { message, reply }].slice(-40))
  const suggest = (value) => { setText(value); setError(''); focus() }
  const discard = () => { say(preview.message, PANE_WORDS.discarded); setPreview(null); setError(''); focus() }
  async function keep() {
    if (stale || !await save(preview.model, preview.revision)) return
    say(preview.message, preview.reply)
    setPreview(null)
    onClear()
    focus()
  }
  const send = () => {
    const words = text.trim()
    if (!words) return
    const press = typedAnswer(words, { waits: Boolean(preview) })
    if (press === 'keep' && !stale) { setText(''); keep(); return }
    if (press === 'discard') { setText(''); discard(); return }
    // a bare no asks what should be different; a scene has no step before the one that waits
    if (press === 'no' || press === 'undo' || press === 'first') { say(words, press === 'no' ? PANE_WORDS.whatInstead : PANE_WORDS.nothingBefore); setText(''); setError(''); return }
    try {
      const change = proposeSceneChange(preview && !stale ? preview.model : model, config, words, item?.id)
      if (preview && !stale) say(preview.message, preview.reply)
      setPreview({ ...change, revision, message: words })
      setText('')
      setError('')
    } catch (problem) { setError(problem.message) }
  }
  const examples = objects.map((object) => ({ label: object.caption, onClick: () => suggest(`Set ${object.caption} to `) }))
  if (model.kind === 'moon-gallery') examples.push({ label: 'Change hanging order', onClick: () => suggest(`Hang ${objects.at(-1).label} after ${objects[0].label}`) })
  const tray = useAskTray({ empty: true, talk: turns.length > 0, waits: Boolean(preview) })
  const chips = item ? [<Box key="selected" role="group" aria-label="Selected object" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, minHeight: 36, pl: 1.25, pr: 0.25, border: 1, borderColor: 'divider', borderRadius: 2.5, typography: 'body2', overflowWrap: 'anywhere' }}>
    <span>Selected · {item.label}</span>
    <IconButton size="small" aria-label="Clear selection" onClick={onClear} sx={{ color: 'inherit', width: 32, height: 32 }}><CloseIcon sx={{ fontSize: 16 }} /></IconButton>
  </Box>] : null
  return <Box component="aside" aria-label="Ask Slatebox" sx={{ mt: 2, mx: 'auto', maxWidth: 720, borderTop: 1, borderColor: 'divider', pt: 2 }}>
    <Typography component="h2" variant="h6">Ask Slatebox</Typography>
    <Box component="ol" aria-label="Conversation" data-conversation="" sx={{ listStyle: 'none', p: 0, m: 0, my: 1 }}>
      {!turns.length && !preview && <ChatTurn who="slatebox">Choose an item, or say what should change.</ChatTurn>}
      {turns.map(({ message, reply }, index) => <Box component="li" key={index} sx={{ listStyle: 'none' }}>
        <ChatTurn who="you" as="div">{message}</ChatTurn><ChatTurn who="slatebox" as="div">{reply}</ChatTurn>
      </Box>)}
      {preview && <Box component="li" sx={{ listStyle: 'none' }}>
        <ChatTurn who="you" as="div">{preview.message}</ChatTurn>
        <ChatTurn who="slatebox" as="div">{stale ? 'The scene changed after this preview. Say what to change, or discard it.' : `${preview.reply} Keep it, or tell me what to change.`}</ChatTurn>
      </Box>}
      {preview && <KeepRow>
        <Keep disabled={saving || stale} onClick={keep}>Keep change</Keep>
        <Drop disabled={saving} onClick={discard}>Discard preview</Drop>
      </KeepRow>}
    </Box>
    <ConversationComposer inputRef={input} value={text} onChange={(value) => { setText(value); if (error) setError('') }} onSubmit={send} canSubmit={!saving}
      hold={saving ? { reason: 'Saving…' } : null} chips={chips} maxLength={500} error={error}
      placeholder={preview ? PANE_WORDS.change : item ? 'Rename it to …' : `Set ${objects[0].caption} to …`}
      tray={{ open: tray.open, onToggle: tray.onToggle, children: <Suspense fallback={null}><AskTools groups={[{ label: 'Change', picks: examples }]} /></Suspense> }} />
    <Told>{preview ? preview.reply : turns.at(-1)?.reply ?? ''}</Told>
  </Box>
}

import React, { Suspense, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Popper from '@mui/material/Popper'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import CloseIcon from '@mui/icons-material/Close'
import { newestTop, paysHere } from '../common/newestTurn.mjs'
import { BeforeChange, glide, glideOn, letGo, placesOf } from '../common/glide.mjs'
import { useSetAtom } from 'jotai'
import { conversationArrival, conversationIntroSlot } from '../jotai/atoms'
import { arrivalShown } from '../../api/common/conversation-toggle.mjs'
import useVoiceAvailable from '../voice/useVoiceAvailable'
import MentionList from './MentionList'
import { filterMentions, insertMention, mentionAt, nextMention } from '../../api/common/agent-mention.mjs'
import { designHere } from '../../api/common/design/flag.mjs'
import useKeyboardRoom from '../common/useKeyboardRoom'
import { lazyInside as lazy } from '../common/guarded'

// Talking with the agent (the mic): its own chunk, loaded only where voice is offered.
const VoiceControl = lazy(() => import('../voice/VoiceControl'))
VoiceControl.what = 'Voice'

// A short screen: a phone held sideways.
const short = '@media (max-height:500px)'
const tall = '@media (min-height:500.05px)'
// Under the canvas (a phone, a narrow window): the conversation keeps room for its first turns and the message box
// scrolls instead. The PH phone walk on PROD (2026-12-05, hn-journey/phone/out/28-ph-launch-ask.png) found the starters,
// Add to this slate and the message box taking the whole panel, the history about 10px tall and the "Welcome,
// Product Hunt" line hidden under them (arrival-friction-2).
const under = '@media (max-width:999.98px)'
export const UNDER_CANVAS_HISTORY_MIN = 'min(132px, 28dvh)'
// With something to check pinned above Keep (`checking`), the conversation gives way to it.
export const UNDER_CANVAS_CHECK_HISTORY_MIN = 'min(64px, 8dvh)'
// How much of the screen the panel may take under the canvas: 57% while talking; 38% while a preview is drawn on the
// canvas (`previewRoom`), so what the agent made has room above the sheet (at 390x844 the canvas strip was 243px and a
// big drawing placed below the welcome page was framed behind the sheet; the kc3/kc4 walks, 2026-12-06).
export const UNDER_CANVAS_SHARE = '57dvh'
export const UNDER_CANVAS_PREVIEW_SHARE = '38dvh'
// On a phone, what the conversation is for may ask for its own room (`room`), as much as the screen has: 'door' the choices
// of an empty slate, with nothing on the canvas to cover; 'talk' everything said after that. One height for all of it: when a
// choice, a change and a plain reply each had their own, the page over it jumped with every reply (2026-12-24, 0.085 at 390).
// The canvas keeps 130px whatever is asked.
export const UNDER_CANVAS_ROOM = { door: '576px', talk: '424px' }
// 'talk': what stands over the message box leaves a reply and its buttons this much; why it waits, with Keep and Discard, comes first.
const REPLY_ROOM = 104, REPLY_ROOM_HELD = 48

/**
 * The ink of what to check on a drawing before it is kept (`hold.check`): the theme's warning orange, dark enough on a light panel to be read easily (its own is 3 to 1 on
 * ours). `light` is also the ink on the bar over the canvas, whose ground is light amber in both modes.
 */
export const CHECK_INK = Object.freeze({ light: '#a84300', dark: '#ffa726' })

// A page that reloads to show what was kept asks the message box to take focus when it is back.
const focusKey = 'slatebox:conversation-focus'
export function focusMessageAfterReload(shareId) {
  try { sessionStorage.setItem(focusKey, shareId) } catch { /* Focus is a convenience. */ }
}
function takeFocusAfterReload(shareId) {
  try {
    if (sessionStorage.getItem(focusKey) !== shareId) return false
    sessionStorage.removeItem(focusKey)
    return true
  } catch { return false }
}

/**
 * "Ask Slatebox", the one conversation a slate has: beside the canvas from 1000px wide, under it
 * below that. The header's "Ask Slatebox" toggle (the bottom bar's on a narrow screen) and this ×
 * both close it. The conversation scrolls; the message box (`composer`) stays at the foot of the
 * panel whatever the conversation holds.
 *
 * `anchor`: a conversation ('bottom') sits on the message box and grows up from it, as chat does,
 * and keeps its newest turn in sight (a reply taller than the area opens at the question it answers:
 * common/newestTurn.mjs). What is read from the top (the empty slate's first turn, the
 * library) is anchored at the 'top' and opens there, never scrolled to its foot.
 *
 * The same panel holds other talks with the agent away from a slate (the interview in Profile ›
 * About you): `title` names it, `inline` lays it in the page's column instead of beside a canvas,
 * and `returnFocus` is the control × gives focus back to (the one that opened it). `headingLevel`
 * puts its name under the page's own heading (h3 inside a section); inline, the name can take focus
 * (data-conversation-title), so the talk can be announced the moment it opens.
 * `room`: on a phone, how much of the screen this part of the talk takes (UNDER_CANVAS_ROOM); absent, the shares above.
 * `checking`: the message box's `hold` has something to check (`hold.check`), which stays in sight with Keep.
 */
export default function ConversationPanel({ onClose, children, composer, anchor = 'bottom', title = 'Ask Slatebox', inline = false, returnFocus = '[data-conversation-toggle]', headingLevel = 'h2', previewRoom = false, room = null, checking = false }) {
  const history = useRef(null)
  const panel = useRef(null)
  const grown = useRef(0)
  const turns = useRef(null)
  const stood = useRef(null)
  const gliding = useRef(null)
  const rest = useRef(null)
  // Where the turns stand in the conversation, and how high they are, whatever glides. move: they go to where they stand now from where they stood.
  const settle = (move) => {
    const el = turns.current
    if (!el) return
    const where = () => ({ at: el.offsetTop - (el.offsetParent === history.current ? 0 : history.current.offsetTop), height: el.offsetHeight })
    const was = rest.current, now = where()
    if (move && was) started(glideOn(el, was.at - now.at, was.height, gliding.current))
    rest.current = el.style.height ? where() : now
  }
  const started = (glide) => {
    gliding.current = glide
    // A card that grew meanwhile was held back: now it has its room, and the newest is brought in sight again (design/useNewest.mjs).
    // Not while the browser draws a frame (onfinish is told then): a glide started there shows a frame late, and what was said jumps first.
    const release = () => { if (gliding.current === glide && letGo(turns.current)) { settle(true); history.current?.dispatchEvent(new window.Event('scroll')) } }
    if (glide) glide.onfinish = () => setTimeout(release)
  }
  // While designs are spoken about, the message box keeps its place: what goes with it (the sentences to try, the tag, why it waits)
  // stands on it, over the foot of the conversation, which ends above it. In the row it pushed the box's edge about with every reply.
  const steady = designHere() && !inline && room === 'talk' && !previewRoom && !checking
  const standing = useRef(null)
  const makeRoom = () => {
    const el = history.current, over = steady ? panel.current?.querySelector('[data-composer-around]') : null
    if (!el) return
    if (standing.current?.of !== over) {
      standing.current?.watch?.disconnect()
      if (standing.current) standing.current.of.style.maxHeight = ''
      const watch = over && window.ResizeObserver ? new window.ResizeObserver(() => { makeRoom(); settle(false) }) : null
      standing.current = over ? { of: over, watch } : null
      watch?.observe(over)
    }
    if (!over) { if (el.style.marginBottom) el.style.marginBottom = ''; return }
    const was = parseFloat(el.style.marginBottom) || 0, lies = window.getComputedStyle(over).position === 'absolute', top = el.scrollTop
    over.style.maxHeight = lies ? `${Math.max(44, el.clientHeight + was - (over.dataset.composerAround ? REPLY_ROOM_HELD : REPLY_ROOM))}px` : ''
    const height = lies ? over.offsetHeight : 0
    if (height === was) return
    el.style.marginBottom = height ? `${height}px` : ''
    // the newest stays in sight over it, as when the conversation grows
    if (anchor === 'bottom') el.scrollTop = newestTop(el) ?? el.scrollHeight
    else el.scrollTop = top
  }
  useEffect(() => () => standing.current?.watch?.disconnect(), [])
  // A card under a reply (the ones to choose from, Undo) comes and grows after the panel is drawn: what was said glides then too.
  // Told of the change itself, before the page is painted; a new size is told after the browser has counted the jump.
  useEffect(() => {
    if (!designHere() || anchor !== 'bottom' || !window.ResizeObserver || !window.MutationObserver) return undefined
    const changed = new window.MutationObserver((changes) => { if (changes.some(({ target, type }) => target !== turns.current || type === 'childList')) settle(true) }), size = new window.ResizeObserver(() => settle(false))
    changed.observe(turns.current, { childList: true, subtree: true, attributes: true, characterData: true })
    size.observe(history.current)
    return () => { changed.disconnect(); size.disconnect() }
  }, [anchor])
  // Where designs are on, under the canvas: the message box and its button stay in sight (what goes with them scrolls), above
  // a phone's keyboard too, where the panel stands on the keyboard and leaves its starters out.
  const underRoom = designHere() && !inline
  const keyboard = useKeyboardRoom(panel, underRoom && window.matchMedia?.(under.slice('@media '.length))?.matches === true)
  // In sight: a conversation the slate opened by itself is here now (its button closes it after a moment).
  const setArrival = useSetAtom(conversationArrival)
  // A builder slate's first words (BuildBar) are drawn here, under the heading, rather than over the canvas.
  const setIntroSlot = useSetAtom(conversationIntroSlot)
  useLayoutEffect(() => { setArrival(arrival => arrivalShown(arrival, performance.now())) }, [])
  // A refusal's second way on comes a moment later, once this person's meter is read: the buttons stay in sight as they come.
  useEffect(() => {
    const el = history.current
    if (anchor !== 'bottom' || !el || typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(() => { if (paysHere(el)) el.scrollTop = el.scrollHeight })
    for (const one of [el, el.firstElementChild]) watch.observe(one)
    return () => watch.disconnect()
  }, [anchor])
  // The newest of the conversation is at its foot, just above the message box: keep it in sight
  // as the conversation grows (and leave alone someone reading further up while nothing is added).
  const follow = () => {
    const el = history.current
    if (!el) return
    if (anchor !== 'bottom') {
      // Read from the top: opened (or switched to) at its top; the next conversation scrolls afresh.
      if (grown.current !== -1) el.scrollTop = 0
      grown.current = -1
      return
    }
    if (el.scrollHeight === grown.current) return
    grown.current = el.scrollHeight
    el.scrollTop = newestTop(el) ?? el.scrollHeight
  }
  useLayoutEffect(() => {
    gliding.current?.cancel()
    letGo(turns.current)
    makeRoom()
    follow()
    started(anchor === 'bottom' && designHere() ? glide(turns.current, stood.current) : null)
    stood.current = null
    if (designHere()) settle(false)
  })
  const wide = '@media (min-width:1000px)'
  // Closed with ×: focus goes back to the "Ask Slatebox" button that opens it (the header's, or the
  // bar's on a narrow screen), not to the page.
  const close = () => {
    onClose()
    requestAnimationFrame(() => document.querySelector(returnFocus)?.focus())
  }
  // In a page's column: as wide as the column, a bordered card of its own height, under nothing.
  const placed = inline ? {zIndex:'auto',width:'100%',height:'min(70dvh, 640px)',maxHeight:'none',border:1,borderColor:'divider',borderRadius:2,[wide]:{width:'100%'}} : {}
  const asked = !previewRoom && UNDER_CANVAS_ROOM[room]
  const underHeight = `min(${asked || (previewRoom ? UNDER_CANVAS_PREVIEW_SHARE : UNDER_CANVAS_SHARE)}, max(130px, calc(100dvh - 250px - var(--sb-cookie-room, 0px))))`
  // A phone held sideways: with nothing shown on the canvas to keep or check, the canvas keeps a strip and the conversation has the rest,
  // or what is said, and a card to press in it, had 8px.
  const sideways = previewRoom || checking ? underHeight : 'max(130px, calc(100dvh - 160px - var(--sb-cookie-room, 0px)))'
  return <Paper ref={panel} component="aside" square={!inline} elevation={inline ? 0 : 3} aria-label={title} data-preview-room={previewRoom ? '' : undefined}
    data-over-keyboard={keyboard ? '' : undefined} style={keyboard ? {bottom:keyboard.lift,maxHeight:keyboard.room} : undefined} sx={{position:'relative',zIndex:1200,flexShrink:0,boxSizing:'border-box',
    display:'flex',flexDirection:'column',minHeight:0,width:'auto',borderTop:1,borderColor:'divider',
    // Under the canvas, it leaves the canvas at least 130px (after the header, the bar under it and an
    // unanswered cookie notice), so what a preview draws can be seen before it is kept; but it keeps
    // 130px itself, for the reason and Keep and Discard. A preview on the canvas gets more of the screen (previewRoom).
    maxHeight:underHeight,
    // Held sideways, it takes all of that, and the conversation gets what the message box leaves.
    '@media (max-height:500px) and (max-width:999.98px)':{height:sideways,maxHeight:sideways},
    // the room asked for is taken whole, so what is in it does not jump as it changes
    ...(asked && {'@media (max-width:599.95px) and (min-height:500.05px)':{height:underHeight}}),
    [wide]:{width:344,maxHeight:'none',borderTop:0},...placed}}>
    <Box sx={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:1,flex:'none',px:2.5,pt:1.5,pb:.5,[wide]:{pt:2.5},[short]:{pt:.5,pb:0}}}>
      <Typography component={headingLevel} variant="h6" tabIndex={inline ? -1 : undefined} data-conversation-title={inline ? '' : undefined} sx={inline ? {outline:'none'} : undefined}>{title}</Typography>
      <Tooltip title="Close"><IconButton aria-label="Close conversation" onClick={close} sx={{mr:-1}}><CloseIcon /></IconButton></Tooltip>
    </Box>
    {/* Under the canvas the first words give their room to the talk once the person has said something (2026-12-24: on a
        phone they left it 117px). They stay in the Builder sheet. */}
    <Box ref={setIntroSlot} data-conversation-intro="" sx={{flex:'none',px:2.5,'&:empty':{display:'none'},
      [under]:{'&:has(~ [data-conversation-history] [data-chat-turn="you"])':{display:'none'}}}} />
    {/* On a short screen the message box and its Keep and Discard come first; the conversation has what is left. */}
    {/* A column, so a short conversation can sit at its foot (an auto top margin, which never hides what overflows). */}
    {/* Under the canvas it grows from nothing (flexBasis 0) down to its floor: with a long preview listed, a content-sized
        history out-shrank the message box, which kept 55px and hid Keep changes behind the bar (PROD launch walk
        2026-12-07, 390x844, the welcome's mind map). Now the box keeps its reason and Keep and Discard in sight. */}
    {/* A refusal that asks for Pro or a balance is as tall as it needs to be there, up to the panel's own height. */}
    <Box ref={history} data-conversation-history={anchor} sx={{flex:'1 1 auto',minHeight:0,overflowY:'auto',overscrollBehavior:'contain',px:2.5,
      display:'flex',flexDirection:'column',[under]:inline ? {} : {minHeight:steady ? 0 : UNDER_CANVAS_HISTORY_MIN,flexBasis:0},...(checking && !inline && {[under]:{minHeight:UNDER_CANVAS_CHECK_HISTORY_MIN,flexBasis:0}}),[short]:{flexBasis:0,minHeight:0},
      '&:has([data-inline-pay])':inline ? {} : {[under]:{flexBasis:'auto',flexShrink:1000}}}}>
      <Box ref={turns} sx={{ mt: anchor === 'bottom' ? 'auto' : 0, flex: 'none', minWidth: 0 }}>{designHere() ? <BeforeChange read={() => placesOf(turns.current)} keep={(places) => { stood.current = places }}>{children}</BeforeChange> : children}</Box>
    </Box>
    {composer && <Box data-conversation-composer="" data-steady={steady ? '' : undefined} sx={{flex:'none',borderTop:1,borderColor:'divider',px:2.5,pt:1.5,pb:'max(12px, env(safe-area-inset-bottom))',[wide]:{pb:2},
      [under]:inline ? {} : {flex:'0 1 auto',minHeight:0,overflowY:'auto',overscrollBehavior:'contain',...(underRoom && {display:'flex',flexDirection:'column','& > form':{display:'flex',flexDirection:'column',flex:'0 1 auto',minHeight:0,'& > *:not([data-composer-around])':{flex:'none'}}})},
      // On a short screen (a phone held sideways) the message box scrolls rather than push the panel past its height.
      [short]:{flex:'0 1 auto',minHeight:0,overflowY:'auto',pt:1,pb:'max(8px, env(safe-area-inset-bottom))',
        // the box and its button are one row there
        [under]:{'& > form':{display:'flex',flexFlow:'row wrap',alignItems:'flex-end',columnGap:1},'& > form > *':{flex:'1 1 100%'},'& > form > [data-composer-box]':{flex:'1 1 200px'},'& > form > [data-composer-send]':{flex:'0 1 auto'}}},
      ...(steady && {[tall]:{position:'relative',flex:'none',overflowY:'visible'}})}}>{composer}</Box>}
  </Paper>
}

/** What stands over the message box: nothing around it where designs are off. While designs are spoken about it stands on the box (`steady`, above). */
const onTheBox = {[tall]:{'[data-steady] &':{position:'absolute',left:0,right:0,bottom:'100%',boxSizing:'border-box',m:0,px:2.5,pt:1.5,pb:0,borderTop:1,borderColor:'divider',bgcolor:'background.paper',backgroundImage:'var(--Paper-overlay)',overflowY:'auto'}}}
function Around({ held, children }) {
  if (!designHere()) return children
  return <Box data-composer-around={held ? 'held' : ''} sx={held ? onTheBox : {...onTheBox,[under]:{flex:'0 1 auto',minHeight:0,overflowY:'auto',overscrollBehavior:'contain',mx:-1,px:1,mb:1,pb:.5,[short]:{mb:.5,pb:0},'[data-over-keyboard] &':{display:'none'}}}}>{children}</Box>
}

/**
 * The message box and what goes with it. While the conversation cannot take a message (a
 * preview waits for Keep or Discard, a preview is being prepared, a change is being saved) the
 * box stays where it is, disabled, with the reason beside it and the way out (`hold.actions`).
 * `hold.check`: what to check on a drawing before it is kept, right above them, never in the part that scrolls.
 * When that ends the box is enabled and takes focus again.
 *
 * `voice` { surface, shareId?, run }: the mic, so the person can talk with the agent instead of
 * typing (voice.chat on a slate or board, voice.interview in About you). Shown only to people with
 * an account where voice is on and set up (useVoiceAvailable). What the agent asks Slatebox to do
 * goes through `run({ text, confirm })`, the surface's own submit (Preview and Keep as when typed),
 * and what it answers is what the agent says. It stays while the box is held, so a preview can be
 * kept by saying yes.
 *
 * `notice`: a short line pinned just above the box, in sight whatever the conversation holds or where it
 * is scrolled (few of today's free agent requests left, or none): it never lands out of view under a long
 * reply, a preview or the board cards.
 *
 * `mentions` { items, invite }: the @ picker, only where the conversation routes "@name" (Ask
 * Slatebox on a drawing slate). Typing "@" lists `items` (agent-mention.mjs mentionItems) whose names
 * start with what follows it; the arrows move, Enter or Tab puts "@Name " in the box (never sends),
 * Escape closes the list (not the panel). With no agents at all it says how to invite one (`invite`).
 */
export function ConversationComposer({ shareId, inputRef, value, onChange, onSubmit, hold, canSubmit, submitLabel = 'Preview changes',
  placeholder, helperText, maxLength, prompt, starters, error, extra, notice = null, mentions = null, voice = null }) {
  const reasonId = useId()
  const held = Boolean(hold)
  // A message sent before the conversation is ready (see the effect that sends it, below).
  const waiting = useRef(false)
  const listId = useId()
  const boxRef = useRef(null)
  const listRef = useRef(null)
  // The "@…" the caret is in ({ start, query }), what the picker lists for it and the highlighted one.
  const [at, setAt] = useState(null)
  const [active, setActive] = useState(-1)
  // Escape closes the list for that @ only; a new @ opens it again.
  const [closedAt, setClosedAt] = useState(null)
  const mentionItemsList = mentions?.items ?? []
  const mentionNames = mentionItemsList.map(item => item.name)
  const readAt = el => {
    const found = mentions && el && el.selectionStart === el.selectionEnd ? mentionAt(el.value, el.selectionStart, mentionNames) : null
    setAt(found ? { ...found, caret: el.selectionStart } : null)
  }
  const choices = at ? filterMentions(mentionItemsList, at.query) : []
  const noAgents = Boolean(at) && !mentionItemsList.length && !/\s/.test(at.query) && Boolean(mentions?.invite)
  const picking = Boolean(mentions) && Boolean(at) && !held && closedAt !== at.start && (choices.length > 0 || noAgents)
  const choiceKey = choices.map(item => item.key).join('|')
  useEffect(() => { setActive(nextMention(choices, -1, 1)) }, [choiceKey, at?.start])
  useEffect(() => { if (!at) setClosedAt(null) }, [at])
  const pick = item => {
    if (!at || !item || item.disabled) return
    const next = insertMention(value ?? '', at.start, at.caret, item.name)
    waiting.current = false
    onChange(next.text)
    setAt(null)
    requestAnimationFrame(() => { const el = inputRef.current; el?.focus({ preventScroll: true }); el?.setSelectionRange(next.caret, next.caret) })
  }
  // The picker's keys come before the box's own (Enter sends): true when the picker took the key.
  const mentionKey = event => {
    if (!picking || event.nativeEvent.isComposing) return false
    const { key } = event
    if (key === 'Escape') { event.preventDefault(); event.stopPropagation(); setClosedAt(at.start); return true }
    // No agents yet: Tab goes to the list's "Invite one", the one thing in it.
    if (!choices.length) {
      const invite = key === 'Tab' && !event.shiftKey ? listRef.current?.querySelector('a, button') : null
      if (!invite) return false
      event.preventDefault()
      invite.focus()
      return true
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') { event.preventDefault(); setActive(i => nextMention(choices, i, key === 'ArrowDown' ? 1 : -1)); return true }
    if ((key === 'Enter' && !event.shiftKey) || (key === 'Tab' && !event.shiftKey)) {
      if (active < 0 || !choices[active] || choices[active].disabled) return false
      event.preventDefault()
      pick(choices[active])
      return true
    }
    return false
  }
  const { available: voiceOn, status: voiceStatus } = useVoiceAvailable(voice?.surface ?? null)
  const isShort = useMediaQuery(short.slice('@media '.length))
  const actions = useRef(null)
  const reasonRef = useRef(null)
  const wasHeld = useRef(held)
  // Whether keyboard focus is in the message form. A control removed while focused (Cancel, when
  // the preview arrives) fires no blur, so this still says where the person was.
  const focusInForm = useRef(false)
  // What holds the box changes too (preparing, then a preview to keep, then saving, or a preview
  // the drawing has moved on from); each time, its controls change under the person's focus.
  const holdReason = hold?.reason ?? null
  useEffect(() => {
    const was = wasHeld.current
    wasHeld.current = held
    if (!held) {
      if (was) requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }))
      return undefined
    }
    // The box is off. Someone whose focus was in the message form, on the box or on a control that
    // has just gone or been turned off, lands on the way out instead of on nothing (with no way out
    // to press yet, on the reason). Focus anywhere else is left where it is.
    const frame = requestAnimationFrame(() => {
      const el = document.activeElement
      const lost = !el || el === document.body || !el.isConnected || el.disabled || el === inputRef.current
      if (!focusInForm.current || !lost) return
      const target = actions.current?.querySelector('button:not([disabled])') ?? reasonRef.current
      target?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [held, holdReason, inputRef])
  useEffect(() => {
    if (shareId && takeFocusAfterReload(shareId)) requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }))
  }, [shareId, inputRef])
  // Sent while the conversation is still getting ready (checking what this account can do, the board
  // still saving): it goes as soon as it is ready, never dropped with its words left in the box.
  // Typing again first takes it back; the next Enter sends what is there then (waiting, above).
  useEffect(() => {
    if (!waiting.current || held || !canSubmit) return
    waiting.current = false
    onSubmit()
  }, [canSubmit, held])
  const submit = event => {
    event.preventDefault()
    if (held) return
    if (canSubmit) onSubmit()
    else if (value?.trim()) waiting.current = true
  }
  return <Box component="form" aria-label="Message Slatebox" onSubmit={submit}
    onFocus={() => { focusInForm.current = true }}
    onBlur={event => {
      // Focus lost because its control was turned off or taken away is not the person leaving.
      if (event.relatedTarget === null && (event.target.disabled || !event.target.isConnected)) return
      if (!event.currentTarget.contains(event.relatedTarget)) focusInForm.current = false
    }}>
    {/* Where designs are on, what goes with the box scrolls by itself when there is no room for all of it, so the box and its button
        are never pushed under the edge (a phone's half screen); and it is left out while a phone's keyboard is up. */}
    {(held || prompt || starters || extra || notice || !designHere()) && <Around key={held ? 'held' : submitLabel} held={held}>
    {/* 16px under Keep and Discard: the box's label rises about 9px above its outline and was drawn over them. */}
    {held ? <Box ref={actions} sx={{display:'flex',flexWrap:'wrap',alignItems:'center',columnGap:1,rowGap:.5,mb:2}}>
      {hold.check && <Typography data-preview-check="" role="note" aria-live="polite" variant="body2" sx={{color:theme=>CHECK_INK[theme.palette.mode],flex:'1 1 100%',minWidth:0,overflowWrap:'anywhere'}}>{hold.check}</Typography>}
      <Typography id={reasonId} ref={reasonRef} tabIndex={-1} role="status" variant="body2" sx={{flex:'1 1 100%',fontWeight:600,outline:'none',...(hold.check && {[short]:{flex:'0 1 auto'}})}}>{hold.reason}</Typography>
      {hold.actions}
    </Box> : <Box sx={{[short]:{display:'none'}}}>
      {prompt && <Typography variant="body2" sx={{fontWeight:600}}>{prompt}</Typography>}
      {starters}
    </Box>}
    {/* 12px between what sits above the box ("Add to this slate", the selected object) and the box,
        whose label rises about 8px above it (boards S1). */}
    {extra && <Box data-composer-extra sx={{ mb: 1.5 }}>{extra}</Box>}
    {notice && <Box data-composer-notice="" sx={{ mb: 1.5 }}>{notice}</Box>}
    </Around>}
    <Box ref={boxRef} data-composer-box="">
    <TextField inputRef={inputRef} label="Message Slatebox" multiline minRows={isShort ? 1 : 2} maxRows={6} fullWidth size="small" value={value}
      // On a short screen the box is left out while it is off, so the reason and Keep and Discard fit; under the canvas
      // too when there is something to check.
      sx={held ? {[short]:{display:'none'},...(hold.check && {[under]:{display:'none'}})} : undefined}
      disabled={held} placeholder={placeholder} helperText={held ? undefined : helperText}
      // The label always sits on the outline: a multiline box's label otherwise lies over its placeholder or its text.
      // Its name is "Message Slatebox" whatever the placeholder says (the placeholder changes with the slate).
      slotProps={{ htmlInput: { maxLength, 'aria-label': 'Message Slatebox', 'aria-describedby': held ? reasonId : undefined, enterKeyHint: designHere() ? 'send' : undefined,
        // With the @ picker: the box is a combobox whose list is the agents to mention.
        ...(mentions && { role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': picking && choices.length > 0, 'aria-controls': picking ? listId : undefined,
          'aria-activedescendant': picking && active >= 0 && choices[active] ? `${listId}-${active}` : undefined }) }, inputLabel: { shrink: true } }}
      onChange={event => { waiting.current = false; onChange(event.target.value); readAt(event.target) }}
      onSelect={event => readAt(event.target)}
      onBlur={event => { if (!listRef.current?.contains(event.relatedTarget)) setAt(null) }}
      onKeyDown={event => {
        if (mentionKey(event)) return
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.target.form?.requestSubmit() }
      }} />
    {mentions && <Popper open={picking} anchorEl={boxRef.current} placement="top-start" sx={{ zIndex: 1300, width: boxRef.current?.offsetWidth || undefined }}
      modifiers={[{ name: 'flip', enabled: true }, { name: 'offset', options: { offset: [0, 4] } }]}>
      <div ref={listRef} role="presentation"
        onBlur={event => { if (!listRef.current?.contains(event.relatedTarget) && event.relatedTarget !== inputRef.current) setAt(null) }}
        onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setClosedAt(at?.start ?? null); inputRef.current?.focus() } }}>
        <MentionList id={listId} items={choices} active={active} onPick={pick} onActive={setActive} invite={mentions.invite} />
      </div>
    </Popper>}
    </Box>
    {error && <Typography role="alert" color="error" variant="body2" sx={{mt:.5}}>{error}</Typography>}
    {/* Where designs are on, the button waits with the box, so neither moves. */}
    {(!held || voiceOn || designHere()) && <Box data-composer-send="" sx={{display:'flex',alignItems:'flex-start',justifyContent:'flex-end',gap:1,mt:.5}}>
      {voiceOn && <Box data-composer-voice="" sx={{flex:'1 1 auto',minWidth:0}}>
        <Suspense fallback={null}><VoiceControl surface={voice.surface} shareId={voice.shareId ?? null} run={voice.run} status={voiceStatus} /></Suspense>
      </Box>}
      {(!held || designHere()) && <Button type="submit" variant="contained" size="small" disabled={held || !canSubmit} sx={{flex:'none',...(designHere() && {[under]:{minHeight:44}})}}>{submitLabel}</Button>}
    </Box>}
  </Box>
}

import React, { Suspense, createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import InputBase from '@mui/material/InputBase'
import Paper from '@mui/material/Paper'
import Popper from '@mui/material/Popper'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import CloseIcon from '@mui/icons-material/Close'
import StopIcon from '@mui/icons-material/Stop'
import TuneIcon from '@mui/icons-material/Tune'
import { newestTop } from '../common/newestTurn.mjs'
import { keepWaysInSight } from '../common/waysInSight.mjs'
import { BeforeChange, glide, glideOn, letGo, placesOf } from '../common/glide.mjs'
import { useSetAtom } from 'jotai'
import { conversationArrival, conversationHolds, conversationIntroSlot } from '../jotai/atoms'
import { arrivalShown } from '../../api/common/conversation-toggle.mjs'
import useVoiceAvailable from '../voice/useVoiceAvailable'
import MentionList from './MentionList'
import TooLong from './TooLong'
import ReadableRed from '../common/ReadableRed'
import { tooLongLine } from '../../api/common/words-limit.mjs'
import MessageFiles, { DropHere, Paperclip } from './MessageFiles'
import { notUp, pastedFiles } from './useChatFiles'
import { PANE_WORDS } from '../../api/common/ask-pane.mjs'
import { filterMentions, insertMention, mentionAt, nextMention } from '../../api/common/agent-mention.mjs'
import { designHere } from '../../api/common/design/flag.mjs'
import useKeyboardRoom from '../common/useKeyboardRoom'
import { lazyInside as lazy } from '../common/guarded'

// Talking with the agent (the mic): its own chunk, loaded only where voice is offered.
const VoiceControl = lazy(() => import('../voice/VoiceControl'))
VoiceControl.what = 'Voice'

// A short screen: a phone held sideways, or one with its keyboard up.
const short = '@media (max-height:500px)'
// A small phone upright.
const small = '@media (max-width:479.98px) and (max-height:700px)'
// Under the canvas: a phone, a narrow window.
const under = '@media (max-width:999.98px)'
const wide = '@media (min-width:1000px)'
// The talk keeps this much of the panel whatever stands under it (the tray gives way, and scrolls by itself).
const TALK_MIN = 'min(104px, 16dvh)'
// How much of the screen the panel may take under the canvas: 57% while talking; 38% while a preview is drawn on the
// canvas (`previewRoom`), so what the agent made has room above the sheet (at 390x844 the canvas strip was 243px and a
// big drawing placed below the welcome page was framed behind the sheet; the kc3/kc4 walks, 2026-12-06).
export const UNDER_CANVAS_SHARE = '57dvh'
export const UNDER_CANVAS_PREVIEW_SHARE = '38dvh'
// On a phone the panel has one of two heights, as much as the screen has: 'talk' for all that is said, 'door' with the tray open.
// The canvas keeps 130px whatever is asked, 90px on a small phone.
export const UNDER_CANVAS_ROOM = { door: '576px', talk: '424px' }

/**
 * The ink of what to check on a drawing before it is kept: the theme's warning orange, dark enough on a light panel to be read easily (its own is 3 to 1 on
 * ours). `light` is also the ink on the bar over the canvas, whose ground is light amber in both modes.
 */
export const CHECK_INK = Object.freeze({ light: '#a84300', dark: '#ffa726' })

// Files with the next message take a line of the box, and what is said under it (a refused file) another: under the canvas the panel grows by them.
const TOLD = '&:has([data-composer-said],[data-too-long])'
const MORE = { '--ask-more': '0px', '&:has([data-attached])': { '--ask-more': '48px' }, [TOLD]: { '--ask-more': '28px' }, [`${TOLD}:has([data-attached])`]: { '--ask-more': '76px' } }

// What the panel tells the message box in it: a phone's keyboard is up, so the tray is folded.
const Folded = createContext(false)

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
 * both close it. From top to bottom: the name, the talk (which scrolls), and straight under its last
 * turn the message box (`composer`), with its tray under it. Nothing stands between the talk and the box.
 *
 * `anchor`: a conversation ('bottom') sits on the message box and grows up from it, as chat does,
 * and keeps its newest turn in sight while the person is at the end of it; someone reading further up
 * stays there and gets a "Newest" button (a reply taller than the area opens at the question it answers:
 * common/newestTurn.mjs). What is read from the top (the library) is anchored at the 'top'.
 *
 * The same panel holds other talks with the agent away from a slate (the interview in Profile ›
 * About you): `title` names it, `inline` lays it in the page's column instead of beside a canvas,
 * and `returnFocus` is the control × gives focus back to (the one that opened it). `headingLevel`
 * puts its name under the page's own heading (h3 inside a section); inline, the name can take focus
 * (data-conversation-title), so the talk can be announced the moment it opens.
 * `room`: on a phone, how much of the screen it takes (UNDER_CANVAS_ROOM); absent, the shares above.
 * `onFiles`: takes files dropped on the panel or pasted into it, as the paperclip does.
 */
export default function ConversationPanel({ onClose, children, composer, anchor = 'bottom', title = 'Ask Slatebox', inline = false, returnFocus = '[data-conversation-toggle]', headingLevel = 'h2', previewRoom = false, room = null, onFiles = null }) {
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
  // Where they read: someone who has scrolled up stays there, whatever comes, and "Newest" takes them down; for everybody else what
  // was said last stays in sight as the box, the tray or a phone's keyboard take room (common/waysInSight.mjs).
  const reader = useRef(null), yours = useRef(0), typed = useRef(false)
  const [newer, setNewer] = useState(false)
  const newestNow = () => { const el = history.current; if (el) el.scrollTop = newestTop(el) ?? el.scrollHeight }
  const toNewest = () => (reader.current ? reader.current.place() : newestNow())
  useLayoutEffect(() => {
    const el = history.current
    if (!el || anchor !== 'bottom') return undefined
    // (sized: that height is seen to, so the next letter written does not scroll there again)
    const one = reader.current = keepWaysInSight(el, { toNewest: newestNow, sized: () => { grown.current = el.scrollHeight }, atEnd: () => setNewer(false) })
    return () => { one.stop(); reader.current = null }
  }, [anchor])
  // A card under a reply (the ones to choose from, Undo) comes and grows after the panel is drawn: what was said glides then too.
  // Told of the change itself, before the page is painted; a new size is told after the browser has counted the jump.
  useEffect(() => {
    if (anchor !== 'bottom' || !window.ResizeObserver || !window.MutationObserver) return undefined
    const changed = new window.MutationObserver((changes) => { if (designHere() && changes.some(({ target, type }) => target !== turns.current || type === 'childList')) settle(true) })
    const size = new window.ResizeObserver(() => { if (designHere()) settle(false) })
    changed.observe(turns.current, { childList: true, subtree: true, attributes: true, characterData: true })
    size.observe(history.current)
    return () => { changed.disconnect(); size.disconnect() }
  }, [anchor])
  // On a phone the panel stands on the keyboard while words are typed, with the box and its row in sight.
  const keyboard = useKeyboardRoom(panel, !inline && window.matchMedia?.(under.slice('@media '.length))?.matches === true)
  // In sight: a conversation the slate opened by itself is here now (its button closes it after a moment).
  const setArrival = useSetAtom(conversationArrival)
  // A builder slate's first words (BuildBar) are drawn here, under the heading, rather than over the canvas.
  const setIntroSlot = useSetAtom(conversationIntroSlot)
  useLayoutEffect(() => { setArrival(arrival => arrivalShown(arrival, performance.now())) }, [])
  const follow = () => {
    const el = history.current
    if (!el) return
    if (anchor !== 'bottom') {
      // Read from the top: opened (or switched to) at its top; the next conversation scrolls afresh.
      if (grown.current !== -1) el.scrollTop = 0
      grown.current = -1
      return
    }
    const letter = typed.current
    typed.current = false
    if (el.scrollHeight === grown.current) return
    grown.current = el.scrollHeight
    // the person's own new message always comes into sight
    const mine = el.querySelectorAll('[data-chat-turn=you]').length
    if (mine > yours.current) reader.current?.back()
    yours.current = mine
    // a letter written moves nobody who has scrolled up, however little
    if (letter && reader.current?.reads()) return
    if (reader.current?.away()) { setNewer(true); return }
    setNewer(false)
    toNewest()
  }
  useLayoutEffect(() => {
    gliding.current?.cancel()
    letGo(turns.current)
    follow()
    started(anchor === 'bottom' && designHere() ? glide(turns.current, stood.current) : null)
    stood.current = null
    if (designHere()) settle(false)
  })
  // Closed with ×: focus goes back to the "Ask Slatebox" button that opens it (the header's, or the
  // bar's on a narrow screen), not to the page.
  const close = () => {
    onClose()
    requestAnimationFrame(() => document.querySelector(returnFocus)?.focus())
  }
  // Files dropped anywhere on the panel, or pasted into it, go with the next message.
  const [over, setOver] = useState(false)
  const holdsFiles = (event) => Boolean(onFiles) && [...(event.dataTransfer?.types ?? [])].includes('Files')
  const drops = onFiles ? {
    onDragEnter: (event) => { if (holdsFiles(event)) { event.preventDefault(); setOver(true) } },
    onDragOver: (event) => { if (holdsFiles(event)) { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'copy' } },
    onDragLeave: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOver(false) },
    onDrop: (event) => { setOver(false); if (!holdsFiles(event)) return; event.preventDefault(); event.stopPropagation(); onFiles([...event.dataTransfer.files]) },
    onPaste: (event) => {
      const files = pastedFiles(event)
      if (!files.length) return
      event.preventDefault(); event.stopPropagation(); onFiles(files)
    },
  } : {}
  // In a page's column: as wide as the column, a bordered card of its own height, under nothing.
  const placed = inline ? {zIndex:'auto',width:'100%',height:'min(70dvh, 640px)',maxHeight:'none',border:1,borderColor:'divider',borderRadius:2,[wide]:{width:'100%'}} : {}
  const asked = !previewRoom && UNDER_CANVAS_ROOM[room]
  // (300px holds the head, three lines of the talk with Keep, and the box; text set larger takes more)
  // The canvas keeps 130px over the bar; on a small phone 90px, so that a question and every answer to it are in sight together
  const underHeight = (rest) => `min(calc(max(${asked || (previewRoom ? UNDER_CANVAS_PREVIEW_SHARE : UNDER_CANVAS_SHARE)}, 300px) + max(0px, (1rem - 16px) * 16) + var(--ask-more)), max(130px, calc(100dvh - ${rest} - var(--sb-cookie-room, 0px) + var(--ask-more))))`
  // On a low screen (a phone held sideways) the canvas keeps 60px while they talk, so that a question with its answers, or Build it, is
  // whole; and 100px while it shows a preview, but for what more there is in the box.
  const lowHeight = `min(300px, max(130px, calc(100dvh - ${previewRoom ? '220px + min(40px, var(--ask-more))' : '180px'} - var(--sb-cookie-room, 0px))))`
  return <ReadableRed><Paper ref={panel} component="aside" square={!inline} elevation={inline ? 0 : 3} aria-label={title} data-preview-room={previewRoom ? '' : undefined} onInputCapture={() => { typed.current = true }} {...drops}
    data-over-keyboard={keyboard ? '' : undefined} style={keyboard ? {bottom:keyboard.lift,maxHeight:keyboard.room} : undefined} sx={{position:'relative',zIndex:1200,flexShrink:0,boxSizing:'border-box',
    display:'flex',flexDirection:'column',minHeight:0,width:'auto',borderTop:1,borderColor:'divider',
    ...MORE,
    // Under the canvas, it leaves the canvas at least 130px, 90px on a small phone (after the header, the bar under it and an
    // unanswered cookie notice), so what a preview draws can be seen before it is kept. What it takes is
    // taken whole, so what is in it does not jump as the talk grows.
    [under]:inline ? {} : {height:underHeight('250px'),[small]:{height:underHeight('210px')},[short]:{height:lowHeight}},
    [wide]:{width:344,borderTop:0},...placed}}>
    <Box sx={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:1,flex:'none',px:2.5,pt:1,pb:.5,[wide]:{pt:2.25},[short]:inline ? {} : {position:'absolute',right:0,top:0,zIndex:3,p:.5,pr:1.5}}}>
      <Typography component={headingLevel} variant="h6" tabIndex={inline ? -1 : undefined} data-conversation-title={inline ? '' : undefined} sx={inline ? {outline:'none'} : {[short]:{display:'none'}}}>{title}</Typography>
      <Tooltip title="Close"><IconButton aria-label="Close conversation" onClick={close} sx={{mr:-1}}><CloseIcon /></IconButton></Tooltip>
    </Box>
    {/* Under the canvas the first words give their room to the talk once the person has said something (2026-12-24: on a
        phone they left it 117px). They stay in the Builder sheet. */}
    {/* Beside the canvas they give way to the message box, which ran out under the panel's lower edge in a low window (1024x768
        with the cookie notice up, 2026-12-25): they scroll instead. With the tray open the two share what there is. */}
    <Box ref={setIntroSlot} data-conversation-intro="" sx={{flex:'none',px:2.5,'&:empty':{display:'none'},
      [wide]:{flex:'0 1000 auto',minHeight:0,overflowY:'auto',overscrollBehavior:'contain','&:has(~ * [data-ask-tray])':{flexShrink:1}},
      [under]:{'&:has(~ * [data-conversation-history] [data-chat-turn="you"])':{display:'none'}}}} />
    {/* A column, so a short conversation can sit at its foot (an auto top margin, which never hides what overflows). */}
    <Box sx={{position:'relative',flex:'1 1 0',minHeight:TALK_MIN,display:'flex',flexDirection:'column'}}>
      <Box ref={history} data-conversation-history={anchor} sx={{flex:'1 1 0',minHeight:0,overflowY:'auto',overscrollBehavior:'contain',px:2.5,display:'flex',flexDirection:'column',[short]:inline ? {} : {pr:7}}}>
        <Box ref={turns} sx={{ mt: anchor === 'bottom' ? 'auto' : 0, flex: 'none', minWidth: 0, pb: .5 }}>{designHere() ? <BeforeChange read={() => placesOf(turns.current)} keep={(places) => { stood.current = places }}>{children}</BeforeChange> : children}</Box>
      </Box>
      {newer && anchor === 'bottom' && <Button size="small" variant="contained" disableElevation data-conversation-newest="" startIcon={<ArrowDownwardIcon />}
        onClick={() => { setNewer(false); toNewest() }}
        // over Keep and Discard, which stand at the foot of the talk: it hides neither
        style={{bottom:8 + (history.current?.querySelector('[data-keep-row]')?.parentElement.offsetHeight ?? 0)}}
        sx={{position:'absolute',left:'50%',transform:'translateX(-50%)',zIndex:2}}>Newest</Button>}
    </Box>
    {/* The box is never pushed out: the talk gives way first, then the tray, which scrolls by itself. Where the box alone is taller
        than what is left (a phone held sideways, very large text) this part scrolls. */}
    {composer && <Folded.Provider value={Boolean(keyboard)}><Box data-conversation-composer="" sx={{flex:'0 1 auto',minHeight:0,overflowY:'auto',overscrollBehavior:'contain',display:'flex',flexDirection:'column',
      px:1.5,pt:.5,pb:'max(12px, env(safe-area-inset-bottom))',[short]:{pb:'max(8px, env(safe-area-inset-bottom))'}}}>{composer}</Box></Folded.Provider>}
    {over && <DropHere sx={{inset:8,p:2,borderRadius:3}} />}
  </Paper></ReadableRed>
}

/**
 * The message box: one rounded card with everything about the NEXT message in it, and what may be picked in a tray under it.
 * `chips` (who the reply is to, what is selected) and `files` stand in the card, over the words. In its row: the paperclip
 * (`files`, useChatFiles), Tools (`tray`), the mic, Stop (`onStop`, while something is made) and Send.
 *
 * A person can always write. While the conversation cannot take a message yet (`canSubmit` false, or `hold`), what is sent
 * waits in the box and goes the moment it can; typing again first takes it back.
 *
 * `tray` { open, onToggle(open), children, data? }: the Tools button and what it shows, straight after the box in the page's
 * order. While a phone's keyboard is up it is folded: the two take turns, and the choice does not change by it.
 *
 * `ready`: it may be sent with nothing written (an answer picked, a file that is enough).
 *
 * Under the card: `error` (read out at once), else `notice` or `hold.reason` (politely), then `after` (a talk with no tray: its own few buttons).
 *
 * `voice` { surface, shareId?, run }: the mic, so the person can talk with the agent instead of
 * typing (voice.chat on a slate or board, voice.interview in About you). Shown only to people with
 * an account where voice is on and set up (useVoiceAvailable). What the agent asks Slatebox to do
 * goes through `run({ text, confirm })`, the surface's own submit (Preview and Keep as when typed),
 * and what it answers is what the agent says. While it is on, its bar takes a row of its own.
 *
 * `mentions` { items, invite }: the @ picker, only where the conversation routes "@name" (Ask
 * Slatebox on a drawing slate). Typing "@" lists `items` (agent-mention.mjs mentionItems) whose names
 * start with what follows it; the arrows move, Enter or Tab puts "@Name " in the box (never sends),
 * Escape closes the list (not the panel). With no agents at all it says how to invite one (`invite`).
 */
export function ConversationComposer({ shareId, inputRef, value, onChange, onSubmit, hold = null, canSubmit, onStop = null, sendLabel = 'Send',
  ready = false, placeholder, maxLength, error, onKeyFirst = null, notice = null, after = null, chips = null, files = null, tray = null, arrived = null, mentions = null, voice = null }) {
  const reasonId = useId(), longId = useId()
  const held = Boolean(hold)
  // More words than one message holds: all of them stay in the box, it says how many are too many, and nothing is sent.
  const tooLong = tooLongLine(value, maxLength)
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
  const picking = Boolean(mentions) && Boolean(at) && closedAt !== at.start && (choices.length > 0 || noAgents)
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
  const isShort = useMediaQuery(short.slice('@media '.length)), isUnder = useMediaQuery(under.slice('@media '.length))
  const folded = useContext(Folded), trayId = useId()
  const open = Boolean(tray?.open) && !folded
  const toggleTray = () => {
    // (the keyboard goes first: the tray stands in its place)
    if (folded) inputRef.current?.blur()
    tray.onToggle(!open)
  }
  useEffect(() => {
    if (shareId && takeFocusAfterReload(shareId)) requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }))
  }, [shareId, inputRef])
  // Words that came with the link stand in the box, to be read from their beginning and sent with one press (arrived: told of the press, and of a field that was emptied).
  useEffect(() => {
    if (arrived) requestAnimationFrame(() => { const box = inputRef.current; box?.focus({ preventScroll: true }); box?.setSelectionRange(0, 0); if (box) box.scrollTop = 0 })
  }, [Boolean(arrived)])
  // Sent while the conversation is still getting ready (checking what this account can do, the board
  // still saving): it goes as soon as it is ready, never dropped with its words left in the box.
  // Typing again first takes it back; the next Enter sends what is there then (waiting, above).
  useEffect(() => {
    if (!waiting.current || held || !canSubmit || tooLong) return
    waiting.current = false
    onSubmit()
  }, [canSubmit, held])
  const filled = ready || Boolean(value?.trim()) || Boolean(files?.items.length)
  // What would be lost if the panel were gone: the slate keeps it, out of sight, when it is closed (pages/Canvas.jsx).
  const setHolds = useSetAtom(conversationHolds), holds = Boolean(shareId) && (filled || Boolean(onStop))
  useEffect(() => { if (shareId) setHolds(holds) }, [holds, shareId])
  useEffect(() => () => { if (shareId) setHolds(false) }, [shareId])
  // A file that did not go up belongs to the message: it is never sent without it. Said when they try.
  const failed = notUp(files?.items), [stuck, setStuck] = useState(false)
  useEffect(() => { if (!failed) setStuck(false) }, [failed])
  const submit = event => {
    event.preventDefault()
    if (tooLong) return
    if (failed) { setStuck(true); return }
    if (filled) arrived?.()
    if (!held && canSubmit) onSubmit()
    else if (filled) waiting.current = true
  }
  const [online, setOnline] = useState(() => globalThis.navigator?.onLine !== false)
  useEffect(() => {
    const told = () => setOnline(navigator.onLine !== false)
    window.addEventListener('online', told); window.addEventListener('offline', told)
    return () => { window.removeEventListener('online', told); window.removeEventListener('offline', told) }
  }, [])
  const said = !online ? OFFLINE : hold?.reason ?? null
  return <Box component="form" aria-label="Message Slatebox" onSubmit={submit} sx={{display:'flex',flexDirection:'column',flex:'0 1 auto',minHeight:0,'& > *':{flex:'none'}}}>
    <Box ref={boxRef} data-message-box="" sx={{border:1,borderColor:'divider',borderRadius:'18px',bgcolor:'background.paper',p:1,boxSizing:'border-box',
      // a phone held sideways, or its keyboard up: the words and the keys share one line
      [short]:{display:'flex',flexWrap:'wrap',alignItems:'center',p:.5,'& > [data-composer-chips]':{flex:'1 1 100%'},'& > .MuiInputBase-root':{flex:'1 1 180px',width:'auto'},'& > [data-composer-row]':{flex:'0 1 auto',mt:0}},
      '&:focus-within':{borderColor:'primary.main',boxShadow:theme=>`0 0 0 1px ${theme.palette.primary.main}`}}}>
      {(chips || files?.items.length > 0) && <Box role="list" aria-label="Goes with your message" data-composer-chips="" sx={{display:'flex',flexWrap:'wrap',gap:.75,mb:.75,maxHeight:136,overflowY:'auto',
        [under]:{flexWrap:'nowrap',overflowX:'auto',overflowY:'hidden','& > *':{flex:'none',maxWidth:'84%'}}}}>
        {React.Children.toArray(chips).map((chip, index) => <Box role="listitem" key={chip.key ?? index} sx={{minWidth:0,maxWidth:'100%'}}>{chip}</Box>)}
        {files?.items.length > 0 && <MessageFiles files={files} inputRef={inputRef} onWords={words => onChange([(value ?? '').trim(), words].filter(Boolean).join('\n\n'))} />}
      </Box>}
      <InputBase inputRef={inputRef} multiline fullWidth minRows={isShort || isUnder ? 1 : 2} maxRows={isShort ? 2 : 6} value={value} placeholder={placeholder}
        // 16px: an iPhone does not zoom into it
        sx={{px:.75,py:.25,fontSize:'1rem',lineHeight:1.45,'& textarea::placeholder':{color:'text.secondary',opacity:1}}}
        // Its name is "Message Slatebox" whatever the placeholder says (the placeholder changes with the slate).
        inputProps={{ 'aria-label': 'Message Slatebox', 'aria-invalid': tooLong ? true : undefined, 'aria-describedby': tooLong ? longId : said || notice ? reasonId : undefined, enterKeyHint: 'send',
          // With the @ picker: the box is a combobox whose list is the agents to mention.
          ...(mentions && { role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': picking && choices.length > 0, 'aria-controls': picking ? listId : undefined,
            'aria-activedescendant': picking && active >= 0 && choices[active] ? `${listId}-${active}` : undefined }) }}
        onChange={event => { waiting.current = false; if (!event.target.value.trim()) arrived?.(); onChange(event.target.value); readAt(event.target) }}
        onSelect={event => readAt(event.target)}
        onBlur={event => { if (!listRef.current?.contains(event.relatedTarget)) setAt(null) }}
        onKeyDown={event => {
          // a key the page takes before the box (Undo and Redo on the canvas right after a Keep: undo-after-keep.mjs)
          if (onKeyFirst?.(event)) { event.preventDefault(); return }
          if (mentionKey(event)) return
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.target.form?.requestSubmit() }
        }} />
      <Box data-composer-row="" sx={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:.25,mt:.25,
        // while voice is on (or has something to say) it has a row of its own, over the rest
        '& > [data-composer-voice]:has([data-voice-bar],[data-voice-note],[data-voice-closed],[data-voice-error],[data-voice-carry],[data-voice] > :nth-of-type(3))':{order:-1,flex:'1 1 100%'}}}>
        {files && <Paperclip files={files} sx={key} />}
        {tray && <Button size="small" startIcon={<TuneIcon />} aria-expanded={open} aria-controls={open ? trayId : undefined} data-ask-tools="" onClick={toggleTray}
          sx={{minHeight:36,px:1.25,color:'text.primary',fontWeight:600,...(open && {bgcolor:'shell.selected',color:'shell.selectedInk','&:hover':{bgcolor:'shell.selected'}}),[under]:{minHeight:44}}}>Tools</Button>}
        <Box sx={{flex:'1 1 0'}} />
        {voiceOn && <Box data-composer-voice="" sx={{flex:'0 1 auto',minWidth:0}}>
          <Suspense fallback={null}><VoiceControl surface={voice.surface} shareId={voice.shareId ?? null} run={voice.run} status={voiceStatus} /></Suspense>
        </Box>}
        {onStop && <Tooltip title="Stop"><IconButton aria-label="Stop" data-ask-stop="" onClick={onStop} sx={{...key,color:'text.primary',border:1,borderColor:'divider'}}><StopIcon sx={{fontSize:20}} /></IconButton></Tooltip>}
        {/* while something is made and nothing is written, Stop has the place */}
        {(!onStop || filled) && <Tooltip title={sendLabel}><span><IconButton type="submit" aria-label={sendLabel} data-ask-send="" disabled={!filled || !online || Boolean(tooLong)}
          sx={{...key,ml:.5,bgcolor:'primary.main',color:'primary.contrastText','&:hover':{bgcolor:'primary.dark'},'&.Mui-disabled':{bgcolor:'action.disabledBackground'}}}><ArrowUpwardIcon sx={{fontSize:20}} /></IconButton></span></Tooltip>}
      </Box>
    </Box>
    {mentions && <Popper open={picking} anchorEl={boxRef.current} placement="top-start" sx={{ zIndex: 1300, width: boxRef.current?.offsetWidth || undefined }}
      modifiers={[{ name: 'flip', enabled: true }, { name: 'offset', options: { offset: [0, 4] } }]}>
      <div ref={listRef} role="presentation"
        onBlur={event => { if (!listRef.current?.contains(event.relatedTarget) && event.relatedTarget !== inputRef.current) setAt(null) }}
        onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setClosedAt(at?.start ?? null); inputRef.current?.focus() } }}>
        <MentionList id={listId} items={choices} active={active} onPick={pick} onActive={setActive} invite={mentions.invite} />
      </div>
    </Popper>}
    <TooLong id={longId} line={tooLong} />
    {(error || files?.error || stuck) && <Typography role="alert" variant="body2" data-composer-said="" sx={{mt:.75,mx:1,color:'error.main'}}>{stuck && failed ? PANE_WORDS.fileFirst(failed) : error || files?.error}</Typography>}
    {(said || notice) && <Box id={reasonId} data-composer-notice="" role={said ? 'status' : undefined} sx={{mt:.75,mx:1,typography:'body2',color:'text.secondary'}}>{said || notice}</Box>}
    {after && <Box data-composer-after="" sx={{mt:.75,mx:.5}}>{after}</Box>}
    {tray && open && <Box id={trayId} role="region" aria-label="Tools" data-ask-tray="" tabIndex={-1}
      onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); tray.onToggle(false); event.currentTarget.parentElement?.querySelector('[data-ask-tools]')?.focus() } }}
      sx={{'&&':{flex:'0 1 auto'},minHeight:88,overflowY:'auto',overscrollBehavior:'contain',px:1,pt:1.5,pb:.5,outline:'none'}}>{tray.children}</Box>}
  </Box>
}

// A round key of the box's row: a finger's size on a phone.
const key = { width: 36, height: 36, flex: 'none', color: 'text.primary', [under]: { width: 44, height: 44 } }
export const OFFLINE = 'You’re offline. Your words stay here, and you can send them when you’re back.'

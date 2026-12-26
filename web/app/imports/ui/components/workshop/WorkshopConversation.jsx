import React, { Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import PreviewBar, { previewBarReason } from './PreviewBar'
import useDraftWait from '../useDraftWait'
import { draftWaitWords } from '../../../api/common/chat-words.mjs'
import { moverName } from '../../../api/common/mover-name.mjs'
import { undoWordsHere } from '../../../api/common/undo-redo-keys.mjs'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import Close from '@mui/icons-material/Close'
import { workshopPresentationLanes } from 'slateboxjs/workshops/model'
import ConversationPanel, { ConversationComposer } from '../ConversationPanel'
import { markOwnBrief } from '../../../api/common/from-our-pages.mjs'
import { proposeLaneReply } from '../../../api/common/lane-conversation.mjs'
import { proposeDirectMapEdit } from '../../../api/common/map-direct-edits.mjs'
import { workshopStarters } from '../../../api/common/workshop-starters.mjs'
import { firstRunGreeting, firstRunStarters } from '../../../api/common/first-slate-starters.mjs'
import { asksWhatElse, boardSuggestions, editingLabel, focusContext, focusPlaceholder } from '../../../api/common/board-focus.mjs'
import PayNotice, { isCreditRefusal } from '../PayNotice'
import GuestSaveTurn, { useRerunWhenSaved } from '../GuestSaveTurn'
import BeforeAfter from '../BeforeAfter'
import { besideWhat, hasBefore } from '../../common/beforeAfter.mjs'
import { TOLD } from '../design/tellChat.mjs'
import { isGuestRefusal } from '../../../api/common/guest-save.mjs'
import { isAgentLimitRefusal } from '../../../api/billing/next-step.mjs'
import { nativeRequestKind } from '../../../api/common/native-canvas-conversation.mjs'
import { asksForDrawingKind, asksForSlateDrawing, slateAskAfterRefusal, unaskedRename } from '../../../api/common/slate-ask.mjs'
import { asksReshape } from '../../../api/common/board-reshape.mjs'
import AddStrip, { AddShort } from '../library/AddStrip'
import ChatTurn, { ChatThinking } from '../ChatTurn'
import { drawingReadHere, mayBeDrawingHere } from '../../../api/common/drawings-here.mjs'
import { REDRAWING_WORDS } from '../../../api/common/chat-words.mjs'
import { loadLibrary } from '../library/libraryBus'
import { pickBoard, whichBoard } from '../../../api/common/board-pick.mjs'
import { MAX_BOARDS } from '../../../api/common/slate-boards.mjs'
import BoardRules from './BoardRules'
import { KEEP_GONE, NOTHING_MADE, drawingHeading, previewCheck, previewIsEmpty, previewKeepSentence } from '../../../api/common/conversation-preview.mjs'
import held from '../../../api/common/design/held.mjs'
import { NO_TALK } from '../../../api/common/design/no-talk.mjs'
import SignInToAsk from '../SignInToAsk'
import { buttonsInSight } from '../../common/newestTurn.mjs'
import { takeAskDraft } from '../../../api/client/ask-draft.mjs'
import { proposalWords, settlePreviewTurns } from '../../../api/common/preview-words.mjs'
import { ANSWER, previewAnswer, replyAnswer } from '../../../api/common/voice-answers.mjs'
import { reloadPage } from '../../voice/voiceReload'
import useAgentLeft from '../billing/useAgentLeft'
import { exampleFailed, examplePreview } from '../AgentStarters'
import { STARTER_COPY, applyExampleFallback, changeRetryRequest, runExample, wordsOnlyChange } from '../../../api/common/agent-starters.mjs'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import { agentStarterRun, askableAgentsAtom, exampleDecision, feedbackOpenAtom, openChatWithAtom } from '../../jotai/atoms'
import { agentChatReply, agentErrorReply, agentHeard, agentOfTurn, mentionItems, routeMessage } from '../../../api/common/agent-mention.mjs'
import { FEEDBACK_WORDS, KINDS as FEEDBACK_KINDS, feedbackDraft, isFeedbackRequest } from '../../../api/common/feedback.mjs'
import FeedbackChatCard from '../feedback/FeedbackChatCard'
import { markAgentKept } from '../GuestSaveNudge'
// Connect, import, export or download, share, present, rooms, Live, votes and the rest Ask Slatebox knows: the same
// router and cards as the slate's own Ask Slatebox, read before any board edit or drawing (chat-intents/route.mjs).
import { createIntentRouter } from '../../../api/client/chatIntentRoute'
import { storedRouted } from '../../../api/common/chat-intents/route.mjs'
import { slateAgentsForIntents, storedIntent } from '../../../api/common/chat-intents/index.mjs'
import { facilitationContext } from '../../../api/client/chatFacilitation.js'
import RoutedIntentCard, { useCardHost } from '../chat-cards/RoutedIntentCard.jsx'
import { revealSuggestion } from '../AgentPresenceListener'
import { focusChatBox } from '../presence/agentDetailsFocus.mjs'
import { lazyInside as lazy } from '../../common/guarded'
import { plainColor } from '../../../api/common/svg-values.mjs'
import { firstHearing } from '../../../api/common/workshop-notice.mjs'
import { HISTORY_KEPT_HERE } from '../../../api/common/clear-browser-storage.mjs'

const LibraryView = lazy(loadLibrary)
LibraryView.what = 'The library'
// A described drawing's takes to choose from, under its preview.
const DrawingPicks = lazy(() => import('../shapes/DrawingPicks.jsx'))
DrawingPicks.what = 'The other drawings'
const DrawingWait = lazy(() => import('../shapes/DrawingWait.jsx'))
DrawingWait.what = 'The drawing on its way'
const LibraryCards = lazy(() => loadLibrary().then(m => ({ default: m.LibraryCards })))
LibraryCards.what = 'The library'
const BoardMoves = lazy(() => loadLibrary().then(m => ({ default: m.BoardMoves })))
BoardMoves.what = "The board's moves"
const libraryModule = () => import('../../../api/common/library.mjs')
// On a phone the composer gives the conversation room once it has turns: the prompt line goes.
/** Whether the newest turn carries buttons of its own to answer (the refusal's ways on, looks to choose from, which board). */
const ownButtons = (turn, payRefusal) => Boolean(turn?.role === 'assistant' && ((turn.pay && payRefusal) || turn.choices?.length || turn.boards?.length))
const isPhone = () => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 600px)').matches
// "Add a retro" typed on a slate that holds 8 boards (the most for now): the same question the Add buttons ask.
// Designs beside the board (design/useDesignTalk.jsx, design/beside-board.mjs), handed in where the studio is on.
const NO_ASK = Object.freeze({ useDesignTalk: () => NO_TALK, besideBoard: () => null })
/** What a design's answer is, as this conversation's turn: its cards stand under it (design), or an action's card does (routed). */
const designTurn = (id, { reply, attach, failed }) => ({ role: 'assistant', id, content: reply || '', ...(attach?.type === 'design' ? { design: true } : attach ? { routed: attach } : {}), ...(failed && { retry: true }) })
const newSlateTurnOf = (lib, id, said) => ({ ...lib.newSlateTurn(lib.catalogEntry(id)), opens: said })
// A library entry on a slate that holds 8 boards opens on a new slate, with its add message as the
// new slate's opening message. Below that it is added beside the boards here (boards S4a).
// Beside Keep changes: the agent's own example is asked about as theirs to keep (growth tick 25); any other preview holds the box.
// The board's ready-made example (growth tick 60) is asked about as that, never as one the agent made.
const exampleKeepAsk = fallback => (fallback ? STARTER_COPY.fallbackKeep : STARTER_COPY.autoKeep)
const keepAsk = (example, fallback = false) => (example ? exampleKeepAsk(fallback) : 'Keep or discard the preview to write again.')
// The request a drawing answered, as a turn: the agent's own when it was its example (growth tick 26).
const drawingAsk = drawing => ({ role: 'user', content: drawing.message, ...(drawing.example && { example: true }) })
// The app's own "start this as a new slate": a same-origin navigation, so there is no trusted referrer. Mark the exact
// words (trimmed, as readCreationBrief will hand them to OpenBriefTalk) so they run at once this once; OpenBriefTalk
// reads and removes the mark. Any other #brief load still waits.
const onNewSlate = say => { markOwnBrief(String(say).trim()); window.location.assign('/new#' + new URLSearchParams({ brief: say }).toString()) }

// A slate that was a drawing before it gained its workshop has one conversation: the turns kept
// while it was only a drawing come first.
function loadHistory(key, drawingKey, keep) {
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(saved)) return keep(saved.filter(turn => turn && ['user', 'assistant'].includes(turn.role) && typeof turn.content === 'string'))
    const drawn = JSON.parse(localStorage.getItem(drawingKey))
    if (Array.isArray(drawn)) return keep(drawn.filter(turn => typeof turn?.message === 'string' && typeof turn?.reply === 'string')
      .flatMap(turn => [{ role: 'user', content: turn.message }, { role: 'assistant', content: turn.reply }]))
  } catch { /* Local storage is optional. */ }
  return []
}

/**
 * The slate's conversation when the slate carries a workshop: the same panel, message box and
 * starters as on any slate. A message is a sentence about the lanes and cards that are there
 * (“Move Third $200 to Customer calls”). It becomes a proposal, read here or by Canvas AI on the
 * server; the canvas shows it, and it is saved only when the person keeps it, on the revision it
 * was proposed for. Anything else (notes for the slate, steps to draw, a question) goes to the
 * slate's own conversation, the one a slate without a workshop has, with the selection as context:
 * the starters for a selection are shortcuts, never the limit of what may be typed.
 *
 * A slate holds up to 8 boards (boards S4a). `boards` are all of them, `board` the one the page speaks
 * for (in focus, with a preview, with something selected, or the first). Each message goes to one board:
 * the one in focus, the one with the selection, one the message names, or the only one; otherwise the chat
 * asks "Which board, Retro or Sprint?" with a chip per board (board-pick.mjs). A library entry is added
 * beside the boards, previewed first, then kept (the page draws it live).
 */
// `firstRun`: the slate's options.firstRun (the first run made it): its planned starters until the first message.
// `creationBrief`: the words a slate was made from ("You asked for: …").
// `canvasBar`: while the conversation is out of sight (closed with a preview waiting, or covered by the settings), the
// element over the canvas where the preview's own Keep and Discard are drawn (PreviewBar); `onOpen` brings it back.
export default function WorkshopConversation({ board: shown, boards: all, onChangeBoard, onKept, onKeeping = null, shareId, onClose, onPreview, onStay = null, readNodes, library = null, firstRun = null, creationBrief = null,
  canvasBar = null, onOpen = null, selection: pressedOn = null, slateNow = null, readFrame = null }) {
  const { useDesignTalk, besideBoard } = held.ask ?? NO_ASK
  const talked = useRef(false)
  const boards = all?.length ? all : [shown]
  // The board a person picked for a message ("Which board?"), until another is focused or selected.
  const [picked, setPicked] = useState(null)
  const board = boards.find(item => item.preview) ?? boards.find(item => item.focus) ?? boards.find(item => item.selection)
    ?? boards.find(item => item.boardId === picked) ?? shown
  const { model, revision, preview, setPreview, selection, save, toCanvas, reshape: saveReshape } = board
  const full = boards.length >= MAX_BOARDS
  const map = Boolean(model.lanes[0].station)
  const storageKey = (map ? 'slatebox-map-studio:' : 'slatebox-workshop-studio:') + Meteor.userId() + ':' + shareId
  const keep = turns => turns.slice(map ? -8 : -10).map(({ role, content, catalog, opens, adds, boards: asked, again, choices, pay, feedback, example, routed, pendingPreview, kept, agent, id, design: ofDesign, retry, signIn }) => ({ role, content: content.slice(0, map ? 800 : 1000),
    // A reply about a design: its own cards stand under it, found by its id; Try again, and Sign in, under the newest reply.
    ...(typeof id === 'string' && { id: id.slice(0, 40) }), ...(ofDesign === true && { design: true }), ...(retry === true && { retry: true }), ...(signIn === true && { signIn: true }),
    // An invited agent's answer: its turn carries its name and colour, as on a plain slate's Ask Slatebox (agentOfTurn).
    ...(role === 'assistant' && agentOfTurn(agent) && { agent: agentOfTurn(agent) }),
    // The turn of a preview waiting for Keep: Keep says it in the past tense (`kept`), Discard marks it (preview-words.mjs).
    ...(role === 'assistant' && pendingPreview === true && { pendingPreview: true, ...(typeof kept === 'string' && { kept: kept.slice(0, 1000) }) }),
    // A routed action's card (Connect, Download, Share, a vote…), until it settles into its words.
    ...(role === 'assistant' && storedRouted(routed, storedIntent) && { routed: storedRouted(routed, storedIntent) }),
    // The request the agent sent by itself (its example on a guest's first library board): shown as the agent's, not theirs.
    ...(role === 'user' && example === true && { example: true }),
    // Feedback said here: its card (Send, Edit, Dismiss, No, do it on the slate) until the person picks one.
    ...(typeof feedback?.again === 'string' && typeof feedback.draft?.text === 'string' && { feedback: { again: feedback.again.slice(0, 1000),
      draft: { text: feedback.draft.text.slice(0, 4000), kind: FEEDBACK_KINDS.includes(feedback.draft.kind) ? feedback.draft.kind : null } } }),
    // The meter's refusal: the turn that carries Pro and a balance (only while that refusal is the page's).
    ...(pay === true && { pay: true }),
    // A look to choose from ("Stronger borders", "Bolder headers", "Both"), each a sentence the chat reads as it is.
    ...(Array.isArray(choices) && { choices: choices.filter(item => typeof item?.label === 'string' && typeof item?.say === 'string').slice(0, 3)
      .map(item => ({ label: item.label.slice(0, 40), say: item.say.slice(0, 200) })) }),
    ...(Array.isArray(catalog) && { catalog: catalog.filter(id => typeof id === 'string').slice(0, 10) }), ...(typeof opens === 'string' && { opens: opens.slice(0, 200) }),
    ...(typeof adds === 'string' && { adds: adds.slice(0, 200) }),
    ...(Array.isArray(asked) && typeof again === 'string' && { boards: asked.filter(item => typeof item?.id === 'string').slice(0, 8)
      .map(item => ({ id: item.id, title: String(item.title ?? '').slice(0, 120) })), again: again.slice(0, 1000) }) }))
  // What Canvas AI is sent: the words of each turn only.
  // An agent's answer is heard as who was asked (agentHeard), never as Slatebox's own words.
  const spoken = turns => turns.map(turn => ({ role: turn.role, content: agentHeard(turn) }))
  // A preview does not outlive the page: a turn still waiting for Keep when it was left was never kept.
  const [history, setHistory] = useState(() => loadHistory(storageKey, 'slatebox:native-chat:' + Meteor.userId() + ':' + shareId, turns => keep(settlePreviewTurns(turns, 'discarded'))))
  const [request, setRequest] = useState(() => takeAskDraft(shareId))
  // Feedback said here ("feedback: …", "I wish Slatebox could …") is answered with a card to send, never an agent call.
  const openFeedback = useSetAtom(feedbackOpenAtom)
  const [access, setAccess] = useState(null)
  const [error, setError] = useState('')
  // Few of today's free agent requests left (or none): said under the conversation after the agent answers.
  const [agentLeft, checkAgentLeft] = useAgentLeft()
  const askedAgent = useRef(false)
  const viaAgent = (call) => { askedAgent.current = true; return call }
  const [busy, setBusy] = useState(false)
  // A drawing proposal from the slate's own conversation: notes or steps to add beside the workshop.
  const [drawing, setDrawing] = useState(null)
  // The drawing whose next take or change is being made (DrawingPicks): Keep waits for it.
  const [redrawingId, setRedrawingId] = useState(null)
  const redrawing = Boolean(drawing) && redrawingId === drawing.id
  // Drafting this request is past this month's included amount (or needs Slatebox Pro); the notice offers the way on.
  // A refusal the pay sheet answers (Get Pro, top up…), with the message it refused, to send again after.
  const [payRefusal, setPayRefusal] = useState(null)
  // A guest's refused request (kept as payRefusal, error 'guest') runs again, once, as soon as they save their work.
  useRerunWhenSaved(isGuestRefusal(payRefusal) ? payRefusal : null, pending => submit(pending.message))
  // The library view in place of the conversation, and "What can this do?" for this board.
  const [view, setView] = useState(null)
  const [moves, setMoves] = useState(null)
  // The board's sentences about its rules and its business fields (board-chat, with the rulebook) load
  // when a message is first sent on a board that takes them, never for a decision path. If they can't
  // load, the message goes on as before and the chat says rule sentences are not available.
  const grammar = useRef(null)
  const loadGrammar = () => {
    if (map) return Promise.resolve(false)
    grammar.current ??= Promise.all([import('slateboxjs/workshops/behaviour'), import('../../../api/common/board-chat.mjs')]).then(() => true, err => {
      console.warn('The board\'s sentences could not be loaded.', err)
      grammar.current = null
      return false
    })
    return grammar.current
  }
  const actor = { by: board.nameHere ?? moverName(Meteor.user()) }
  // The one chat-intent order (chat-intents/route.mjs) and the card host its share and present cards run in.
  const intentRouter = useRef(null)
  intentRouter.current ??= createIntentRouter({ shareId })
  const cardHost = useCardHost(shareId)
  // Whether this board's own sentences read the words (its lanes, cards, rules, grid lines, colors), with no AI call.
  const boardReads = words => {
    try { (map ? proposeDirectMapEdit(model, words, context ?? undefined) : proposeLaneReply(model, words, context, actor)); return true } catch { return false }
  }
  const routedContext = typed => facilitationContext({ shareId, board: null, readNodes, readSelection: null, typed })
  // A routed card settled or pressed: its words replace the turn's, and its next card (if any) stays.
  const settleRouted = (index, { reply, attach, failed }) => setHistory(prev => keep(prev.map((turn, i) => (i === index
    ? { role: 'assistant', content: typeof reply === 'string' && reply ? reply : turn.content, ...(attach && { routed: attach }), ...(failed && { failed: true }) } : turn))))
  const running = useRef(false)
  const asked = useRef(0)
  // The example the agent runs by itself on a guest's first library board (AgentStarters): { text, kind } until its answer.
  const starterAsk = useRef(null)
  const mounted = useRef(false)
  const input = useRef(null)
  // Invited agents on this slate (enterprise; none where it is locked): "@name …" and its chip's "Ask in chat" ask one
  // here too, as on a plain slate's Ask Slatebox (r2w2-1213: on a board slate Ask in chat did nothing and "@name" went to
  // the board). Who the conversation is with lasts this visit only.
  const agents = useAtomValue(askableAgentsAtom)
  const [replyingTo, setReplyingToState] = useState(null)
  const setReplyingTo = agentId => setReplyingToState(agentId || null)
  const replying = replyingTo ? agents.find(a => a.agentId === replyingTo && a.canAsk) ?? null : null
  // The invited agent being asked now ({ name, color }): the wait is its turn, not Slatebox's thinking dots.
  const [askingAgent, setAskingAgent] = useState(null)
  const mentionList = mentionItems(agents, { replyingTo: replying?.agentId ?? null })
  const [chatWith, setChatWith] = useAtom(openChatWithAtom)
  useEffect(() => {
    if (!chatWith?.agentId) return
    setReplyingTo(chatWith.agentId)
    setChatWith(null)
    // the box takes focus and keeps it while the agent's details close: once their popover has gone, never a gap on the
    // page body (focusChatBox; r2w3-1213 walk B: body from ~180 to ~600 ms with the old 600 ms retry)
    // (kept in a ref and stopped only on unmount: setChatWith(null) above re-runs this effect at once, and a cleanup here
    // would stop it 7 ms after it started; r2w2-1213 re-walk)
    requestAnimationFrame(() => { holdFocus.current?.(); holdFocus.current = focusChatBox(() => input.current) })
  }, [chatWith?.nonce]) // eslint-disable-line react-hooks/exhaustive-deps
  const holdFocus = useRef(null)
  useEffect(() => () => holdFocus.current?.(), [])
  const locked = board.saving
  const stale = Boolean(preview && preview.revision !== revision)
  // A drawing proposal is made against the slate's notes as they were when it was asked for. Once
  // they have moved on (a card traded onto the canvas, a note moved, renamed or deleted, here or by
  // a teammate) Keep would be refused, so it is not offered, and the preview leaves the canvas.
  const [drawingStale, setDrawingStale] = useState(false)
  // While a Keep is saved, what it adds may reach this page before its answer does: that is no one else's change.
  const keepingDrawing = useRef(false)
  useEffect(() => {
    setDrawingStale(false)
    if (!drawing || !readNodes || drawing.before === undefined) return undefined
    const check = () => { try { if (!keepingDrawing.current && readNodes() !== drawing.before) setDrawingStale(true) } catch { /* The slate is still loading. */ } }
    check()
    const timer = setInterval(check, 600)
    return () => clearInterval(timer)
  }, [drawing])
  // Designs beside the board, as on a slate of plain notes: what is selected, what a sentence does to it, the cards under its
  // reply. A page is spoken about without being pressed only while the talk is about designs: else the board is.
  const talkingDesign = Boolean(history.findLast(turn => turn.role === 'assistant')?.design)
  const design = useDesignTalk({ onAgent: message => askDesign(message, 'talk', content => ({ role: 'user', content }), 0, true), shareId, slateNow, readNodes, selection: pressedOn, readFrame, busy, onKeeping, onStay: () => onStay?.(), onKeep: kept => onKept?.(kept),
    nearby: talkingDesign && !board.focus && !board.selection,
    onTurn: (id, said) => setHistory(prev => keep(prev.map(turn => (turn.role === 'assistant' && turn.id === id ? { ...turn, retry: false, content: said.reply || turn.content, ...(said.attach?.type === 'design' && { design: true, routed: null }) } : turn)))) })
  // A drawing proposal is drawn on the canvas while it waits for Keep or Discard.
  useEffect(() => { onPreview?.(drawing?.canvas && !drawingStale ? { canvas: drawing.canvas } : design.canvas ? { canvas: design.canvas } : null) }, [drawing, drawingStale, design.canvas])
  useEffect(() => () => onPreview?.(null), [])

  useEffect(() => {
    mounted.current = true
    Meteor.callAsync('workshops.account').then(result => {
      if (mounted.current) setAccess(Boolean(result.canGenerate))
    }).catch(() => {
      if (!mounted.current) return
      setAccess(false)
      setError('Canvas AI could not be reached. You can still describe a change and preview it.')
    })
    return () => { mounted.current = false }
  }, [map])
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(history)) } catch { /* Private browsing can block storage. */ }
  }, [history, storageKey])

  const selected = selection && (selection.kind === 'lane' ? model.lanes : model.cards).find(item => item.id === selection.id)
  // The board in focus (the gear's "Change this board"): "this" is the board, or a lane or card selected on it.
  const focus = board.focus ?? null
  const context = (!map && focusContext(model, focus, selection)) || (selected ? { kind: selection.kind, id: selected.id } : null)
  // A first-run slate opens with its three planned starters until the conversation's first message;
  // the board's sentences (launch plans, budgets) load first, so each is checked as it would be read.
  const seeded = Boolean(firstRun?.starters?.length && !history.length && boards.length === 1)
  const [grammarReady, setGrammarReady] = useState(false)
  useEffect(() => { if (seeded) loadGrammar().then(ok => { if (mounted.current) setGrammarReady(ok) }) }, [seeded])
  const starters = focus ? boardSuggestions(model, actor) : seeded && !context && (grammarReady || map) ? firstRunStarters(model, firstRun.starters) : workshopStarters(model, context)
  const append = (...turns) => setHistory(prev => keep([...prev, ...turns]))
  // a line of what was done beside the canvas (tellChat.mjs)
  useEffect(() => {
    const told = event => { if (event.detail?.shareId !== shareId) return; event.preventDefault(); append({ role: 'assistant', content: event.detail.turn.reply }) }
    window.addEventListener(TOLD, told)
    return () => window.removeEventListener(TOLD, told)
  }, [shareId])
  // A feedback card answered: the turn says what became of it, and the card goes.
  const settleFeedback = (index, content) => setHistory(prev => keep(prev.map((turn, i) => (i === index ? { role: 'assistant', content } : turn))))
  const suggest = ({ text, select }) => {
    setRequest(text)
    setError('')
    requestAnimationFrame(() => { input.current?.focus(); if (select) input.current?.setSelectionRange(select[0], select[1]) })
  }

  // "What can this do?" (or, with the board in focus, "What else can this board do?"): the board's own phrases.
  async function whatCanItDo(question = 'What can this do?') {
    setView(null)
    await loadGrammar()
    const lib = await libraryModule()
    append({ role: 'user', content: question }, { role: 'assistant', content: 'Here is what this board can do. Tap a phrase to use it.' })
    setMoves(lib.boardMoves(model, actor))
  }
  // The slate's own conversation: what a slate without a workshop does with a message.
  // Where designs are on, a design may be what it makes: made in steps, chosen and landed as on a slate of plain notes.
  // page: the words are about a design (the page in view goes along); does: what a sentence already chose to change on it;
  // id: the turn the reply will be.
  async function drawOnSlate(message, { page = false, does = null, id = 'turn-' + Date.now() } = {}) {
    const turns = []
    for (let i = 0; i + 1 < history.length; i++) {
      if (history[i].role === 'user' && history[i + 1].role === 'assistant') turns.push({ message: history[i].content, reply: agentHeard(history[i + 1]).slice(0, 4000) })
    }
    // Notes and steps for the slate are drawn through exec (canvasConversation.*); an interactive
    // route keeps its own methods (nativeCanvas.*).
    const via = page || nativeRequestKind(message) === 'draw' ? 'canvasConversation' : 'nativeCanvas'
    const seen = design.on && via === 'canvasConversation' ? await seenHere({ page, does }) : null
    let before
    try { before = readNodes?.() } catch { /* Checked again on Keep by the server. */ }
    const draft = await viaAgent(Meteor.callAsync(via + '.preview', shareId, message, turns.slice(-6),
      // The board in focus is context for nativeCanvas only: canvasConversation takes a card, lane, line or notes
      // (chat-selection.mjs validSelection) and refused { kind: 'board' } with "Reload the conversation".
      selected ? { kind: context.kind, label: selected.label.slice(0, 120) } : context?.kind === 'board' && via === 'nativeCanvas' ? { kind: 'board', label: model.title.slice(0, 120) } : null, ...(seen ? [seen] : [])))
    if (design.on && (draft.run || draft.action || draft.drawing?.on)) return { design: { id, ...(await design.take(draft, { turn: id, message })) } }
    // A question answered in words: nothing to keep.
    if (draft.reply) return { reply: draft.reply }
    // Nothing in it: said plainly, never offered to keep.
    if (previewIsEmpty(draft)) return { nothing: true }
    return { drawing: { ...draft, message, via, before } }
  }

  // What a design is made for: a phone's width, the page in view, and that there may be some to choose from.
  async function seenHere({ page, does }) {
    const pageId = page ? (await import('../../../api/common/design-art/brief.mjs')).pageInView(JSON.parse(readNodes()), readFrame?.()) : null
    return { ...(window.innerWidth < 600 && { narrow: true }), ...(pageId && { pageId }), choose: true, ...(does && { does }) }
  }

  // The board's sentences read a pasted drawing ask as an edit and refused it (HN desktop walk on PROD, 2026-12-06: "Make a
  // flowchart from this: 1. User opens a PR … 5. If reviewer requests changes, go back to step 1 …" was read as "move the
  // card '…requests changes,' back to 'step 1'" and answered "There is no card called …"). A drawing asked for by its kind,
  // and not about the board (slate-ask.mjs asksForDrawingKind), is drawn on the slate; any other refusal stands.
  function refusedDrawing(err, message) {
    if (asksForDrawingKind(message, model)) return drawOnSlate(message)
    throw err
  }

  // `target`: the board the message goes to (pickBoard), which may not be the one shown.
  async function propose(message, target = board) {
    if (target !== board) return proposeOn(message, target)
    if (map) {
      // "What else can this board do?" is answered from the library; a map's own sentences (connect two steps,
      // remove a path, move the token) are read here first, with no AI call (boards S2b); the AI turn takes the rest.
      if (asksWhatElse(message)) {
        const lib = await libraryModule()
        return { reply: 'Here is what this board can do. Tap a phrase to use it.', moves: lib.boardMoves(model, actor) }
      }
      try { return { ...proposeDirectMapEdit(model, message, context ?? undefined), revision } } catch (err) {
        if (err.code !== 'not-understood') return refusedDrawing(err, message)
        if (mayBeDrawingHere(message)) return drawOnSlate(message)
        if (asksForSlateDrawing(message, model)) return drawOnSlate(message)
        if (access) return viaAgent(Meteor.callAsync('workshops.mapChat', { shareId, revision, message, history: spoken(history), ...(context && { selection: context }), ...boardOf(board) }))
        return drawOnSlate(message)
      }
    }
    // This board's own sentences first (its lanes, cards and rules), then the library: "What can this
    // do?", "Add a retro" (it opens on a new slate) and "what can I add?", all answered here, with no AI call.
    const understood = await loadGrammar()
    if (asksWhatElse(message)) {
      const lib = await libraryModule()
      return { reply: 'Here is what this board can do. Tap a phrase to use it.', moves: lib.boardMoves(model, actor) }
    }
    try {
      return { ...proposeLaneReply(model, message, context, actor), revision }
    } catch (err) {
      // Notes for the slate itself: drawn beside the workshop.
      if (err.code === 'drawing') return drawOnSlate(message)
      if (err.code !== 'not-understood') return refusedDrawing(err, message)
      const lib = await libraryModule().catch(() => null)
      const local = lib?.libraryTurn(message)
      // "What can I add?" on a first-run slate: the board that goes with this one first (its third starter).
      const companion = local?.all && firstRun?.starters?.length ? lib.catalogAddRequest(firstRun.starters.at(-1).text)?.id : null
      if (local) return { reply: full ? 'This slate holds 8 boards, the most for now: each of these opens on a new slate.' : 'Each of these goes beside the boards on this slate.',
        catalog: companion ? [companion, ...local.entries.filter(id => id !== companion)] : local.entries }
      if (!understood && !map && /\b(?:rule|limit|hold|holds|warn|bin|archive)\b/i.test(message)) {
        throw Error('The board’s rule sentences could not be loaded. Check the connection and try again.')
      }
      // A new drawing or notes for the slate ("Make a mind map of …", "Add three risks as notes next to the
      // plan"): drawn beside the board by the slate's own conversation. The board's turn could only refuse it.
      if (mayBeDrawingHere(message)) return drawOnSlate(message)
      if (asksForSlateDrawing(message, model)) return drawOnSlate(message)
      // The board in focus can't do it (no rule or edit of its own reads it): another component that
      // does is recommended, from the catalogue only, never forced. Then the AI turn, which may name one too.
      const better = focus && lib?.catalogSuggest(message, model)
      // A reshape of this board ("make this a roadmap", "a timeline by quarter") is this board's own turn: it changes
      // this board in place, so no other component is suggested for it (board-reshape.mjs).
      if (better && !asksReshape(message)) { const turn = lib.recommendTurn(model, better); return { reply: turn.content, catalog: turn.catalog, adds: turn.adds } }
      if (!access) return drawOnSlate(message)
      const answer = await viaAgent(Meteor.callAsync('workshops.laneChat', { shareId, revision, selection: context, message, history: spoken(history), ...boardOf(board) }))
      const named = answer?.recommend && lib?.catalogEntry(answer.recommend.component)
      if (named && !answer.workshop) return { reply: answer.reply, catalog: [named.id], adds: named.addSay[0] }
      // The board's turn changed nothing and named no board that would ("This needs a different kind of board"): a request
      // that is not about this board is drawn beside it by the slate's conversation, so it never ends in a refusal.
      if (answer && !answer.workshop && answer.reply && slateAskAfterRefusal(message, model)) return drawOnSlate(message)
      // The board's turn proposed only a new name for the board, which the person did not ask for ("AWS architecture for an
      // e-commerce site" came back as a rename of the launch plan, canvas effort A/B 2026-12-05): drawn on the slate instead.
      if (answer?.workshop && unaskedRename(message, model, answer.workshop) && slateAskAfterRefusal(message, model)) return drawOnSlate(message)
      return answer
    }
  }
  // A message for a board other than the one shown (named in it, or picked): its own sentences, then the AI turn on it.
  async function proposeOn(message, target) {
    const other = target.model
    const otherMap = Boolean(other.lanes[0].station)
    const at = target.focus ? focusContext(other, target.focus, target.selection) : target.selection ? { kind: target.selection.kind, id: target.selection.id } : null
    if (otherMap) {
      try { return { ...proposeDirectMapEdit(other, message, at ?? undefined), revision: target.revision } } catch (err) {
        if (err.code !== 'not-understood') throw err
        if (mayBeDrawingHere(message)) return drawOnSlate(message)
        if (access) return viaAgent(Meteor.callAsync('workshops.mapChat', { shareId, revision: target.revision, message, history: spoken(history), ...(at && { selection: at }), ...boardOf(target) }))
        return drawOnSlate(message)
      }
    }
    await loadGrammar()
    try { return { ...proposeLaneReply(other, message, at, actor), revision: target.revision } } catch (err) {
      if (err.code === 'drawing') return drawOnSlate(message)
      if (err.code !== 'not-understood') throw err
      if (!access || mayBeDrawingHere(message)) return drawOnSlate(message)
      return viaAgent(Meteor.callAsync('workshops.laneChat', { shareId, revision: target.revision, selection: at, message, history: spoken(history), ...boardOf(target) }))
    }
  }
  // The AI turn names a further board (b2…); the first board's turn is as it always was.
  const boardOf = target => target?.boardId && target.boardId !== 'main' ? { boardId: target.boardId } : {}

  // The agent's own example on a guest's first library board (growth tick 60: on test it once declined its own example,
  // and the guest saw an empty board with a refusal): agent-starters.mjs runExample. A first answer that is words only, no
  // change, or an error (other than the allowance's own refusals, which keep their turn and ways on) is asked once more in
  // plainer words; if that fails too, the board's ready-made example is made by its own sentences, with no agent call.
  // Either way it is a preview with Keep and Discard: nothing is kept without a press. Counted as example-failed.
  async function exampleRun(run, ask, message, target) {
    const onMap = Boolean(target.model.lanes[0].station)
    const answer = await runExample({ ask, model: target.model, board: run.board, message,
      stops: err => ['sign-in', 'guest', 'drafting-off'].includes(err.error) || isCreditRefusal(err.error),
      fallback: async () => {
        if (!onMap) await loadGrammar()
        return applyExampleFallback(run.board, target.model, onMap ? (now, sentence) => proposeDirectMapEdit(now, sentence)
          : (now, sentence) => proposeLaneReply(now, sentence, null, actor))
      },
      failed: exampleFailed })
    return answer?.fallback ? { ...answer, revision: target.revision } : answer
  }

  // An invited agent asked here: what it says is its turn, what it suggests lands on the slate as one group to keep or
  // discard there (as on a plain slate's Ask Slatebox). Only its inviter can ask it; a failure is its reply.
  async function askAgent({ agent, request: asking }, said, userTurn) {
    setRequest('')
    if (!agent.canAsk) { const reply = agent.why || `Only ${agent.inviterName || 'the person who invited it'} can ask ${agent.name}.`; append(userTurn(said), { role: 'assistant', content: reply }); return replyAnswer(reply) }
    if (asking.length < 2) { const reply = `What should ${agent.name} do? Write it after @${agent.name}.`; append(userTurn(said), { role: 'assistant', content: reply }); return replyAnswer(reply) }
    running.current = true
    setBusy(true)
    setError('')
    // Its answer is its own turn, with its name and mark (never Slatebox's), and so is the wait for it.
    const who = agentOfTurn(agent)
    setAskingAgent(who)
    try {
      const result = await agent.ask(asking, [], { askId: 'turn-' + Date.now() })
      const reply = agentChatReply(agent.name, result)
      if (mounted.current) append(userTurn(said), { role: 'assistant', content: reply, ...(who && { agent: who }) })
      return replyAnswer(reply)
    } catch (e) {
      const { text: reply } = agentErrorReply(agent.name, e)
      if (mounted.current) append(userTurn(said), { role: 'assistant', content: reply, ...(who && { agent: who }) })
      return { text: reply, ok: false }
    } finally {
      running.current = false
      if (mounted.current) { setBusy(false); setAskingAgent(null) }
    }
  }

  // `chosenId`: the board a person picked for this message from "Which board?" (it is for the slate, so never feedback).
  // `notFeedback`: asked again from a feedback card's "No, do it on the slate".
  // A drawing past the draft burst: counted down above the box, which keeps the request, and sent again when the time is up.
  const draftWait = useDraftWait((said, chosenId, waits) => submit(said, chosenId, { notFeedback: true, waits }))
  async function submit(again = null, chosenId = null, { notFeedback = false, waits = 0 } = {}) {
    const said = (typeof again === 'string' ? again : request).trim()
    if (!said || locked || running.current || boards.some(item => item.preview) || drawing || access === null) return undefined
    draftWait.drop()
    // The agent's own example (AgentStarters' auto run): its request is the agent's turn, never one the person typed.
    const byAgent = starterAsk.current?.text === said
    const userTurn = content => ({ role: 'user', content, ...(byAgent && { example: true }) })
    if (!notFeedback && !chosenId && isFeedbackRequest(said)) {
      setRequest('')
      const draft = feedbackDraft(said)
      if (!draft.text) {
        const reply = 'Send feedback is open. Write it there.'
        append(userTurn(said), { role: 'assistant', content: reply })
        openFeedback({ via: 'chat' })
        return replyAnswer(reply)
      }
      const reply = 'That sounds like feedback for the people who make Slatebox. Check it, then send it.'
      append(userTurn(said), { role: 'assistant', content: reply, feedback: { again: said, draft } })
      return replyAnswer(reply)
    }
    // "@name …", or the agent the conversation is with: that invited agent answers here, as itself (askAgent).
    if (!chosenId && !byAgent && agents.length) {
      const route = routeMessage(said, { agents, replyingTo })
      setReplyingTo(route.replyingTo)
      if (route.kind === 'agent') return askAgent(route, said, userTurn)
    }
    // A design, beside the board: a new one, or what is said of the one there is (design/beside-board.mjs).
    if (design.on && !chosenId && !byAgent) {
      await loadGrammar()
      const about = besideBoard(said, { boards, reads: boardReads, choosing: Boolean(design.choice), selected: Boolean(design.selected), held: Boolean(focus || selection), talking: talkingDesign })
      if (about) {
        const out = await askDesign(said, about, userTurn, waits)
        if (out !== null) return out
      }
    }
    // Connect, import, export or download, share, present, rooms, Live, votes, facilitation: the card Ask Slatebox shows on a
    // plain slate, BEFORE any board edit or drawing ("connect PostHog" never drafts a card on the board). No agent call; only
    // the person's click on the card runs its registry action. A board's own print and PDF stay its own (route.mjs).
    if (!chosenId) {
      running.current = true
      try {
        // the board's own sentences first load, so a slate control the board reads itself ("turn on the grid") stays the board's
        await loadGrammar()
        const routed = await intentRouter.current.route(said, { board: model, boardOwns: boardReads, onSlate: slateAgentsForIntents(agents) })
        if (routed) {
          setRequest('')
          const out = await intentRouter.current.answer(routed, { typed: !byAgent, session: cardHost.session, context: routedContext })
          if (!mounted.current) return undefined
          append(userTurn(said), { role: 'assistant', content: out.reply || 'Here it is.', ...(out.attach && { routed: out.attach }) })
          return replyAnswer(out.reply || 'Here it is.')
        }
      } catch (err) {
        setError(err.reason || err.message || 'Could not open that. Try again.')
        return { text: err.reason || err.message || 'Could not open that. Try again.', ok: false }
      } finally { running.current = false }
    }
    // "Add a retro": a library entry, added beside the boards (no board to choose).
    const lib = await libraryModule().catch(() => null)
    const add = lib?.catalogAddRequest(said)
    if (add && full) { setRequest(''); const turn = newSlateTurnOf(lib, add.id, said); append(userTurn(said), { role: 'assistant', content: turn.content, opens: turn.opens }); return replyAnswer(turn.content) }
    // Which board the message is about (focus, selection, named, the only one), or the chat asks.
    const chosen = chosenId ? boards.find(item => item.boardId === chosenId) : null
    // Notes, a drawing or a question for the slate itself goes to the slate: only a board change asks "Which board?".
    const picking = add ? { board, message: said } : pickBoard(boards, said, chosen, nativeRequestKind(said))
    if (picking.ask) {
      setRequest('')
      append(userTurn(said), { role: 'assistant', content: whichBoard(picking.ask), boards: picking.ask.map(item => ({ id: item.boardId, title: item.model.title })), again: said })
      return replyAnswer(whichBoard(picking.ask))
    }
    const target = picking.board ?? board
    const message = picking.message
    // A launch plan, pipeline or budget in their words is built by its readers (beside the board, or in place
    // of an untouched first-run board), never sent to the board's own sentences or an agent.
    const onSlate = Boolean(add || picking.slate || nativeRequestKind(said) === 'board')
    if (chosen) setPicked(chosen.boardId)
    if (!onSlate && target.focus && asksWhatElse(message)) { setRequest(''); whatCanItDo(message); return replyAnswer('Here is what this board can do. Tap a phrase to use it.') }
    running.current = true
    const turn = ++asked.current
    setBusy(true)
    setError('')
    setPayRefusal(null)
    askedAgent.current = false
    // The agent's own example (growth tick 60): asked once more on a refusal, no change or an error, then the board's
    // ready-made example, so it always ends in a preview (runExample).
    const byExample = byAgent ? starterAsk.current : null
    const ask = text => (onSlate ? drawOnSlate(text) : propose(text, target))
    try {
      let proposal
      if (byExample) proposal = await exampleRun(byExample, ask, onSlate ? said : message, target)
      else proposal = onSlate ? await drawOnSlate(said) : await propose(message, target)
      // A change the person typed that the board's agent answered in words only (audit t60: the reorg sandbox's "add two
      // made-up people, each under their manager" was explained, not drafted) is asked once more, plainly; its words stand
      // only when that try proposes nothing either. A question keeps its words (agent-starters.mjs wordsOnlyChange).
      if (!byExample && !onSlate && !proposal.design && !proposal.nothing && mounted.current && turn === asked.current && wordsOnlyChange(message, proposal, { agent: askedAgent.current, model: target.model })) {
        const again = await propose(changeRetryRequest(message), target).catch(() => null)
        if (again && (again.workshop || again.drawing) && !wordsOnlyChange(message, again, { agent: true, model: target.model })) proposal = again
      }
      if (!mounted.current || turn !== asked.current) return undefined
      if (askedAgent.current) checkAgentLeft()
      // Nothing came of it: said plainly, with their words back in the box. Never a preview to keep.
      if (proposal.nothing) {
        append(userTurn(said), { role: 'assistant', content: NOTHING_MADE, retry: true })
        setRequest(said)
        return { text: NOTHING_MADE, ok: false }
      }
      setRequest('')
      if (proposal.design) { append(userTurn(said), designTurn(proposal.design.id, proposal.design)); return replyAnswer(proposal.design.reply) }
      // The agent's own example: its preview carries its kind, for the words beside Keep and the growth count.
      const example = starterAsk.current?.text === said ? starterAsk.current.kind : null
      starterAsk.current = null
      if (example && (proposal.drawing || proposal.workshop)) examplePreview(shareId, example, 'shown')
      if (example && proposal.drawing) proposal.drawing = { ...proposal.drawing, example }
      if (proposal.drawing) { setDrawing(proposal.drawing); return spokenDrawing(proposal.drawing) }
      if (proposal.moves || proposal.catalog || proposal.opens || proposal.adds) {
        append(userTurn(said), { role: 'assistant', content: proposal.reply, ...(proposal.catalog && { catalog: proposal.catalog }), ...(proposal.opens && { opens: proposal.opens }),
          ...(proposal.adds && { adds: proposal.adds }) })
        if (proposal.moves) setMoves(proposal.moves)
        return replyAnswer(proposal.reply)
      }
      const answered = !proposal.workshop || proposal.reply !== message
      // A board proposed is not saved yet: its words say what Keep will do, the same in the chat and on the canvas
      // (the agent's own replies too), and the turn is rewritten when the person keeps or discards it (fun P1-1).
      const words = proposal.workshop && !proposal.override ? proposalWords(proposal.reply) : { reply: proposal.reply, kept: null }
      const kept = proposal.kept || words.kept
      append(userTurn(said), ...(answered ? [{ role: 'assistant', content: words.reply, ...(proposal.workshop && { pendingPreview: true, ...(kept && { kept }) }) }] : []))
      // A grid sheet's "print page 2" or "export a PDF": the page's own print control runs it (GridPrintButton.jsx).
      if (proposal.action?.kind === 'print') window.dispatchEvent(new CustomEvent('slatebox:grid-print', { detail: { boardId: target.boardId, pages: proposal.action.pages, pdf: proposal.action.pdf } }))
      // A card proposed as an ordinary note (`toCanvas`) is taken off the lanes by the canvas itself on Keep.
      // The preview is the target board's: focus stays on it until Keep or Discard.
      if (proposal.workshop) target.setPreview({ workshop: proposal.workshop, revision: proposal.revision ?? target.revision, summary: words.reply,
        ...(proposal.toCanvas ? { toCanvas: proposal.toCanvas } : {}), ...(proposal.diff ? { diff: proposal.diff } : {}), ...(example ? { example } : {}),
        // the board reshaped in place: Keep saves it again from what was asked (creativeSlates.reshape)
        ...(proposal.reshape ? { reshape: proposal.reshape } : {}),
        // the board's ready-made example, previewed when the agent's two tries failed (its note says so)
        ...(example && proposal.fallback ? { fallback: true } : {}),
        // A move the rules refuse, made only if the person says so: "Move anyway" or "Cancel", with the rule (move-anyway.mjs).
        ...(proposal.override ? { override: proposal.override } : {}) })
      // What the agent of a voice session hears: the reply, and the proposal waiting for Keep when there is one.
      if (proposal.workshop) return previewAnswer({ heading: proposal.override ? 'Move anyway?' : 'Proposed change, shown on the canvas', extra: [proposal.override?.sentence, proposal.reply !== message ? words.reply : null].filter(Boolean) })
      return replyAnswer(answered ? proposal.reply : '')
    } catch (err) {
      if (!mounted.current || turn !== asked.current) return undefined
      const ms = draftWait.begin(err, waits, [said, chosenId])
      if (ms) return { text: draftWaitWords(ms), ok: false }
      // A look that could mean more than one ("make it pop"): two or three to choose from, as a turn, never a refusal.
      if (err.code === 'appearance-choices') {
        setRequest('')
        append(userTurn(said), { role: 'assistant', content: err.message, choices: err.choices })
        return replyAnswer([err.message, ...(err.choices || []).map(item => item.label)].join(' '))
      }
      // Drafting this is not available to this person now (signed out, no Pro or own AI, the included amount used up, or
      // no AI on this install): said as a turn of the conversation, with the way on.
      if (['sign-in', 'guest', 'drafting-off'].includes(err.error) || isCreditRefusal(err.error)) {
        // (told to sign in: the button is right there, and their words are back in the box)
        const signIn = Boolean(err.details?.signIn)
        setRequest(signIn ? said : '')
        // A guest's turn carries Save your work (GuestSaveTurn) in place of the pay buttons.
        const pays = isCreditRefusal(err.error) || err.details?.pay || isGuestRefusal(err)
        // The refusing turn is marked: only it carries the ways on, never a later turn ("Which board?", "what can it do?").
        append(userTurn(message), { role: 'assistant', content: err.reason, ...(pays && { pay: true }), ...(signIn && { signIn: true }) })
        setPayRefusal(pays ? { error: err.error, reason: err.reason, details: err.details, message } : null)
      } else setError(err.reason || err.message || 'Could not prepare this change. Try again.')
      return { text: err.reason || err.message || 'Could not prepare this change. Try again.', ok: false }
    } finally { if (turn === asked.current) { running.current = false; if (mounted.current) setBusy(false) } }
  }

  // A design, new or already there, as on a slate of plain notes (NativeCanvasConversation ask): what the page reads by rule is
  // done at once, the rest goes to the agent with the page it is about. → what a voice session hears, or null when it is the
  // board's or another card's after all.
  const echoed = useRef(null)
  async function askDesign(said, about, userTurn, waits, byAgent = false) {
    const id = 'turn-' + Date.now(), turn = ++asked.current, typed = request
    running.current = true
    setBusy(true)
    setError('')
    setPayRefusal(null)
    const here = () => mounted.current && turn === asked.current
    // Their words stand in the conversation while it is made, and are back in the box if it is stopped.
    const echo = () => { echoed.current = { id, said }; setRequest(''); append({ ...userTurn(said), id }) }
    const unecho = () => { if (!echoed.current) return; const { id: gone } = echoed.current; echoed.current = null; setHistory(prev => prev.filter(row => !(row.role === 'user' && row.id === gone))) }
    const answer = (...turns) => { const told = Boolean(echoed.current); echoed.current = null; append(...(told ? [] : [{ ...userTurn(said), id }]), ...turns) }
    try {
      const changed = byAgent ? { send: said } : await design.answer(said, { turn: id })
      if (!here()) return undefined
      if (changed?.reply) { setRequest(''); answer(designTurn(id, changed)); return replyAnswer(changed.reply) }
      if (!changed) {
        // a card (Share, Download, Connect …) before a drawing, as everywhere; and what the board reads of itself is the board's
        if (about === 'talk' && boardReads(said)) return null
        const routed = await intentRouter.current.route(said, { board: model, boardOwns: boardReads, onSlate: slateAgentsForIntents(agents) })
        if (routed || !here()) return routed ? null : undefined
      }
      echo()
      const res = await drawOnSlate(changed?.send || said, { page: true, does: changed?.does ?? null, id })
      if (!here()) return undefined
      checkAgentLeft()
      if (res.design) { answer(designTurn(id, res.design)); return replyAnswer(res.design.reply) }
      if (res.reply) { answer({ role: 'assistant', id, content: res.reply }); return replyAnswer(res.reply) }
      if (res.nothing) { answer({ role: 'assistant', id, content: NOTHING_MADE, retry: true }); setRequest(now => now.trim() ? now : said); return { text: NOTHING_MADE, ok: false } }
      // the preview says their words itself
      unecho()
      setDrawing({ ...res.drawing, message: said })
      return spokenDrawing(res.drawing)
    } catch (err) {
      if (!here()) return undefined
      const ms = draftWait.begin(err, waits, [said, null])
      if (ms) { unecho(); setRequest(said); return { text: draftWaitWords(ms), ok: false } }
      const why = err.reason || err.message || 'Could not prepare this change. Try again.'
      const pays = isCreditRefusal(err.error) || err.details?.pay || isGuestRefusal(err), signIn = err.details?.signIn === true
      // no agent here: finished designs in their words, or how to do it by hand
      const without = await design.refused(err, said, { turn: id }).catch(() => null)
      if (!here()) return undefined
      answer(...(without ? [{ ...designTurn(id, without), ...(signIn && { signIn }) }] : []), ...(pays ? [{ role: 'assistant', content: err.reason || why, pay: true }] : without ? [] : [{ role: 'assistant', id, content: why, ...(signIn ? { signIn } : { retry: true }) }]))
      setPayRefusal(pays ? { error: err.error, reason: err.reason, details: err.details, message: said } : null)
      if (without?.keep || (signIn && !without)) setRequest(now => now.trim() ? now : said)
      return { text: without?.reply || why, ok: false }
    } finally {
      if (turn === asked.current) { running.current = false; if (mounted.current) setBusy(false) }
      if (typed.trim() && typed.trim() !== said) setRequest(now => now.trim() ? now : typed)
    }
  }

  // Leaving a proposal that is still being prepared: its answer, when it comes, is dropped.
  function cancel() {
    asked.current++
    design.leave()
    if (echoed.current) { const { id, said } = echoed.current; echoed.current = null; setHistory(prev => prev.filter(row => !(row.role === 'user' && row.id === id))); setRequest(said) }
    running.current = false
    setBusy(false)
  }

  async function keepChanges() {
    if (running.current || !preview || locked || stale) return undefined
    running.current = true
    setBusy(true)
    setError('')
    try {
      // A card becoming an ordinary note: the canvas does it as a drop off the lanes would, so the
      // note and the board are saved together and Ctrl+Z puts the card back.
      if (preview.toCanvas) {
        const refusal = toCanvas(preview.toCanvas)
        if (refusal) { setError(refusal); return { text: refusal, ok: false } }
        setHistory(prev => keep(settlePreviewTurns(prev, 'kept')))
        append({ role: 'assistant', content: 'It is a note on the canvas now.' })
        examplePreview(shareId, preview.example, 'kept')
        onStay?.()
        setPreview(null)
        return replyAnswer('It is a note on the canvas now.')
      }
      const reshaped = preview.reshape && saveReshape ? await saveReshape(preview.workshop, preview.revision, preview.reshape) : null
      const saved = reshaped ? reshaped.ok : await save(preview.workshop, preview.revision)
      if (!mounted.current) return undefined
      if (!saved) {
        const why = map ? 'Could not save. Check the latest map and try again.' : 'Could not save. Check the latest workshop and try again.'
        setError(why)
        return { text: why, ok: false }
      }
      // a guest's first Keep on this slate is when the save nudge asks (GuestSaveNudge, once per slate)
      markAgentKept(shareId)
      const said = preview.override ? 'Moved ' + preview.override.card + ' to ' + preview.override.lane + ' anyway. The card shows who moved it and when; ' + undoWordsHere() + ' puts it back.'
        : reshaped ? 'Reshaped the board. Every card is on it; ' + undoWordsHere() + ' puts the board back as it was.'
        : map ? 'Saved to the map.' : 'Saved to the board.'
      // a first-run board's "How this board works" note says the reshaped board's words (the server wrote them too)
      if (reshaped?.note) onKept?.({ note: reshaped.note })
      // the proposal's own turn now says what was done
      setHistory(prev => keep(settlePreviewTurns(prev, 'kept')))
      append({ role: 'assistant', content: said })
      examplePreview(shareId, preview.example, 'kept')
      onStay?.()
      setPreview(null)
      return replyAnswer(said)
    } finally { running.current = false; if (mounted.current) setBusy(false) }
  }

  // Keeping notes or steps for the slate saves them with its drawing. The page draws them as they were saved, in place, one
  // step its person can undo; what changed more than the drawing (an interactive route) opens the page again.
  async function keepDrawing() {
    if (running.current || !drawing || drawingStale || redrawing) return undefined
    running.current = true
    keepingDrawing.current = true
    let reloading = false
    setBusy(true)
    setError('')
    try {
      const keeping = Meteor.callAsync((drawing.via || 'nativeCanvas') + '.keep', shareId, drawing.id)
      // The page hears of the Keep before it is saved: the change it saves is drawn there as its person's own step.
      onKeeping?.(keeping)
      const kept = await keeping
      markAgentKept(shareId)
      // A library board or a board brief, added beside the boards here, or the first-run board rebuilt from
      // their words in place: the page takes it live, with no reload (the board's record brings the new model;
      // `note` is its "How this board works" note, written again for the new board).
      if (drawing.component || drawing.beside || kept?.replaced) {
        const said = kept?.replaced ? 'Rebuilt the board from your words' + (drawing.said ? ' · ' + drawing.said.replace(/^Added an? [^·]+· /, '') : '')
          : drawing.beside ? drawing.said : 'Added ' + drawing.title + ' beside the board' + (drawing.rules?.length ? ' · ' + drawing.rules.join(' ') : '')
        append(drawingAsk(drawing), { role: 'assistant', content: said })
        examplePreview(shareId, drawing.example, 'kept')
        onKept?.({ board: true, boardId: kept?.boardId, origin: kept?.origin, nativeConversationRevision: kept?.nativeConversationRevision, ...(kept?.name && { name: kept.name }), ...(kept?.note && { note: kept.note }) })
        onStay?.()
        setDrawing(null)
        running.current = false
        setBusy(false)
        return replyAnswer(said.replace(/ · /g, ': '))
      }
      const count = drawing.labels.length
      const said = (drawing.drawing ? drawing.drawing.change ? 'Changed the drawing' : 'Added a drawing' : drawing.mode === 'play' ? 'Added a playable route' : count === 1 ? 'Added a note' : 'Added ' + count + ' notes') + ' · ' + drawing.labels.join(', ')
      append(drawingAsk(drawing), { role: 'assistant', content: said })
      examplePreview(shareId, drawing.example, 'kept')
      if (Array.isArray(kept?.revisions)) {
        onKept?.({ revisions: kept.revisions, nativeConversationRevision: kept.nativeConversationRevision })
        onStay?.()
        setDrawing(null)
        running.current = false
        setBusy(false)
        return replyAnswer(said.replace(/ · /g, ': '))
      }
      // The page opens again looking where it looks now.
      onStay?.({ reload: true })
      reloading = true
      // The turn is in local storage before the page reloads (after voice, if on, has said so).
      setTimeout(reloadPage, 50)
      return replyAnswer(said.replace(/ · /g, ': '))
    } catch (err) {
      // it was made for the slate as it was, so Keep can never take it now: it goes, and the box is free to ask again
      if (err?.error === 'stale' && mounted.current) { append(drawingAsk(drawing), { role: 'assistant', content: KEEP_GONE, retry: true }); setRequest(now => now.trim() ? now : drawing.message); setDrawing(null) }
      else if (mounted.current) setError(err.reason || err.message || 'Could not add this to the slate. Try again.')
      running.current = false
      if (mounted.current) setBusy(false)
      return { text: err.reason || err.message || 'Could not add this to the slate. Try again.', ok: false }
    } finally { keepingDrawing.current = reloading }
  }

  function discardDrawing() {
    examplePreview(shareId, drawing.example, 'discarded')
    append(drawingAsk(drawing), { role: 'assistant', content: 'Discarded the preview.' })
    setDrawing(null)
    setError('')
    return ANSWER.discarded
  }

  function discard() {
    const moving = preview?.override
    examplePreview(shareId, preview?.example, 'discarded')
    setPreview(null)
    setError('')
    const said = moving ? moving.card + ' stays where it was.' : 'Discarded the preview.'
    // the proposal's own turn is marked "(discarded)": no turn claims a change that was never made
    setHistory(prev => keep(settlePreviewTurns(prev, 'discarded')))
    append({ role: 'assistant', content: said })
    return replyAnswer(said)
  }
  // A drawing proposal as a voice session's agent hears it: what "Review proposed drawing" shows.
  const spokenDrawing = d => previewAnswer({ heading: (d.provider === 'ai' ? 'Agent preview' : 'Preview') + ' · ' + drawingHeading(d),
    warnings: [previewCheck(d)].filter(Boolean).concat((d.warnings || []).filter(warning => warning.rule === 'words_lost').map(warning => held.ask?.wordsLostLine(warning) ?? '')),
    labels: d.component || d.beside || d.replace ? [] : d.labels || [],
    extra: [(d.component || d.mode === 'play') ? previewKeepSentence(d) : null].filter(Boolean) })

  // Talking with the agent: what it asks Slatebox goes through this conversation's own submit, and
  // "yes, keep it" presses Keep (Move anyway on a move the rules refuse), as the buttons above the box do.
  async function voiceRun({ text: said = '', confirm } = {}) {
    if (confirm === 'keep') {
      if (drawing) return drawingStale ? { text: 'Your drawing changed after this preview. Discard it and ask again.', ok: false } : (await keepDrawing()) ?? hold?.reason ?? ANSWER.busy
      if (preview) return stale ? (hold?.reason ? { text: hold.reason, ok: false } : ANSWER.busy) : (await keepChanges()) ?? ANSWER.busy
      return ANSWER.none
    }
    if (confirm === 'discard') {
      if (drawing) return discardDrawing()
      if (preview) return discard()
      return ANSWER.none
    }
    if (!said.trim()) return ANSWER.empty
    // A preview waiting (or being made) holds the box: the agent hears why, as the person reads it.
    if (hold || running.current) return hold?.reason || 'Preparing the preview…'
    if (locked) return 'Saving the preview…'
    if (access === null) return ANSWER.busy
    setView(null)
    // What the person was typing stays in the box (submit empties it for its own message).
    const typed = request
    const out = await submit(said)
    if (typed.trim()) setRequest(typed)
    // a request the board could not take just then (another board's preview waits): never nothing
    return out ?? ANSWER.busy
  }

  const scenes = workshopPresentationLanes(model)
  const proposedScenes = preview && workshopPresentationLanes(preview.workshop)
  const orderChanged = Boolean(proposedScenes && scenes.some((scene, index) => scene.id !== proposedScenes[index]?.id))
  const changeBoard = board.focusBoard
    ? <Button size="small" data-board-change="" sx={{ textTransform: 'none' }} onClick={() => onChangeBoard ? onChangeBoard(board.boardId ?? 'main') : board.focusBoard()}>Change this board</Button>
    : null
  const starterButtons = starters.map(item => <Button size="small" key={item.text} sx={{ textAlign: 'left', textTransform: 'none' }}
    onClick={() => focus && asksWhatElse(item.text) ? whatCanItDo(item.text) : suggest(item)}>{item.text}</Button>)

  const hold = design.hold && !preview && !drawing ? { ...design.hold, actions: design.hold.actions ?? <Button size="small" onClick={cancel}>Stop</Button> }
    : busy && !preview && !drawing ? { reason: 'Preparing the preview…', actions: <Button size="small" onClick={cancel}>Cancel</Button> }
    : draftWait.left > 0 && !preview && !drawing ? { reason: draftWaitWords(draftWait.left), actions: <Button size="small" onClick={draftWait.drop}>Cancel</Button> }
    : drawing ? {
      reason: busy ? 'Adding the preview to the slate…' : redrawing ? REDRAWING_WORDS : drawingStale ? 'Your drawing changed after this preview. Discard it and ask again.'
        : keepAsk(drawing.example),
      check: drawingStale ? '' : previewCheck(drawing),
      actions: <>
        <Button variant="contained" size="small" disabled={busy || drawingStale || redrawing} onClick={keepDrawing}>Keep changes</Button>
        <Button size="small" disabled={busy} onClick={discardDrawing}>Discard preview</Button>
        {hasBefore(drawing) && !drawingStale && <BeforeAfter disabled={busy} />}
      </>,
    }
    : preview ? {
      reason: stale ? (map ? 'A teammate changed this map. Discard this preview and ask again.' : 'A teammate changed the workshop. Discard this preview and ask again.')
        : busy || locked ? 'Saving the preview…' : preview.override ? 'Choose Move anyway or Cancel, then write again.'
        : keepAsk(preview.example, preview.fallback),
      actions: preview.override ? <>
        <Button variant="contained" size="small" data-move-anyway="" disabled={locked || busy || stale} onClick={keepChanges}>Move anyway</Button>
        <Button size="small" disabled={busy} onClick={discard}>Cancel</Button>
      </> : <>
        <Button variant="contained" size="small" disabled={locked || busy || stale} onClick={keepChanges}>Keep changes</Button>
        <Button size="small" disabled={busy} onClick={discard}>Discard preview</Button>
      </>,
    } : null
  // An entry added here goes beside the boards on this slate: previewed, then kept. On a slate that holds
  // 8 boards (the most for now) it opens on a new slate, and the chat asks first.
  async function addEntry(entry) {
    const lib = await libraryModule()
    const { newSlateTurn } = lib
    const found = typeof entry === 'string' ? lib.catalogEntry(entry) : entry
    setView(null)
    if (!found) return
    if (full) { append(newSlateTurn(found)); return }
    submit(found.addSay[0])
  }
  // Leaving for a new slate never throws away a proposal waiting here.
  function openNewSlate(say) {
    if (preview || drawing) { setError('Keep or discard the preview first: it is not saved yet.'); return }
    onNewSlate(say)
  }
  // A warn rule let a card land: one line in the chat, as well as under the board. Once: the panel opened again or the
  // page reloaded does not write it again (firstHearing keeps a mark of it for the tab: no words).
  useEffect(() => {
    if (!board.notice || !firstHearing(() => window.sessionStorage, { person: Meteor.userId(), place: `${storageKey}:${board.boardId ?? 'main'}` }, board.notice.at)) return
    append({ role: 'assistant', content: board.notice.text })
  }, [board.notice?.at])
  const browse = (start = {}) => setView({ start })
  const say = text => { setView(null); suggest({ text }) }
  // An agent starter picked on this slate (AgentStarters.jsx): sent as it stands once the conversation can take it.
  const [starterRun, setStarterRun] = useAtom(agentStarterRun)
  // The agent's own example waiting (growth tick 55): its Keep and Discard also go to the note above the conversation
  // (AgentStarters), the first thing a guest reads, so the decision is not only at the foot of the panel. The same
  // presses as the buttons beside the message box; nothing is kept without one.
  const setExampleDecision = useSetAtom(exampleDecision)
  const exampleActs = useRef(null)
  exampleActs.current = { keep: () => (drawing ? keepDrawing() : keepChanges()), discard: () => (drawing ? discardDrawing() : discard()) }
  const waitingExample = (drawing ?? preview)?.example ?? null
  const exampleBlocked = busy || (drawing ? drawingStale || redrawing : stale || locked)
  // the board's ready-made example in place of the agent's (growth tick 60): the note names it as such
  const waitingFallback = Boolean(!drawing && preview?.fallback)
  useEffect(() => {
    setExampleDecision(waitingExample ? { shareId, disabled: exampleBlocked, fallback: waitingFallback, keep: () => exampleActs.current.keep(), discard: () => exampleActs.current.discard() } : null)
  }, [waitingExample, exampleBlocked, waitingFallback, shareId])
  useEffect(() => () => setExampleDecision(null), [])
  useEffect(() => {
    if (!starterRun || starterRun.shareId !== shareId || access === null || busy || running.current || locked || drawing || boards.some(item => item.preview)) return
    setStarterRun(null)
    setView(null)
    starterAsk.current = starterRun.example ? { text: starterRun.text.trim(), kind: starterRun.example, board: starterRun.board ?? null } : null
    submit(starterRun.text)
  }, [starterRun?.nonce, access, busy, locked, Boolean(drawing)])
  useEffect(() => {
    if (!library) return
    if (library.add) addEntry(library.add)
    else browse(library.start ?? {})
  }, [library?.nonce])
  // While a press under a reply is done ("Use this one") the starters stay away: they came for a moment, and moved everything said.
  const making = Boolean(design.working)
  if (design.room || history.length || busy) talked.current = true
  const composer = <ConversationComposer inputRef={input} value={request} onChange={setRequest} onSubmit={submit} hold={hold}
    mentions={mentionList.length ? { items: mentionList, invite: null } : null}
    // Few of today's free agent requests left (or none): pinned above the box, never scrolled out of sight.
    notice={agentLeft && !payRefusal ? <Typography variant="body2" color="text.secondary" role="status" data-agent-left="">{agentLeft}</Typography> : null}
    voice={{ surface: 'voice.chat', shareId, run: voiceRun }}
    canSubmit={Boolean(request.trim()) && !busy && !locked && access !== null} maxLength={1000} error={error}
    submitLabel={design.submitLabel}
    placeholder={design.placeholder && !replying ? design.placeholder : replying ? `Reply to ${replying.name}, or @Slatebox` : focus ? focusPlaceholder(model, actor) : starters[0]?.text ?? (map ? 'First step → Next step' : 'Add a card called New idea')}
    // Said once there are words to send: the answer is mostly there before the panel is read, and the line coming and going
    // moved the message box under every board a computer opened (2026-12-19).
    helperText={access === null && request.trim() ? 'Checking editing access. You can type while you wait.' : undefined}
    prompt={(history.length && isPhone()) || design.selected || design.choice || making ? null : "What should happen on this slate?"}
    extra={(!hold && !design.choice && design.above(value => submit(value), Boolean(history.at(-1)?.routed || history.at(-1)?.retry || history.at(-1)?.signIn))) || (focus || !hold || replying) && !design.choice && !making && <>
      {/* Who the next message goes to, after "@name" or its chip's Ask in chat: × hands the conversation back to Slatebox. */}
      {replying && <Box data-replying-to={replying.name} sx={{ display: 'inline-flex', alignItems: 'center', gap: .5, px: 1, py: .25, mb: .5, borderRadius: '12px', border: '1px solid', borderColor: plainColor(replying.color), typography: 'caption' }}>
        <span>Replying to <b style={{ color: plainColor(replying.color) }}>{replying.name}</b></span>
        <Box component="button" type="button" aria-label={`Stop replying to ${replying.name}`} data-replying-clear="" onClick={() => setReplyingTo(null)}
          sx={{ border: 0, background: 'none', cursor: 'pointer', p: 0, lineHeight: 1, font: 'inherit', color: 'text.secondary' }}>×</Box>
      </Box>}
      {/* The board in focus stays named while a preview of it waits (focus is held until Keep or Discard). */}
      {focus ? <Box aria-label="Board in focus" data-board-focus="" sx={{ display: 'flex', alignItems: 'center', gap: .5, mb: hold ? 0 : 1 }}>
        <Typography role="status" variant="body2" sx={{ overflowWrap: 'anywhere', fontWeight: 600 }}>{editingLabel(model, selection)}</Typography>
        <IconButton size="small" aria-label="Stop editing this board" title={board.focusLocked ? 'Keep or discard the preview first' : 'Stop editing this board'}
          disabled={Boolean(board.focusLocked)} onClick={() => board.leaveFocus?.()}><Close fontSize="inherit" /></IconButton>
      </Box> : !hold && selected && <Box aria-label="Selected object" sx={{ display: 'flex', alignItems: 'center', gap: .5, mb: 1 }}>
        <Typography role="status" variant="body2" sx={{ overflowWrap: 'anywhere' }}>Selected {context.kind} · {selected.label}</Typography>
        <IconButton size="small" aria-label="Clear selection" onClick={board.clearSelection}><Close fontSize="inherit" /></IconButton>
      </Box>}
      {!hold && !view && <AddStrip hasBoard onAdd={addEntry} onBrowse={() => browse()} compact={history.length > 0 || Boolean(moves)} />}
    </>}
    // On a phone the newest turn's own buttons (Pro and a balance, looks to choose from, which board) need the room: the
    // starters wait until it is answered.
    starters={design.selected || design.choice || making || !hold && ownButtons(history.at(-1), payRefusal) && isPhone() ? null : <Box role="group" aria-label="Starter messages" sx={{ display: 'flex', flexWrap: 'wrap', gap: .5, my: 1 }}>
      {/* Where a phone (no hover, no gear) finds "Change this board": first, unless a lane or card is
          selected, whose own phrases ("Make this 3 days") come first. */}
      {!focus && !context && changeBoard}
      {!moves && starterButtons}
      {!focus && context && changeBoard}
      {!focus && <Button size="small" sx={{ textTransform: 'none' }} onClick={() => whatCanItDo()}>What can this do?</Button>}<AddShort onBrowse={() => browse()} /></Box>} />
  // Ask Slatebox closed with a preview waiting: its dashed outlines stay on the canvas, and so do Keep and Discard
  // (growth tick 26: closing the panel hid Keep while the preview stayed). The same buttons and words as beside the
  // message box; nothing is kept without a press of Keep changes.
  const bar = canvasBar && hold && (drawing || preview) ? createPortal(<PreviewBar reason={previewBarReason(hold.reason, keepAsk(null), (drawing ?? preview)?.example)} actions={hold.actions} check={hold.check}
    example={Boolean((drawing ?? preview)?.example)} onOpen={onOpen} />, canvasBar) : null
  if (view) return <>{bar}<ConversationPanel anchor="top" onClose={onClose} composer={composer} checking={Boolean(hold?.check)}>
    <Suspense fallback={<Typography variant="body2" sx={{ my: 2 }}>Opening the library…</Typography>}>
      <LibraryView start={view.start} board={model} hasBoard full={full} onBack={() => setView(null)} onAdd={addEntry} onSay={say}
        onSend={text => { setView(null); setRequest(text) }} onWhatCanItDo={() => whatCanItDo()} />
    </Suspense>
  </ConversationPanel></>

  return <>{bar}<ConversationPanel room={design.on && talked.current ? 'talk' : null} onClose={onClose} composer={composer} checking={Boolean(hold?.check)}>
    {history.length > 0 && <Typography variant="caption" color="text.secondary" data-history-kept-here="" sx={{ display: 'block', px: .5, mt: 1 }}>{HISTORY_KEPT_HERE}</Typography>}
    <Box component="ol" role="log" aria-label="Conversation" sx={{ listStyle: 'none', p: 0, my: 1 }}>
      {/* A first-run slate's welcome, until the first message. */}
      {!history.length && creationBrief && <ChatTurn who="you">{'You asked for: ' + creationBrief}</ChatTurn>}
      {!history.length && firstRun && <ChatTurn who="slatebox">{firstRunGreeting(firstRun)}</ChatTurn>}
      {history.map((turn, index) => {
        const last = index === history.length - 1
        return turn.role === 'user'
          ? <ChatTurn who={turn.example ? 'example' : 'you'} key={index}>{turn.content}</ChatTurn>
          : <ChatTurn who={turn.agent ? 'agent' : 'slatebox'} agent={turn.agent ?? null} key={index} after={(turn.opens || turn.catalog || turn.feedback || turn.routed || turn.design || (last && (turn.retry || turn.signIn)) || (last && (turn.adds || turn.boards || turn.choices))) && <>
            {/* A reply about a design: the ones to choose from, or Undo and the way back to the others. */}
            {turn.design && design.under(turn.id)}
            {last && turn.retry && !busy && <Button {...buttonsInSight()} size="small" variant="outlined" data-turn-next="retry" sx={{ textTransform: 'none' }} onClick={() => submit(history.findLast(row => row.role === 'user')?.content)}>Try again</Button>}
            {last && turn.signIn && <Box {...buttonsInSight()}><SignInToAsk shareId={shareId} words={request.trim() || (history.findLast(row => row.role === 'user')?.content ?? '')} /></Box>}
            {/* A routed action's card: the same card Ask Slatebox shows on a plain slate (RoutedIntentCard). */}
            {turn.routed && <RoutedIntentCard routed={turn.routed} shareId={shareId} host={cardHost} context={routedContext}
              onChange={next => settleRouted(index, next)} onSuggestion={actionId => revealSuggestion(shareId, actionId)} />}
            {/* Feedback said here: send it, edit it in Send feedback, dismiss it, or take it back to the slate. */}
            {turn.feedback && <FeedbackChatCard draft={turn.feedback.draft}
              onSent={(to, { admin } = {}) => settleFeedback(index, to !== 'admin' ? FEEDBACK_WORDS.thanksSlatebox : admin ? FEEDBACK_WORDS.thanksKept : FEEDBACK_WORDS.thanksAdmin)}
              onEdit={() => { openFeedback({ ...turn.feedback.draft, via: 'chat' }); settleFeedback(index, 'Opened in Send feedback to finish there.') }}
              onDismiss={() => settleFeedback(index, 'Not sent.')}
              onNotFeedback={busy ? null : () => { const words = turn.feedback.again; setHistory(prev => keep(prev.filter((_t, i) => i !== index && i !== index - 1))); submit(words, null, { notFeedback: true }) }} />}
            {/* A look to choose from: each chip says its sentence, read with no AI call. */}
            {turn.choices && last && <Box role="group" aria-label="Choose a look" sx={{ display: 'flex', flexWrap: 'wrap', gap: .5 }}>
              {turn.choices.map(item => <Button key={item.say} size="small" variant="outlined" data-look-choice={item.label} sx={{ textTransform: 'none' }}
                onClick={() => submit(item.say)}>{item.label}</Button>)}
            </Box>}
            {turn.opens && <Button size="small" variant="outlined" onClick={() => openNewSlate(turn.opens)}>Open on a new slate</Button>}
            {turn.adds && last && <Box sx={{ display: 'flex', gap: .5 }}>
              <Button size="small" variant="outlined" onClick={() => submit(turn.adds)}>Add it beside this board</Button>
              <Button size="small" onClick={() => append({ role: 'user', content: 'Not now' }, { role: 'assistant', content: 'Alright. The board stays as it is.' })}>Not now</Button>
            </Box>}
            {/* "Which board?": one chip per board; the message goes to the board picked. */}
            {turn.boards && last && <Box role="group" aria-label="Which board" sx={{ display: 'flex', flexWrap: 'wrap', gap: .5 }}>
              {turn.boards.map(item => <Button key={item.id} size="small" variant="outlined" data-pick-board={item.id} sx={{ textTransform: 'none' }}
                onClick={() => submit(turn.again, item.id)}>{item.title}</Button>)}
            </Box>}
            {turn.catalog && <Suspense fallback={null}><CatalogCards ids={turn.catalog} onAdd={addEntry} full={full} onOpen={entry => browse({ entry: entry.id })} /></Suspense>}
          </>}>{last && turn.pay && payRefusal && !hold
            // The refusal's ways on inside its own message: Pro or a balance, in the same pay sheet; the request runs again once paid.
            ? isGuestRefusal(payRefusal) ? <GuestSaveTurn reason={payRefusal.reason} agentLimit={isAgentLimitRefusal(payRefusal)} />
              : <PayNotice refusal={payRefusal} from="draft" retry={() => submit(payRefusal.message)} inline ownKey />
            : turn.content}</ChatTurn>
      })}
      {busy && !preview && !drawing && (askingAgent
        ? <ChatTurn who="agent" agent={askingAgent}><Typography variant="body2" color="text.secondary">Working on it…</Typography></ChatTurn>
        : <><ChatThinking />{drawingReadHere(history.findLast(turn => turn.role === 'user')?.content) === 'picture' && <Suspense fallback={null}><DrawingWait /></Suspense>}</>)}
    </Box>
    {moves && <Suspense fallback={null}><BoardMoves moves={moves} onSay={text => suggest({ text })} /></Suspense>}
    {drawing ? <Box aria-label="Review proposed drawing" aria-live="polite" sx={{ my: 1 }}>
      <ChatTurn who={drawing.example ? 'example' : 'you'} as="div">{drawing.message}</ChatTurn>
      <ChatTurn who="slatebox" as="div"><Box sx={{ typography: 'body2', '& ul': { my: .5, pl: 2.5 } }}>
      <Typography variant="body2" sx={{ fontWeight: 700, mb: .5 }}>{drawing.provider === 'ai' ? 'Agent preview' : 'Preview'} · {drawingHeading(drawing)}</Typography>
      <Typography variant="body2">{drawingStale ? 'Your drawing changed after this preview, so it is no longer shown. Discard it and ask again on the drawing as it is now.'
        : 'Shown on the canvas with dashed outlines. Nothing is added until you keep it.'}</Typography>
      {drawing.component || drawing.beside || drawing.replace ? drawing.canvas?.workshop && <BoardRules workshop={drawing.canvas.workshop} />
        : <>{drawing.what?.length > 0 && <Typography variant="body2" data-what-changed="">{drawing.what.join(' ')}</Typography>}<ul>{besideWhat(drawing).labels.map((label, i) => <li key={i}>{label}</li>)}</ul></>}
      {!drawingStale && drawing.warnings?.filter(warning => warning.rule === 'words_lost').map(warning => <Typography key={warning.rule} variant="body2" role="note" color="warning.main">{held.ask?.wordsLostLine(warning)}</Typography>)}
      {drawing.drawing && !drawingStale && <Suspense fallback={null}><DrawingPicks shareId={shareId} draft={drawing} disabled={busy} onDrawing={on => setRedrawingId(id => (on ? drawing.id : id === drawing.id ? null : id))} onPicked={shown => setDrawing(d => d?.id === drawing.id ? { ...d, ...shown } : d)} /></Suspense>}
      {/* What Keep does, in the board's own words: "play the route" is a map's only. */}
      {!drawingStale && (drawing.component || drawing.mode === 'play') && previewKeepSentence(drawing) && <Typography variant="body2">{previewKeepSentence(drawing)}</Typography>}
      </Box></ChatTurn>
    </Box> : preview && <Box aria-label={map ? 'Review proposed map' : 'Review proposed workshop'} aria-live="polite" sx={{ my: 2 }}>
      <Typography sx={{ fontWeight: 600 }}>{stale ? map ? 'A teammate changed this map.' : 'A teammate changed the workshop.' : preview.override ? 'Move anyway?' : orderChanged ? 'Proposed presentation order' : 'Proposed change · shown on the canvas'}</Typography>
      {/* The rule the move breaks, in the board's words: what "Move anyway" overrides. */}
      {!stale && preview.override && <Typography variant="body2" data-move-anyway-rule="" sx={{ overflowWrap: 'anywhere' }}>{preview.override.sentence}</Typography>}
      {stale ? <Typography variant="body2">Discard this preview and ask again on the latest {map ? 'map' : 'workshop'}.</Typography> : <>
        {!map && preview.summary !== history.at(-1)?.content && <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{preview.summary}</Typography>}
        {preview.diff && <Box component="section" aria-label="Rules" sx={{ my: 1, fontFamily: 'monospace', fontSize: 13 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>Rules (rev {preview.diff.from} → {preview.diff.to})</Typography>
          {preview.diff.lines.map(line => <Typography key={line} variant="body2" sx={{ fontFamily: 'inherit', whiteSpace: 'pre-wrap' }}>{line}</Typography>)}
          <Typography variant="body2">{preview.diff.over.length ? 'Now: nothing moves. ' + preview.diff.over.join(' ') : 'Now: nothing moves.'}</Typography>
        </Box>}
        {orderChanged && <ol aria-label="Proposed presentation order">{proposedScenes.map(scene => <li key={scene.id}>{scene.label}</li>)}</ol>}
      </>}
    </Box>}
  </ConversationPanel></>
}

/** A catalogue turn on a slate that has a board: the cards (each added beside the boards; on a slate of 8, on a new slate). */
function CatalogCards({ ids, onAdd, onOpen, full }) {
  const [entries, setEntries] = useState(null)
  useEffect(() => { let gone = false; libraryModule().then(lib => { if (!gone) setEntries(ids.map(lib.catalogEntry).filter(Boolean)) }); return () => { gone = true } }, [ids.join()])
  return entries ? <LibraryCards entries={entries} onOpen={onOpen} onAdd={onAdd} full={full} /> : null
}

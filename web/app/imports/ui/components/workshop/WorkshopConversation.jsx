import React, { Suspense, useEffect, useRef, useState } from 'react'
import useWaitingPreview, { withPreview } from '../useWaitingPreview'
import useHandOver, { useTaken } from '../useHandOver'
import useLanded, { asItStands, landNow, neverLands, notHere, savedSince } from '../useLanded'
import { landedOn, noNotes, notHereBeside } from '../../../api/common/landed.mjs'
import { useReleaseHold } from '../../../api/client/release-hold.mjs'
import { createPortal } from 'react-dom'
import PreviewBar, { previewBarReason } from './PreviewBar'
import useDraftWait from '../useDraftWait'
import { keptReply, DRAFT_WAIT_GAVE_WAY, PREVIEW_WAIT_STEPS, REDRAWING_WORDS, besideReply, draftWaitWords, drawingWaitWords, eitherWaitWords, previewWaitWords } from '../../../api/common/chat-words.mjs'
import { moverName } from '../../../api/common/mover-name.mjs'
import { undoWordsHere } from '../../../api/common/undo-redo-keys.mjs'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { askNamed, leaveAsks } from '../../../api/client/leftAsks.js'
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
import { hasBefore } from '../../common/beforeAfter.mjs'
import { TOLD } from '../design/tellChat.mjs'
import { isGuestRefusal } from '../../../api/common/guest-save.mjs'
import { isAgentLimitRefusal } from '../../../api/billing/next-step.mjs'
import { nativeRequestKind } from '../../../api/common/native-canvas-conversation.mjs'
import { asksForDrawingKind, asksForSlateDrawing, drawnInstead } from '../../../api/common/slate-ask.mjs'
import { asksReshape } from '../../../api/common/board-reshape.mjs'
import ChatTurn, { ChatWait, Told } from '../ChatTurn'
import PreviewCard, { Answers, Drop, Keep, KeepRow, Play, PreviewChanges, UndoChange } from '../PreviewCard'
import { FileChip } from '../MessageFiles'
import useChatFiles, { joined } from '../useChatFiles'
import useAskTray from '../useAskTray'
import useNextWords from '../useNextWords'
import BeganTurns, { useBegan } from '../start/BeganTurns'
import { TALK_KEPT, talkSent } from '../../../api/common/talk-sent.mjs'
import { againSaid, answersIt, choicesIn, heldLine, openIn, stepTook, tookIn } from '../../../api/common/design/held-question.mjs'
import { PANE_WORDS, askedLast, askedWhatYouDo, eitherAnswer, filesAlong, filesSent, fitWhole, keepRows, bringsBack, otherThing, saidLeft, stopsIt, typedAnswer, wholeOf, withLeftOut } from '../../../api/common/ask-pane.mjs'
import { fileQuestion, placesApart } from '../../../api/common/chat-files.mjs'
import { askedFirst } from '../../../api/common/pasted.mjs'
import { pastedShown } from '../../../api/common/pasted-diagram.mjs'
import { drawnHere, importPasted, pasteIn, pasteLeft } from '../../../api/common/chat-intents/pasted-import.mjs'
import { MESSAGE_MAX } from '../../../api/common/words-limit.mjs'
import { drawingReadHere, mayBeDrawingHere } from '../../../api/common/drawings-here.mjs'
import { loadLibrary } from '../library/libraryBus'
import { pickBoard, whichBoard } from '../../../api/common/board-pick.mjs'
import { boardAwayAsked } from '../../../api/common/board-away-words.mjs'
import { BOARD_AWAY_WORDS } from '../../../api/common/board-away.mjs'
import { MAX_BOARDS } from '../../../api/common/slate-boards.mjs'
import BoardRules from './BoardRules'
import { KEEP_WHY, NOTHING_MADE, canPlay, drawingHeading, keepProblem, previewCheck, previewIsEmpty, previewKeepSentence, previewSaid, previewShownLine } from '../../../api/common/conversation-preview.mjs'
import held from '../../../api/common/design/held.mjs'
import { NO_TALK } from '../../../api/common/design/no-talk.mjs'
import SignInToAsk from '../SignInToAsk'
import { buttonsInSight } from '../../common/newestTurn.mjs'
import { pageTeam } from '../../common/page-team.js'
import { keepAskDraft } from '../../../api/client/ask-draft.mjs'
import { useAskDraft } from '../../common/useAskDraft.mjs'
import { handNext } from '../../pages/shellHandover.mjs'
import shownPreview, { dropCanvasPreview } from '../shownPreview'
import { proposalWords, settlePreviewTurns } from '../../../api/common/preview-words.mjs'
import { ANSWER, previewAnswer, replyAnswer } from '../../../api/common/voice-answers.mjs'
import { reloadPage } from '../../voice/voiceReload'
import useAgentLeft from '../billing/useAgentLeft'
import { exampleFailed, examplePreview } from '../AgentStarters'
import { STARTER_COPY, applyExampleFallback, changeRetryRequest, runExample, wordsOnlyChange } from '../../../api/common/agent-starters.mjs'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import { agentStarterRun, askableAgentsAtom, exampleDecision, feedbackOpenAtom, openChatWithAtom } from '../../jotai/atoms'
import { openAgentAtom } from '../agentPresenceAtoms.mjs'
import { AGENT_ASK_MAX, agentChatReply, agentErrorReply, agentHeard, agentOfTurn, mentionItems, routeMessage, waitsOnChip } from '../../../api/common/agent-mention.mjs'
import { FEEDBACK_WORDS, KINDS as FEEDBACK_KINDS, feedbackDraft, isFeedbackRequest } from '../../../api/common/feedback.mjs'
import FeedbackChatCard from '../feedback/FeedbackChatCard'
import { markAgentKept } from '../GuestSaveNudge'
import { countPreview, countRefused } from '../../../api/client/ownCounts'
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
import { HISTORY_KEPT_HERE, ownerOf, wordsBelong } from '../../../api/common/clear-browser-storage.mjs'
import { agentInk } from '../../../api/common/agent-colors.mjs'

// What stands in the tray under the message box: loaded the first time it is open.
const PlayPreview = lazy(() => import('../PlayPreview.jsx'))
PlayPreview.what = 'The presentation'
const AskTools = lazy(() => import('../AskTools'))
AskTools.what = 'Tools'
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
// "What can this do?": what the board does by itself, then each thing to say to it.
const boardAnswer = async (board, actor) => {
  const [{ whatItDoes }, lib] = await Promise.all([import('../../../api/common/board-says.mjs'), libraryModule()])
  return { reply: whatItDoes(board), moves: lib.boardMoves(board, actor) }
}
// "Add a retro" typed on a slate that holds 8 boards (the most for now): the same question the Add buttons ask.
// Designs beside the board (design/useDesignTalk.jsx, design/beside-board.mjs), handed in where the studio is on.
// A preview does not outlive the page: its turn is kept as one that can be asked again; a question that waits goes with the page.
const stored = turns => turns.filter(turn => !turn.answers && !turn.either).map(({ preview, ...turn }) => (preview ? { ...turn, content: PANE_WORDS.gone, retry: true } : turn))
// Two proposals of the board's own words, one after the other: what the second changes in the rules follows what the first did.
const bothDiffs = (a, b) => (a && b ? { ...b, from: a.from, lines: [...a.lines, ...b.lines] } : a || b)
const NO_ASK = Object.freeze({ useDesignTalk: () => NO_TALK, besideBoard: () => null })
/** What a design's answer is, as this conversation's turn: its cards stand under it (design), or an action's card does (routed). */
const designTurn = (id, { reply, attach, failed }) => ({ role: 'assistant', id, content: reply || '', ...(attach?.type === 'design' ? { design: true } : attach ? { routed: attach } : {}), ...(failed && { retry: true }) })
const newSlateTurnOf = (lib, id, said) => ({ ...lib.newSlateTurn(lib.catalogEntry(id)), opens: said })
// A library entry on a slate that holds 8 boards opens on a new slate, with its add message as the
// new slate's opening message. Below that it is added beside the boards here (boards S4a).
// Beside Keep changes: the agent's own example is asked about as theirs to keep (growth tick 25); any other preview is kept, or changed by what is said next.
// The board's ready-made example (growth tick 60) is asked about as that, never as one the agent made.
const exampleKeepAsk = fallback => (fallback ? STARTER_COPY.fallbackKeep : STARTER_COPY.autoKeep)
const KEEP_OR_SAY = 'Keep it, or say what to change.'
const keepAsk = (example, fallback = false) => (example ? exampleKeepAsk(fallback) : KEEP_OR_SAY)
// The app's own "start this as a new slate": a same-origin navigation, so there is no trusted referrer. Mark the exact
// words (trimmed, as readCreationBrief will hand them to OpenBriefTalk) so they run at once this once; OpenBriefTalk
// reads and removes the mark. Any other #brief load still waits.
const onNewSlate = say => { markOwnBrief(String(say).trim()); window.location.assign('/new#' + new URLSearchParams({ brief: say }).toString()) }

// A turn of the plain slate's chat, as this panel keeps it.
const turnsOf = turn => [...(turn.message ? [{ role: 'user', content: turn.message, ...(turn.quiet && { quiet: true }), ...(turn.files && { files: turn.files, ...(turn.shownFiles && { shownFiles: true }) }) }] : []), { role: 'assistant', ...(turn.id && { id: turn.id }), content: turn.reply }]
// A slate that was a drawing before it gained its workshop has one conversation: the turns kept
// while it was only a drawing come first.
// justMade: its board landed a moment ago (useLanded.jsx): what was said for it, on the panel before this one, comes after what is kept.
function loadHistory(key, drawingKey, keep, { justMade = false } = {}) {
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(saved) && !justMade) return keep(saved.filter(turn => turn && ['user', 'assistant'].includes(turn.role) && typeof turn.content === 'string'))
    const drawn = JSON.parse(localStorage.getItem(drawingKey))
    const rows = (Array.isArray(saved) ? saved : []).filter(turn => turn && ['user', 'assistant'].includes(turn.role) && typeof turn.content === 'string')
    if (Array.isArray(drawn)) return keep([...rows, ...drawn.filter(turn => typeof turn?.message === 'string' && typeof turn?.reply === 'string' && !(turn.id && rows.some(row => row.id === turn.id))).flatMap(turnsOf)])
    if (rows.length) return keep(rows)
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
// `planned`: the drawing the start page's plan asked for, in the plan's own words (options.startTalk.drawBrief). In any language, and
// however often it is asked again, those words are drawn on the slate: nothing here reads them as a change to a board.
// `canvasBar`: while the conversation is out of sight (closed with a preview waiting, or covered by the settings), the
// element over the canvas where the preview's own Keep and Discard are drawn (PreviewBar); `onOpen` brings it back. `away`: it was closed
// (nobody talks with it then).
const NO_NODES = () => ''
export default function WorkshopConversation({ board: shown, boards: all, onChangeBoard, onDeleteBoard = null, onKept, onKeeping = null, shareId, onClose, onPreview, onStay = null, readNodes, library = null, firstRun = null, isOwner = true, creationBrief = null, planned = null,
  canvasBar = null, away = false, onOpen = null, onCanvasKey = null, selection: pressedOn = null, slateNow = null, readFrame = null, arrived = null }) {
  const { useDesignTalk, besideBoard } = held.ask ?? NO_ASK
  // The talk this slate began with (its first words, what was asked, the plan): the beginning of this same conversation.
  const began = useBegan(shareId)
  const boards = all?.length ? all : [shown]
  // The board a person picked for a message ("Which board?"), until another is focused or selected.
  const [picked, setPicked] = useState(null)
  const board = boards.find(item => item.preview) ?? boards.find(item => item.focus) ?? boards.find(item => item.selection)
    ?? boards.find(item => item.boardId === picked) ?? shown
  const { model, revision, preview, setPreview, selection, save, toCanvas, reshape: saveReshape } = board
  const full = boards.length >= MAX_BOARDS
  const map = Boolean(model.lanes[0].station)
  const ofPlan = words => Boolean(planned) && words === planned
  const storageKey = (map ? 'slatebox-map-studio:' : 'slatebox-workshop-studio:') + Meteor.userId() + ':' + shareId
  const keep = turns => turns.slice(-2 * TALK_KEPT).map(({ role, content, files, shownFiles, quiet, preview: shownHere, answers, batch, either, stopped, catalog, opens, adds, boards: asked, again, choices, pay, feedback, example, routed, pendingPreview, kept, agent, chip, id, design: ofDesign, retry, signIn, sent }) => ({ role, content: role === 'user' ? content : content.slice(0, map ? 800 : 1000),
    // The files sent with it; words of the page's own (the plan's drawing), sent and never shown; the turn a preview stands in; a question
    // of Slatebox's with answers to tap (its files wait with it); a preview that has to be answered first; a stop.
    ...(Array.isArray(files) && { files: files.filter(f => typeof f?.name === 'string').slice(0, 10).map(f => ({ name: f.name.slice(0, 120), kind: String(f.kind || ''), ...(typeof f.id === 'string' && { id: f.id }) })), ...(shownFiles === true && { shownFiles: true }) }),
    // (sent: a pasted diagram's own text, where the talk shows only that there was one)
    ...(role === 'user' && typeof sent === 'string' && { sent: sent.slice(0, MESSAGE_MAX) }),
    ...(quiet === true && { quiet: true }), ...(shownHere === true && { preview: true }), ...(answers && { answers, batch }), ...(either && { either }), ...(stopped === true && { stopped: true }),
    // A reply about a design: its own cards stand under it, found by its id; Try again, and Sign in, under the newest reply.
    ...(typeof id === 'string' && { id: id.slice(0, 40) }), ...(ofDesign === true && { design: true }), ...(retry === true && { retry: true }), ...(signIn === true && { signIn: true }),
    // An invited agent's answer: its turn carries its name and colour, as on a plain slate's Ask Slatebox (agentOfTurn).
    ...(role === 'assistant' && agentOfTurn(agent) && { agent: agentOfTurn(agent) }),
    // One of its changes waits in its details, seen by this person only: the turn opens them.
    ...(role === 'assistant' && typeof chip === 'string' && chip && { chip }),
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
  const spoken = turns => turns.map(turn => ({ role: turn.role, content: agentHeard(turn) })).filter(turn => turn.content?.trim()).slice(map ? -8 : -10)
  // A preview does not outlive the page: a turn still waiting for Keep when it was left was never kept.
  const [history, setHistory] = useState(() => loadHistory(storageKey, 'slatebox:native-chat:' + Meteor.userId() + ':' + shareId, turns => keep(settlePreviewTurns(turns, 'discarded')), { justMade: landedOn(shareId)?.kind === 'board' && landedOn(shareId).phase === 'coming' }))
  const [request, setRequest] = useAskDraft(shareId)
  // Feedback said here ("feedback: …", "I wish Slatebox could …") is answered with a card to send, never an agent call.
  const openFeedback = useSetAtom(feedbackOpenAtom)
  const [access, setAccess] = useState(null)
  const [error, setError] = useState('')
  // Few of today's free agent requests left (or none): said under the conversation after the agent answers.
  const [agentLeft, checkAgentLeft] = useAgentLeft(shareId)
  const askedAgent = useRef(false)
  const viaAgent = (call) => { askedAgent.current = true; return call }
  const [busy, setBusy] = useState(false)
  // A drawing proposal from the slate's own conversation: notes or steps to add beside the workshop.
  const [drawing, setDrawing] = useState(null)
  // what was discarded last, as long as the page is here ({ drawing } or { preview, trail, turn, put })
  const [dropped, setDropped] = useState(null)
  // The drawing whose next take or change is being made (DrawingPicks): Keep waits for it.
  const [redrawingId, setRedrawingId] = useState(null)
  const redrawing = Boolean(drawing) && redrawingId === drawing.id
  // Of the board's own preview: what it was made of (`message`, `whole`), and the one before the last change said about it.
  const [trail, setTrail] = useState(null)
  useEffect(() => { if (!preview) setTrail(null) }, [Boolean(preview)])
  // The message on its way: shown at once, whatever comes of it.
  const [sending, setSending] = useState(null)
  // Drafting this request is past this month's included amount (or needs Slatebox Pro); the notice offers the way on.
  // A refusal the pay sheet answers (Get Pro, top up…), with the message it refused, to send again after.
  const [payRefusal, setPayRefusal] = useState(null)
  // The previews, a request on its way, one refused for now, and words back in the box are only on this page.
  useReleaseHold(drawing || busy || payRefusal || request.trim() || boards.some(item => item.preview))
  // A guest's refused request (kept as payRefusal, error 'guest') runs again, once, as soon as they save their work.
  useRerunWhenSaved(isGuestRefusal(payRefusal) ? payRefusal : null, pending => submit(pending.message, null, { quiet: pending.quiet }))
  // The library view in place of the conversation, and "What can this do?" for this board.
  const [playing, setPlaying] = useState(null)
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
  // (saying: what is asked for now, for the chat that may take this one's place; onWay: its answer)
  const hand = useHandOver(shareId), saying = useRef(null), onWay = useRef(null)
  const input = useRef(null)
  // the next message, begun on the start page while this board was made, is written on here
  useEffect(() => handNext({ box: () => input.current, set: setRequest }), [])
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
  const openAgentDetails = useSetAtom(openAgentAtom)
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
  // (false, or why Keep can't take it: conversation-preview.mjs KEEP_WHY. It stays in the talk either way.)
  const [drawingStale, setDrawingStale] = useState(false)
  // While a Keep is saved, what it adds may reach this page before its answer does: that is no one else's change.
  const keepingDrawing = useRef(false)
  useEffect(() => {
    setDrawingStale(false)
    if (!drawing || !readNodes || drawing.before === undefined) return undefined
    const check = () => { try { if (!keepingDrawing.current && readNodes() !== drawing.before) setDrawingStale('stale') } catch { /* The slate is still loading. */ } }
    check()
    const timer = setInterval(check, 600)
    return () => clearInterval(timer)
  }, [drawing])
  // The page was loaded again while it waited: it waits again, in its own turn.
  useWaitingPreview({ panel: 'board', shareId, draft: drawing, readNodes: readNodes ?? NO_NODES, free: () => !drawing && !preview && !running.current, put: (kept, nodes) => {
    setHistory(prev => (prev.some(turn => turn.role === 'assistant' && turn.id === kept.turn) ? keep(prev.map(turn => (turn.role === 'assistant' && turn.id === kept.turn ? { role: 'assistant', id: turn.id, content: '', preview: true } : turn))) : keep([...prev, { role: 'assistant', id: kept.turn, content: '', preview: true }])))
    setDrawing({ ...kept, before: nodes })
  } })
  // the words when a preview was charged as it was shown (shownPreview.js)
  const charged = drawing?.charged || ''
  const aloud = useRef(false) // a voice session asked: it hears of its preview at once, whoever looks at this tab
  // Designs beside the board, as on a slate of plain notes: what is selected, what a sentence does to it, the cards under its
  // reply. A page is spoken about without being pressed only while the talk is about designs: else the board is.
  const talkingDesign = Boolean(history.findLast(turn => turn.role === 'assistant')?.design)
  const design = useDesignTalk({ onLeave: hand.leaves, onAgent: message => askDesign(message, 'talk', content => ({ role: 'user', content }), 0, true), shareId, slateNow, readNodes, selection: pressedOn, readFrame, busy, drafted: Boolean(drawing), onKeeping, onStay: () => onStay?.(), onKeep: kept => onKept?.(kept), onLanded: one => landed.put(one),
    nearby: talkingDesign && !board.focus && !board.selection,
    onTurn: (id, said) => setHistory(prev => keep(prev.map(turn => (turn.role === 'assistant' && turn.id === id ? { ...turn, retry: false, content: said.reply || turn.content, ...(said.attach?.type === 'design' && { design: true, routed: null }) } : turn)))) })
  // What was made on an empty slate of theirs is on it at once (useLanded.jsx): a board, or the drawing asked for with the start page's boards.
  const [landing, setLanding] = useState(null)
  const landed = useLanded({ shareId, readNodes: readNodes ?? NO_NODES, board: boards[0] ?? null, step: onCanvasKey, busy: Boolean(busy || drawing || preview),
    say: ({ turn }, content) => setHistory(prev => keep(prev.map(row => (row.role === 'assistant' && row.id === turn ? { ...row, content, retry: false } : row)))),
    ask: ({ turn }) => { const at = history.findIndex(row => row.role === 'assistant' && row.id === turn), words = at > 0 ? history[at - 1] : null; return words?.role === 'user' ? submit(words.content, null, { anew: true, fresh: true, ...(words.quiet && { quiet: true }), ...(words.files?.some(file => file.id) && { files: words.files, ...(words.shownFiles && { shownFiles: true }) }) }) : undefined } })
  // The board of this chat may be on the page before the plain slate's chat, which asked for it and has given way, heard that it landed:
  // what that chat says of it then, and the words it was asked with, stand here too, with Undo under them.
  const landedSeen = useRef(landedOn(shareId))
  useEffect(() => {
    const one = landed.on
    if (one === landedSeen.current) return
    landedSeen.current = one
    if (one?.kind === 'board') setHistory(prev => (prev.some(turn => turn.id === one.turn) ? prev.map(turn => (turn.id === one.turn ? { ...turn, content: one.reply } : turn)) : keep([...prev, ...(one.said && wordsBelong(one.who, Meteor.userId()) ? turnsOf(one.said) : [])])))
  }, [landed.on, landed.on?.phase])
  // A drawing proposal is drawn on the canvas while it waits for Keep or Discard.
  useEffect(() => { onPreview?.(landing ? { canvas: landing, landing: true } : drawing?.canvas && drawingStale !== 'stale' ? { canvas: drawing.canvas } : design.canvas ? { canvas: design.canvas } : null) }, [landing, drawing, drawingStale, design.canvas])
  useEffect(() => () => onPreview?.(null), [])

  useEffect(() => {
    mounted.current = true
    Meteor.callAsync('workshops.account', { shareId }).then(result => {
      if (mounted.current) setAccess(Boolean(result.canGenerate))
    }).catch(() => {
      if (!mounted.current) return
      setAccess(false)
      setError('Canvas AI could not be reached. You can still describe a change and preview it.')
    })
    return () => { mounted.current = false }
  }, [map])
  // (a page drawn once more after a Sign out keeps nothing, and nobody else's page keeps theirs)
  const whose = useRef(null)
  whose.current ??= ownerOf(Meteor.userId())
  useEffect(() => {
    if (!wordsBelong(whose.current, Meteor.userId())) return
    try { keepRows(localStorage, storageKey, stored(history), 2 * TALK_KEPT) } catch { /* Private browsing can block storage. */ }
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
    const { reply, moves: does } = await boardAnswer(model, actor)
    append({ role: 'user', content: question }, { role: 'assistant', content: reply })
    setMoves(does)
    return reply
  }
  // The slate's own conversation: what a slate without a workshop does with a message.
  // Where designs are on, a design may be what it makes: made in steps, chosen and landed as on a slate of plain notes.
  // page: the words are about a design (the page in view goes along); does: what a sentence already chose to change on it;
  // id: the turn the reply will be. files: the ids of what was sent with the words. revise: the preview that waits, to be changed by them.
  // The talk as pairs of what was said and answered; a preview that waits is what its card says.
  function heldTurns() {
    const turns = [], replyOf = turn => (turn.preview && !turn.content && drawing?.turn === turn.id ? previewSaid(drawing, drawingHeading(drawing)) : agentHeard(turn))
    for (let i = 0; i + 1 < history.length; i++) {
      if (history[i].role === 'user' && history[i + 1].role === 'assistant' && history[i].content && !history[i + 1].answers && replyOf(history[i + 1])) turns.push({ ...(history[i].files?.length && { files: true }), message: history[i].content, reply: replyOf(history[i + 1]) })
    }
    return turns
  }
  async function drawOnSlate(message, { page = false, does = null, id = 'turn-' + Date.now(), files = null, revise = null } = {}) {
    const turn = asked.current, talk = page || revise ? null : saying.current, under = talk?.under
    const turns = heldTurns()
    // Notes and steps for the slate are drawn through exec (canvasConversation.*); an interactive
    // route keeps its own methods (nativeCanvas.*).
    const via = under ? under.via : revise ? revise.via : page || files?.length || ofPlan(message) || answersIt(openIn(turns), message) || nativeRequestKind(message) === 'draw' ? 'canvasConversation' : 'nativeCanvas'
    const about = { ...(!revise && !does && noNotes(readNodes?.()) && { lands: Random.id() }), ...(design.on && via === 'canvasConversation' && await seenHere({ page, does })), ...(files?.length && { files }), ...(revise && { revise: revise.id }) }
    let before
    try { before = readNodes?.() } catch { /* Checked again on Keep by the server. */ }
    // (another chat's, when it gave way to this one: useHandOver.js)
    const answer = viaAgent(under ? under.answer : withPreview(shareId, revise, () => askNamed(shareId, (name) => Meteor.callAsync(via + '.preview', shareId, message, talkSent(turns, { lost: history.length >= 2 * TALK_KEPT }),
      // The board in focus is context for nativeCanvas only: canvasConversation takes a card, lane, line or notes
      // (chat-selection.mjs validSelection) and refused { kind: 'board' } with "Reload the conversation".
      selected ? { kind: context.kind, label: selected.label.slice(0, 120) } : context?.kind === 'board' && via === 'nativeCanvas' ? { kind: 'board', label: model.title.slice(0, 120) } : null, { ...about, ask: name }, ...(via === 'canvasConversation' ? [{ teamId: pageTeam() }] : [])), about.lands)))
    onWay.current = talk ? hand.begin({ text: message, ...talk.run, via, answer }) : null
    if (await hand.overtaken(onWay.current)) return { over: true }
    const ready = await answer
    // (canceled meanwhile: not sent, and dropped by who asked)
    const draft = await shownPreview(shareId, ready, { here: () => mounted.current && running.current && turn === asked.current, aloud: aloud.current })
    if (draft?.tellShown) return { drawing: { ...draft, via } }
    if (design.on && (draft.run || draft.action || draft.drawing?.on)) { const out = await design.take(draft, { turn: id, message }); if (out.left && await hand.overtaken(onWay.current)) return { over: true }; return { design: { id, ...out, reply: withLeftOut(out.reply, draft.files) } } }
    // A question answered in words: nothing to keep.
    if (draft.reply) return { reply: withLeftOut(draft.reply, [...(draft.files ?? []), ...saidLeft(draft)]), ...(typeof draft.suggestion?.actionId === 'string' && { suggestion: draft.suggestion.actionId }) }
    // Nothing in it: said plainly, never offered to keep.
    if (previewIsEmpty(draft)) return { nothing: true }
    return { drawing: { ...draft, message: revise?.message ?? message, via, canUndo: draft.before === true, before } }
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
        await loadGrammar()
        return boardAnswer(model, actor)
      }
      try { return { ...proposeDirectMapEdit(model, message, context ?? undefined), revision } } catch (err) {
        if (err.code !== 'not-understood') return refusedDrawing(err, message)
        if (mayBeDrawingHere(message)) return drawOnSlate(message)
        if (asksForSlateDrawing(message, model)) return drawOnSlate(message)
        if (access) return viaAgent(askNamed(shareId, (ask) => Meteor.callAsync('workshops.mapChat', { shareId, ask, revision, message, history: spoken(history), ...(context && { selection: context }), ...boardOf(board) })))
        return drawOnSlate(message)
      }
    }
    // This board's own sentences first (its lanes, cards and rules), then the library: "What can this
    // do?", "Add a retro" (it opens on a new slate) and "what can I add?", all answered here, with no AI call.
    const understood = await loadGrammar()
    if (asksWhatElse(message)) {
      return boardAnswer(model, actor)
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
      const answer = await viaAgent(askNamed(shareId, (ask) => Meteor.callAsync('workshops.laneChat', { shareId, ask, revision, selection: context, message, history: spoken(history), ...boardOf(board) })))
      const named = answer?.recommend && lib?.catalogEntry(answer.recommend.component)
      if (named && !answer.workshop) return { reply: answer.reply, catalog: [named.id], adds: named.addSay[0] }
      // The agent said the request is not about this board, or made only a new name of it that nobody asked for ("AWS architecture
      // for an e-commerce site" renamed the launch plan, 2026-12-05): the slate draws it beside the board, so it never ends in a
      // refusal. Any other answer in words is the answer.
      if (drawnInstead(answer, message, model)) return drawOnSlate(message)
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
        if (access) return viaAgent(askNamed(shareId, (ask) => Meteor.callAsync('workshops.mapChat', { shareId, ask, revision: target.revision, message, history: spoken(history), ...(at && { selection: at }), ...boardOf(target) })))
        return drawOnSlate(message)
      }
    }
    await loadGrammar()
    try { return { ...proposeLaneReply(other, message, at, actor), revision: target.revision } } catch (err) {
      if (err.code === 'drawing') return drawOnSlate(message)
      if (err.code !== 'not-understood') throw err
      if (!access || mayBeDrawingHere(message)) return drawOnSlate(message)
      return viaAgent(askNamed(shareId, (ask) => Meteor.callAsync('workshops.laneChat', { shareId, ask, revision: target.revision, selection: at, message, history: spoken(history), ...boardOf(target) })))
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
      if (mounted.current && waitsOnChip(result)) setHistory(prev => keep(prev.map((turn, i) => (i === prev.length - 1 ? { ...turn, chip: agent.agentId } : turn))))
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
  const draftWait = useDraftWait((said, chosenId, more, waits) => submit(said, chosenId, { ...more, notFeedback: true, waits }))
  // quiet: the words are the page's own (the plan's drawing), sent and never shown as something the person said. batch: the files sent
  // with it (useChatFiles take). fresh: made anew, whatever waits. press: something picked, so with a preview waiting it is another
  // thing, never words about the preview. While a preview waits, what is written changes it, and it can be kept until the new one is there.
  const sendingNo = useRef(0)
  const waitingWords = draftWait.left > 0 && draftWait.request ? { said: draftWait.request[0], more: draftWait.request[2] ?? {} } : null
  async function submit(said, chosenId = null, more = {}) {
    const words = said.trim()
    if (!words || locked || running.current || access === null) return undefined
    // A drawing still waiting out the draft burst gives way to this newer request: never a countdown left frozen.
    if (waitingWords && !more.waits) append({ role: 'user', content: waitingWords.said, ...(waitingWords.more.quiet && { quiet: true }) }, { role: 'assistant', content: DRAFT_WAIT_GAVE_WAY })
    draftWait.drop()
    const no = ++sendingNo.current
    setSending({ said: more.shown ?? words, chosenId, more, example: starterAsk.current?.text === words })
    setError('')
    try { return await runWords(words, chosenId, more) } finally { if (sendingNo.current === no && mounted.current) setSending(null) }
  }
  // A pasted diagram, on the slate at once beside the board, as its importer draws it: no agent, nothing counted, one step to undo.
  // The words beside it are asked next, about that drawing; what the importer cannot read is said with its line, and the agent tries.
  // Stop does not reach the importer: its turn says so (cancel), then what came of it, and Try again has the diagram's own text.
  const pasting = useRef(null)
  function pasteStopped(id, out, { said, batch }) {
    if (!out?.ok && batch) batch.back(chatFiles)
    const told = out?.ok ? { content: PANE_WORDS.pasteLanded(out.then, out.board), retry: Boolean(out.then) } : { content: PANE_WORDS.stopped, retry: !batch }
    setHistory(prev => {
      const at = prev.findIndex(turn => turn.role === 'assistant' && turn.id === id), next = [...prev]
      if (at < 1) return prev
      next.splice(at - 1, 2, { ...prev[at - 1], sent: out?.ok ? out.then : said }, { ...prev[at], ...told })
      return keep(next)
    })
  }
  async function putPasted(paste, { said, batch, more }) {
    const turn = ++asked.current, had = more.under?.had ?? readNodes?.()
    const saying = (words, about = {}) => setSending(now => now && { ...now, said: words, more: { ...now.more, ...about } })
    saying(more.shown)
    running.current = true
    setBusy(true)
    const id = 'paste-' + Date.now()
    pasting.current = id
    // (a chat that takes this one's place meanwhile goes on with that very import: under)
    const answer = more.under ? more.under.answer : importPasted(paste, (...args) => Meteor.callAsync(...args), { shareId, onKeeping })
    const going = hand.begin({ text: said, shown: more.shown, paste, batch, had, answer })
    let out
    try {
      out = await answer
      if (await hand.overtaken(going)) return undefined
      if (out.ok && out.then && readNodes) await drawnHere(readNodes, had)
      if (await hand.overtaken(going)) return undefined
    } finally { if (pasting.current === id) pasting.current = null; if (turn === asked.current) { running.current = false; if (mounted.current) setBusy(false) } }
    hand.done(going)
    if (turn !== asked.current) { pasteStopped(id, out, { said, batch }); return undefined }
    // they left the chat, and no other one came: what became of it stands there when they are back, and nothing more is asked
    if (!mounted.current) {
      if (wordsBelong(whose.current, Meteor.userId())) try { keepRows(localStorage, storageKey, stored(keep([...history, { role: 'user', content: more.shown, sent: said }, { role: 'assistant', content: pasteLeft(out) }])), 2 * TALK_KEPT) } catch { /* Private browsing can block storage. */ }
      return undefined
    }
    if (isGuestRefusal(out.refused)) {
      append({ role: 'user', content: more.shown }, { role: 'assistant', content: out.refused.reason, pay: true })
      setPayRefusal({ ...out.refused, message: batch ? batch.pasted : said })
      return { text: out.refused.reason, ok: false }
    }
    const reply = out.refused ? out.refused.reason || 'That did not work. Try again.' : out.ok ? out.reply : `${out.reply} ${PANE_WORDS.agentTries}`
    append({ role: 'user', content: more.shown }, { role: 'assistant', content: reply })
    saying(out.then || said, { quiet: true })
    if (out.refused) { if (!batch) setRequest(now => (now.trim() ? now : said)); return { text: reply, ok: false } }
    if (out.ok) return out.then ? runWords(out.then, null, { quiet: true, alone: true, apart: true }) : replyAnswer(reply)
    return runWords(batch ? [paste.title, paste.words || PANE_WORDS.drawDiagram].filter(Boolean).join('\n') : said, null, { quiet: true, apart: true, tried: true, ...(batch && { batch }) })
  }
  async function runWords(said, chosenId, more) {
    // the plan's own drawing: a thing of its own on the slate, whatever its words are like (said here once, for every reader below)
    if (!chosenId && !drawing && !preview && (more.under || ofPlan(said))) more = { ...more, notFeedback: true, fresh: true, apart: true }
    const { notFeedback = false, waits = 0, quiet = false, batch = null, fresh = false, press = false } = more
    // going on with what landed is their word that it stays: what waited for that (the save card, Bring a teammate) may ask now
    if (!more.anew) { if (['here', 'changed'].includes(landed.on?.phase)) markAgentKept(shareId); landed.over() }
    const waitsNow = fresh ? null : drawing ?? preview
    // The agent's own example (AgentStarters' auto run): its request is the agent's turn, never one the person typed.
    const byAgent = starterAsk.current?.text === said
    let sentFiles = more.files ?? batch?.files ?? null
    // (more.shown: what they said, where more than that is sent: a "yes" goes with the question it answers)
    const userTurn = content => ({ role: 'user', content: content === said && more.shown ? more.shown : content, ...(byAgent && { example: true }), ...(quiet && { quiet }), ...(sentFiles && { files: sentFiles, ...(more.shownFiles && { shownFiles: true }) }) })
    // Another thing asked for while a preview waits: what waits is decided first, their words wait with it.
    // a diagram they pasted goes to its importer, beside the board (tried: it could not read it, and the agent does; under: another chat's, its answer on its way: the importer's, or the agent's)
    const paste = more.under ? more.under.paste ?? null : locked || more.tried || more.files || byAgent ? null : pasteIn(said === batch?.pasted ? '' : said, batch)
    if (paste) more = { ...more, shown: pastedShown(paste) }
    const thing = waitsNow && (press || paste || (batch && placesApart(said, batch.files)) ? 'go on' : drawing ? otherThing(said, [drawing.title, drawingHeading(drawing)].join(' ')) : null)
    if (thing) {
      append(userTurn(said), { role: 'assistant', content: PANE_WORDS.either('this'), either: { next: thing === 'go on' ? thing : 'make the ' + thing, said, chosenId, more: thing === 'go on' ? more : { ...more, apart: true } } })
      return replyAnswer(PANE_WORDS.either('this'))
    }
    if (paste) return putPasted(paste, { said, batch, more })
    const first = chosenId || batch || byAgent || more.under ? null : design.keepFirst(said)
    if (first) { append(userTurn(said), { role: 'assistant', content: first }); return replyAnswer(first) }
    if (!waitsNow && !batch && askedWhatYouDo(said)) {
      append(userTurn(said), { role: 'assistant', content: PANE_WORDS.can })
      return replyAnswer(PANE_WORDS.can)
    }
    if (!notFeedback && !chosenId && !batch && !waitsNow && isFeedbackRequest(said)) {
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
    if (!chosenId && !byAgent && !fresh && agents.length) {
      const route = routeMessage(said, { agents, replyingTo })
      setReplyingTo(route.replyingTo)
      if (route.kind === 'agent' && sentFiles) { append(userTurn(said), { role: 'assistant', content: PANE_WORDS.agentFiles(route.agent.name) }); return replyAnswer(PANE_WORDS.agentFiles(route.agent.name)) }
      if (route.kind === 'agent') return askAgent(route, said, userTurn)
    }
    // "Delete this board": the page's own delete, as its menu does it (it asks first where others worked on it).
    const away = onDeleteBoard && !byAgent && !batch && !fresh ? boardAwayAsked(boards, said, chosenId ? boards.find(item => item.boardId === chosenId) : null) : null
    if (away && waitsNow) { append(userTurn(said), { role: 'assistant', content: BOARD_AWAY_WORDS.waits }); return replyAnswer(BOARD_AWAY_WORDS.waits) }
    if (away?.ask) {
      append(userTurn(said), { role: 'assistant', content: whichBoard(away.ask), boards: away.ask.map(item => ({ id: item.boardId, title: item.model.title })), again: said })
      return replyAnswer(whichBoard(away.ask))
    }
    if (away) {
      append(userTurn(said))
      running.current = true
      setBusy(true)
      const reply = await onDeleteBoard(away.board).finally(() => { running.current = false })
      if (!mounted.current) return undefined
      setBusy(false)
      append({ role: 'assistant', content: reply })
      return replyAnswer(reply)
    }
    // Files: they have to be there first; what is done with them is the slate's own conversation's.
    let fileIds = more.files?.map(file => file.id).filter(Boolean) ?? null
    if (batch) {
      const turn = ++asked.current
      running.current = true
      setBusy(true)
      const there = await batch.ready().catch(() => null)
      running.current = false
      if (mounted.current) setBusy(false)
      if (!mounted.current || turn !== asked.current) return undefined
      if (!there) {
        batch.back(chatFiles)
        if (said !== PANE_WORDS.hereIs(batch.names)) setRequest(now => (now.trim() ? now : more.shown ?? said))
        sentFiles = null
        append(userTurn(said), { role: 'assistant', content: PANE_WORDS.notUploaded(...batch.missing()) })
        return { text: PANE_WORDS.notUploaded(...batch.missing()), ok: false }
      }
      fileIds = there.map(file => file.id)
      sentFiles = there.map(({ id, name, kind }) => ({ id, name, kind }))
    }
    // their words may be the answer to what was asked about a file, or speak of it: it goes along
    const passed = fileIds || more.alone || chosenId || byAgent || press || quiet ? null : filesAlong(history.flatMap((turn, i) => (turn.role === 'assistant' ? [{ files: history[i - 1]?.role === 'user' ? history[i - 1].files : null, reply: turn.content }] : [])), said)
    if (passed) { fileIds = passed.files.map(file => file.id); sentFiles = passed.files; more = { ...more, shownFiles: true } }
    const withFiles = Boolean(fileIds?.length)
    // A design, beside the board: a new one, or what is said of the one there is (design/beside-board.mjs).
    if (design.on && !chosenId && !byAgent && !withFiles && !waitsNow && !more.under) {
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
    if (!chosenId && !withFiles && !fresh) {
      running.current = true
      try {
        // the board's own sentences first load, so a slate control the board reads itself ("turn on the grid") stays the board's
        await loadGrammar()
        const routed = await intentRouter.current.route(said, { board: model, boardOwns: boardReads, onSlate: slateAgentsForIntents(agents) })
        if (routed) {
          const out = await intentRouter.current.answer(routed, { typed: !byAgent, session: cardHost.session, context: routedContext })
          if (!mounted.current) return undefined
          append(userTurn(said), { role: 'assistant', content: out.reply || 'Here it is.', ...(out.attach && { routed: out.attach }) })
          return replyAnswer(out.reply || 'Here it is.')
        }
      } catch (err) {
        append(userTurn(said), { role: 'assistant', content: err.reason || err.message || 'Could not open that. Try again.', retry: true })
        return { text: err.reason || err.message || 'Could not open that. Try again.', ok: false }
      } finally { running.current = false }
    }
    // "Add a retro": a library entry, added beside the boards (no board to choose).
    const lib = await libraryModule().catch(() => null)
    const add = withFiles || waitsNow || more.under ? null : lib?.catalogAddRequest(said)
    if (add && full) { const turn = newSlateTurnOf(lib, add.id, said); append(userTurn(said), { role: 'assistant', content: turn.content, opens: turn.opens }); return replyAnswer(turn.content) }
    // Which board the message is about (focus, selection, named, the only one), or the chat asks.
    const slateOnly = withFiles || Boolean(waitsNow)
    const chosen = chosenId ? boards.find(item => item.boardId === chosenId) : null
    // Notes, a drawing or a question for the slate itself goes to the slate: only a board change asks "Which board?".
    // (what was asked for beside a preview that waited is a thing of its own: never a change to one of the boards)
    // (and so does an answer to "Take it off or leave it on?")
    const picking = add || slateOnly ? { board, message: said } : more.apart || answersIt(openIn(heldTurns()), said) ? { slate: true, message: said } : pickBoard(boards, said, chosen, nativeRequestKind(said))
    if (picking.ask) {
      append(userTurn(said), { role: 'assistant', content: whichBoard(picking.ask), boards: picking.ask.map(item => ({ id: item.boardId, title: item.model.title })), again: said })
      return replyAnswer(whichBoard(picking.ask))
    }
    const target = picking.board ?? board
    const message = picking.message
    // A launch plan, pipeline or budget in their words is built by its readers (beside the board, or in place
    // of an untouched first-run board), never sent to the board's own sentences or an agent.
    const onSlate = Boolean(add || withFiles || (waitsNow && drawing) || picking.slate || (!waitsNow && nativeRequestKind(said) === 'board'))
    if (chosen) setPicked(chosen.boardId)
    if (!onSlate && !waitsNow && target.focus && asksWhatElse(message)) return replyAnswer(await whatCanItDo(message))
    running.current = true
    const turn = ++asked.current
    setBusy(true)
    setError('')
    setPayRefusal(null)
    askedAgent.current = false
    // The agent's own example (growth tick 60): asked once more on a refusal, no change or an error, then the board's
    // ready-made example, so it always ends in a preview (runExample).
    const byExample = byAgent ? starterAsk.current : null
    // All that was said about a preview, to make it again from: never cut, and what no longer goes along is said (`left`).
    const whole = waitsNow ? wholeOf(waitsNow === drawing ? drawing : trail, said) : said
    let left = more.left ?? 0
    const made = () => {
      const all = fitWhole(whole)
      if (!all) throw new Error(PANE_WORDS.tooMuch)
      left = all.left
      return all.text
    }
    // A preview on the slate is changed by the server; one that no longer fits the slate or is no longer held there, or a design made in steps, is made again from
    // everything that was said. A board's own preview takes the sentence as the board itself would (changeProposal).
    const revise = waitsNow && waitsNow === drawing && !drawingStale && !drawing.run ? drawing : null
    saying.current = waitsNow ? null : { under: more.under, run: { shown: more.shown ?? said, quiet, files: sentFiles, shownFiles: more.shownFiles === true } }
    const ask = text => (revise ? drawOnSlate(said, { files: fileIds, revise }).catch(err => { if (['stale', 'gone'].includes(err.error)) return drawOnSlate(made(), { files: fileIds }); throw err })
      : withFiles || (waitsNow && drawing) ? drawOnSlate(waitsNow ? made() : said, { files: fileIds }) : waitsNow ? changeProposal(said, made)
      : onSlate ? drawOnSlate(text) : propose(text, target))
    try {
      let proposal
      if (byExample) proposal = await exampleRun(byExample, ask, onSlate ? said : message, target)
      else proposal = await ask(onSlate ? said : message)
      // A change the person typed that the board's agent answered in words only (audit t60: the reorg sandbox's "add two
      // made-up people, each under their manager" was explained, not drafted) is asked once more, plainly; its words stand
      // only when that try proposes nothing either. A question keeps its words (agent-starters.mjs wordsOnlyChange).
      if (!byExample && !onSlate && !waitsNow && !proposal.design && !proposal.nothing && mounted.current && turn === asked.current && wordsOnlyChange(message, proposal, { agent: askedAgent.current, model: target.model })) {
        const again = await propose(changeRetryRequest(message), target).catch(() => null)
        if (again && (again.workshop || again.drawing) && !wordsOnlyChange(message, again, { agent: true, model: target.model })) proposal = again
      }
      if (!mounted.current || turn !== asked.current) {
        // canceled while it was prepared: what it holds goes back, as on Discard
        dropCanvasPreview(shareId, proposal?.drawing?.via, proposal?.drawing?.id)
        return undefined
      }
      if (askedAgent.current) checkAgentLeft()
      // Nothing came of it: said plainly, with their words back in the box. Never a preview to keep.
      if (proposal.nothing) {
        append(userTurn(said), { role: 'assistant', content: waitsNow ? PANE_WORDS.notChanged(NOTHING_MADE) : NOTHING_MADE, retry: true })
        setRequest(now => (now.trim() ? now : more.shown ?? said))
        return { text: NOTHING_MADE, ok: false }
      }
      if (left && proposal.drawing) proposal = { ...proposal, drawing: { ...proposal.drawing, warnings: [...(proposal.drawing.warnings ?? []), { rule: 'said_left', count: left }] } }
      else if (left && proposal.reply && !proposal.workshop) proposal = { ...proposal, reply: withLeftOut(proposal.reply, [{ say: PANE_WORDS.changesLeft(left) }]) }
      if (proposal.design) { append(userTurn(said), designTurn(proposal.design.id, proposal.design)); return replyAnswer(proposal.design.reply) }
      // The agent's own example: its preview carries its kind, for the words beside Keep and the growth count.
      const example = starterAsk.current?.text === said ? starterAsk.current.kind : null
      starterAsk.current = null
      if (example && (proposal.drawing || proposal.workshop)) examplePreview(shareId, example, 'shown')
      if (example && proposal.drawing) proposal.drawing = { ...proposal.drawing, example }
      if (proposal.drawing) {
        // The preview is this turn's answer: its card stands in it. One it took the place of is named in its own turn.
        const id = 'turn-' + Date.now()
        if (proposal.drawing.lands) {
          const on = await land(proposal.drawing, { id, words: userTurn(said) })
          if (on.over) return undefined
          if (on.said) return on.said
          proposal = { ...proposal, drawing: on.waits }
        }
        settleWaiting('changed')
        append(userTurn(said), { role: 'assistant', id, content: '', preview: true })
        const was = waitsNow === drawing ? drawing : null
        setDrawing({ ...proposal.drawing, turn: id, whole, ...(was && { revised: true, before: proposal.drawing.before ?? was.before, last: proposal.drawing.canUndo ? { ...was, last: null } : null }) })
        if (preview) setPreview(null)
        return spokenDrawing(proposal.drawing)
      }
      if (proposal.suggestion) revealSuggestion(shareId, proposal.suggestion)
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
      if (left && proposal.workshop) words.reply = withLeftOut(words.reply, [{ say: PANE_WORDS.changesLeft(left) }])
      const change = proposal.workshop && waitsNow === preview ? preview : null
      if (change) settleWaiting('changed')
      append(userTurn(said), ...(answered || proposal.workshop ? [{ role: 'assistant', content: answered ? words.reply : proposalWords('Changed as you wrote it').reply, ...(proposal.workshop && { pendingPreview: true, ...(kept && { kept }) }) }] : []))
      if (proposal.workshop) setTrail({ message: change ? trail?.message ?? said : said, whole, last: change ? { preview, trail } : null })
      // A grid sheet's "print page 2" or "export a PDF": the page's own print control runs it (GridPrintButton.jsx).
      if (proposal.action?.kind === 'print') window.dispatchEvent(new CustomEvent('slatebox:grid-print', { detail: { boardId: target.boardId, pages: proposal.action.pages, pdf: proposal.action.pdf } }))
      // A card proposed as an ordinary note (`toCanvas`) is taken off the lanes by the canvas itself on Keep.
      // The preview is the target board's: focus stays on it until Keep or Discard.
      if (proposal.workshop) (change ? board : target).setPreview({ workshop: proposal.workshop, revision: proposal.revision ?? (change ? board : target).revision, summary: words.reply,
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
      // (one of an earlier message that is no longer kept is left out)
      if (err.error === 'file-gone' && ((passed && !passed.named) || more.along)) { setTimeout(() => submit(said, chosenId, { ...more, files: null, along: false, shownFiles: false, alone: true }), 0); return undefined }
      const ms = draftWait.begin(err, waits, [said, chosenId, { ...more, batch: null, files: sentFiles }])
      if (ms) return { text: draftWaitWords(ms), ok: false }
      // A look that could mean more than one ("make it pop"): two or three to choose from, as a turn, never a refusal.
      if (err.code === 'appearance-choices') {
        append(userTurn(said), { role: 'assistant', content: err.message, choices: err.choices })
        return replyAnswer([err.message, ...(err.choices || []).map(item => item.label)].join(' '))
      }
      countRefused(err)
      // Drafting this is not available to this person now (signed out, no Pro or own AI, the included amount used up, or
      // no AI on this install): said as a turn of the conversation, with the way on.
      if (['sign-in', 'guest', 'drafting-off'].includes(err.error) || isCreditRefusal(err.error)) {
        // (told to sign in: the button is right there, and their words are back in the box)
        const signIn = Boolean(err.details?.signIn)
        if (signIn || waitsNow) setRequest(now => (now.trim() ? now : more.shown ?? said))
        // A guest's turn carries Save your work (GuestSaveTurn) in place of the pay buttons.
        const pays = isCreditRefusal(err.error) || err.details?.pay || isGuestRefusal(err)
        // The refusing turn is marked: only it carries the ways on, never a later turn ("Which board?", "what can it do?").
        append(userTurn(said), { role: 'assistant', content: err.reason, ...(pays && { pay: true }), ...(signIn && { signIn: true }) })
        setPayRefusal(pays ? { error: err.error, reason: err.reason, details: err.details, message, quiet } : null)
      } else {
        const why = err.reason || err.message || 'Could not prepare this change. Try again.'
        append(userTurn(said), { role: 'assistant', content: waitsNow ? PANE_WORDS.notChanged(why) : why, retry: true })
        if (!byAgent) setRequest(now => (now.trim() ? now : more.shown ?? said))
      }
      return { text: err.reason || err.message || 'Could not prepare this change. Try again.', ok: false }
    } finally { if (turn === asked.current) { hand.done(); running.current = false; if (mounted.current) setBusy(false) } }
  }

  // A design, new or already there, as on a slate of plain notes (NativeCanvasConversation ask): what the page reads by rule is
  // done at once, the rest goes to the agent with the page it is about. → what a voice session hears, or null when it is the
  // board's or another card's after all.
  async function askDesign(said, about, userTurn, waits, byAgent = false) {
    const id = 'turn-' + Date.now(), turn = ++asked.current
    running.current = true
    setBusy(true)
    setError('')
    setPayRefusal(null)
    const here = () => mounted.current && turn === asked.current
    const answer = (...turns) => append({ ...userTurn(said), id }, ...turns)
    try {
      const changed = byAgent ? { send: said } : await design.answer(said, { turn: id })
      if (!here()) return undefined
      if (changed?.reply) { answer(designTurn(id, changed)); return replyAnswer(changed.reply) }
      if (!changed) {
        // a card (Share, Download, Connect …) before a drawing, as everywhere; and what the board reads of itself is the board's
        if (about === 'talk' && boardReads(said)) return null
        const routed = await intentRouter.current.route(said, { board: model, boardOwns: boardReads, onSlate: slateAgentsForIntents(agents) })
        if (routed || !here()) return routed ? null : undefined
      }
      const res = await drawOnSlate(changed?.send || said, { page: true, does: changed?.does ?? null, id })
      if (!here()) { dropCanvasPreview(shareId, res?.drawing?.via, res?.drawing?.id); return undefined }
      checkAgentLeft()
      if (res.design) { answer(designTurn(id, res.design)); return replyAnswer(res.design.reply) }
      if (res.reply) { answer({ role: 'assistant', id, content: res.reply }); return replyAnswer(res.reply) }
      if (res.nothing) { answer({ role: 'assistant', id, content: NOTHING_MADE, retry: true }); setRequest(now => now.trim() ? now : said); return { text: NOTHING_MADE, ok: false } }
      answer({ role: 'assistant', id, content: '', preview: true })
      setDrawing({ ...res.drawing, message: said, whole: said, turn: id })
      return spokenDrawing(res.drawing)
    } catch (err) {
      if (!here()) return undefined
      const ms = draftWait.begin(err, waits, [said, null, {}])
      if (ms) { return { text: draftWaitWords(ms), ok: false } }
      countRefused(err)
      const why = err.reason || err.message || 'Could not prepare this change. Try again.'
      const pays = isCreditRefusal(err.error) || err.details?.pay || isGuestRefusal(err), signIn = err.details?.signIn === true
      // no agent here: finished designs in their words, or how to do it by hand
      const without = await design.refused(err, said, { turn: id }).catch(() => null)
      if (!here()) return undefined
      answer(...(without ? [{ ...designTurn(id, without), ...(signIn && { signIn }) }] : []), ...(pays ? [{ role: 'assistant', content: err.reason || why, pay: true }] : without ? [] : [{ role: 'assistant', id, content: why, ...(signIn ? { signIn } : { retry: true }) }]))
      setPayRefusal(pays ? { error: err.error, reason: err.reason, details: err.details, message: said } : null)
      if (without?.keep || (signIn && !without)) setRequest(now => now.trim() ? now : said)
      return { text: without?.reply || why, ok: false }
    } finally { if (turn === asked.current) { running.current = false; if (mounted.current) setBusy(false) } }
  }

  // Leaving a proposal that is still being prepared: its answer, when it comes, is dropped. gone: the one it was to change is discarded with it.
  function cancel({ gone = false } = {}) {
    hand.done()
    asked.current++
    leaveAsks(shareId)
    neverLands(shareId)
    design.leave()
    draftWait.drop()
    running.current = false
    setBusy(false)
    // Its turn says so, with their words to send again.
    const waiting = sending ?? waitingWords
    const pastedId = pasting.current
    pasting.current = null
    if (waiting && pastedId) append({ role: 'user', content: waiting.said }, { role: 'assistant', id: pastedId, content: PANE_WORDS.stoppedPaste, stopped: true })
    else if (waiting) append({ role: 'user', content: waiting.said, ...(waiting.example && { example: true }), ...(waiting.more?.quiet && { quiet: true }) }, { role: 'assistant', content: (drawing || preview) && !gone ? PANE_WORDS.stoppedChange : PANE_WORDS.stopped, retry: true, stopped: true })
    sendingNo.current++
    setSending(null)
    requestAnimationFrame(() => input.current?.focus())
  }
  // Words about a board's preview: read as the board itself would, on what is shown; what the board cannot read goes to its agent, told
  // from the start. A move the rules refuse, a card leaving the board and a reshaped board are asked for anew.
  async function changeProposal(said, made) {
    if (!preview.override && !preview.toCanvas && !preview.reshape && !stale) {
      if (!map) await loadGrammar()
      try {
        const next = map ? proposeDirectMapEdit(preview.workshop, said, context ?? undefined) : proposeLaneReply(preview.workshop, said, context, actor)
        if (next.workshop) return { ...next, revision: preview.revision, ...((preview.diff || next.diff) && { diff: bothDiffs(preview.diff, next.diff) }) }
      } catch (err) { if (!access || !['not-understood', 'drawing'].includes(err.code)) throw err }
    }
    if (preview.override) return propose(said)
    if (!access) return propose(made())
    return viaAgent(askNamed(shareId, (ask) => Meteor.callAsync(map ? 'workshops.mapChat' : 'workshops.laneChat', { shareId, ask, revision, message: made(), history: spoken(history), ...(context && { selection: context }), ...boardOf(board) })))
  }
  // A preview that another took the place of is named in the turn that made it.
  const settleWaiting = outcome => setHistory(prev => keep(settlePreviewTurns(prev, outcome).map(turn => (turn.preview && drawing?.turn === turn.id ? { ...turn, preview: false, content: previewSaid(drawing, drawingHeading(drawing)) } : turn))))
  // What a preview on the slate came to, in its own turn.
  const settleDrawing = (content, more = {}) => setHistory(prev => (prev.some(turn => turn.preview && turn.id === drawing.turn) ? keep(prev.map(turn => (turn.role === 'assistant' && turn.id === drawing.turn ? { role: 'assistant', id: turn.id, content, ...more } : turn))) : keep([...prev, { role: 'assistant', content, ...more }])))
  // One step back in a preview that was changed (no request is spent).
  async function undoChange() {
    if (running.current) return undefined
    if (drawing?.last) {
      running.current = true; setBusy(true)
      try {
        await withPreview(shareId, drawing, () => Meteor.callAsync(drawing.via + '.unrevise', shareId, drawing.id))
        setDrawing(now => ({ ...now.last, turn: now.turn, before: now.before, revised: true, change: PANE_WORDS.undone, last: null }))
        return replyAnswer(PANE_WORDS.undone)
      } catch (err) { setError(err.reason || err.message); return { text: err.reason || err.message, ok: false } } finally { running.current = false; if (mounted.current) setBusy(false) }
    }
    if (!trail?.last) return undefined
    settleWaiting('changed')
    append({ role: 'assistant', content: proposalWords(PANE_WORDS.undone).reply, pendingPreview: true })
    setPreview(trail.last.preview)
    setTrail(trail.last.trail)
    return replyAnswer(PANE_WORDS.undone)
  }

  // (what the change took off the page is there again: the talk says so, or the next change would take it off once more)
  const tookOnly = values => stepTook(drawing?.tell, history[history.findIndex(turn => turn.role === 'assistant' && turn.id === drawing?.turn) - 1]?.content ?? '', values)
  async function stepBack() {
    const was = tookIn(drawing?.tell), out = await undoChange()
    if (was && out && out.ok !== false) append({ role: 'user', content: PANE_WORDS.undo }, { role: 'assistant', content: againSaid(was.values, was.lang) })
    return out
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
        countPreview('kept')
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
      countPreview('kept')
      // a guest's first Keep on this slate is when the save nudge asks (GuestSaveNudge, once per slate)
      markAgentKept(shareId)
      const said = preview.override ? 'Moved ' + preview.override.card + ' to ' + preview.override.lane + ' anyway. The card shows who moved it and when; ' + undoWordsHere() + ' puts it back.'
        : reshaped ? 'Reshaped the board. Every card is on it; ' + undoWordsHere() + ' puts the board back as it was.'
        : map ? 'Saved to the map.' : 'Saved to the board.'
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
  // Made for a slate with nothing on it but the boards of this very request: on it at once, with Undo under what is said of it.
  async function land(made, { id, words }) {
    if (!made.canvas?.workshop) setLanding(made.canvas ?? null)
    try {
      const { landed: on, waits, there } = await landNow({ shareId, draft: made, onKeeping, slate: slateNow?.() })
      if (await hand.overtaken(onWay.current)) return { over: true }
      hand.done(onWay.current)
      if (!on) { landed.over(); return { waits: { ...waits, before: readNodes?.() } } }
      if (notHere(there)) {
        landed.over()
        append(words, { role: 'assistant', id, content: notHereBeside(there.how) })
        return { said: replyAnswer(notHereBeside(there.how)) }
      }
      const seen = asItStands(made, there)
      const said = seen.counts ? keptReply(seen) : besideReply(seen, { board: boards[0]?.model?.title })
      // (what stands above Keep is said here: there is none)
      const check = previewCheck(made), told = check ? `${said.replace(/\.$/, '')}. ${check}` : said
      append(words, { role: 'assistant', id, content: told })
      landed.put({ turn: id, id: made.id, via: made.via, kind: 'drawing', reply: told })
      onKept?.({ landed: true, id: made.id, ...(Array.isArray(on.revisions) && { revisions: on.revisions }), nativeConversationRevision: on.nativeConversationRevision })
      savedSince(there)
      onStay?.()
      return { said: replyAnswer(told.replace(/ · /g, ': ')) }
    } finally { setLanding(null) }
  }
  async function keepDrawing() {
    if (running.current || !drawing || drawingStale || redrawing) return undefined
    running.current = true
    keepingDrawing.current = true
    let reloading = false
    setBusy(true)
    setError('')
    try {
      const keeping = withPreview(shareId, drawing, () => Meteor.callAsync((drawing.via || 'nativeCanvas') + '.keep', shareId, drawing.id))
      // The page hears of the Keep before it is saved: the change it saves is drawn there as its person's own step.
      onKeeping?.(keeping)
      const kept = await keeping
      markAgentKept(shareId)
      countPreview('kept')
      // A library board or a board brief, added beside the boards here, or the first-run board rebuilt from
      // their words in place: the page takes it live, with no reload (the board's record brings the new model).
      if (drawing.component || drawing.beside || kept?.replaced) {
        const said = kept?.replaced ? 'Rebuilt the board from your words' + (drawing.said ? ' · ' + drawing.said.replace(/^Added an? [^·]+· /, '') : '')
          : drawing.beside ? drawing.said : 'Added ' + drawing.title + ' beside the board' + (drawing.rules?.length ? ' · ' + drawing.rules.join(' ') : '')
        settleDrawing(said)
        examplePreview(shareId, drawing.example, 'kept')
        onKept?.({ board: true, boardId: kept?.boardId, origin: kept?.origin, nativeConversationRevision: kept?.nativeConversationRevision, ...(kept?.examples && { examples: kept.examples }), ...(kept?.name && { name: kept.name }) })
        onStay?.()
        setDrawing(null)
        running.current = false
        setBusy(false)
        return replyAnswer(said.replace(/ · /g, ': '))
      }
      const said = drawing.relaid ? keptReply(drawing) : besideReply(drawing)
      // (a question about a number on the page is not over with Keep)
      const held = heldLine(drawing.tell)
      settleDrawing(held ? `${said.replace(/\.$/, '')}. ${held}` : said)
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
      // (what they asked for next, or words still being written, are in the box when it is back)
      keepAskDraft(shareId, eitherAsked()?.said ?? input.current?.value)
      reloading = true
      // The turn is in local storage before the page reloads (after voice, if on, has said so).
      setTimeout(reloadPage, 50)
      return replyAnswer(said.replace(/ · /g, ': '))
    } catch (err) {
      // Keep can never take it now: its card says why, and stays, to be made again or changed in other words
      const why = keepProblem(err)
      if (why && mounted.current) setDrawingStale(why)
      else if (mounted.current) setError(err.reason || err.message || 'Could not add this to the slate. Try again.')
      running.current = false
      if (mounted.current) setBusy(false)
      return { text: why ? KEEP_WHY[why] : err.reason || err.message || 'Could not add this to the slate. Try again.', ok: false }
    } finally { keepingDrawing.current = reloading }
  }

  // "bring it back", or Undo right after Discard: what was discarded last waits again.
  function bringBack(words = null) {
    if (drawing || preview || !dropped || running.current) return undefined
    const said = words === null ? [] : [{ role: 'user', content: words }]
    setDropped(null)
    setError('')
    if (dropped.drawing) {
      const id = 'turn-' + Date.now()
      append(...said, { role: 'assistant', id, content: '', preview: true })
      setDrawing({ ...dropped.drawing, turn: id })
    } else {
      append(...said, { role: 'assistant', content: PANE_WORDS.broughtBack, pendingPreview: true, ...(dropped.turn?.kept && { kept: dropped.turn.kept }) })
      dropped.put(dropped.preview)
      setTrail(dropped.trail)
    }
    requestAnimationFrame(() => input.current?.focus())
    return replyAnswer(PANE_WORDS.broughtBack)
  }
  const backAgain = words => Boolean(dropped) && !waits && bringsBack(words, history.at(-1)?.content === PANE_WORDS.discarded)

  function discardDrawing() {
    examplePreview(shareId, drawing.example, 'discarded')
    countPreview('discarded')
    dropCanvasPreview(shareId, drawing.via, drawing.id)
    neverLands(shareId)
    settleDrawing(PANE_WORDS.discarded)
    setDropped({ drawing })
    setDrawing(null)
    setError('')
    // (words that waited to change it have nothing to change)
    nextWords.giveBack()
    return ANSWER.discarded
  }

  function discard() {
    const moving = preview?.override
    examplePreview(shareId, preview?.example, 'discarded')
    if (preview && !moving) countPreview('discarded')
    setDropped(moving || !preview ? null : { preview, trail, turn: history.findLast(turn => turn.pendingPreview), put: setPreview })
    setPreview(null)
    setError('')
    nextWords.giveBack()
    const said = moving ? moving.card + ' stays where it was.' : PANE_WORDS.discarded
    // the proposal's own turn is marked "(discarded)": no turn claims a change that was never made
    setHistory(prev => keep(settlePreviewTurns(prev, 'discarded')))
    append({ role: 'assistant', content: said })
    return replyAnswer(said)
  }
  // A drawing proposal as a voice session's agent hears it: what "Review proposed drawing" shows.
  const spokenDrawing = d => previewAnswer({ heading: drawingHeading(d), shown: previewShownLine(d),
    warnings: [previewCheck(d)].filter(Boolean).concat((d.warnings || []).filter(warning => warning.rule === 'words_lost').map(warning => held.ask?.wordsLostLine(warning) ?? '')).concat(saidLeft(d).map(({ say }) => say)),
    labels: d.component || d.beside || d.replace ? [] : d.labels || [],
    extra: [(d.component || d.mode === 'play') ? previewKeepSentence(d) : null, d.charged].filter(Boolean) })

  // Talking with the agent: what it asks Slatebox goes through this conversation's own submit, and
  // "yes, keep it" presses Keep (Move anyway on a move the rules refuse), as the buttons above the box do.
  async function voiceRun({ text: said = '', confirm } = {}) {
    if (confirm === 'keep') {
      if (drawing) return drawingStale ? { text: `${KEEP_WHY[drawingStale]} Say what to change and it is made for the slate as it is now, or discard it.`, ok: false } : (await keepShown()) ?? ANSWER.busy
      if (preview) return stale ? { text: `${waits.reason} Say what to change and it is made for the board as it is now, or discard it.`, ok: false } : (await keepShown()) ?? ANSWER.busy
      return ANSWER.none
    }
    if (confirm === 'discard') {
      return waits ? dropShown() : ANSWER.none
    }
    if (!said.trim()) return ANSWER.empty
    // Something is being made: the agent hears what. A preview that waits takes the words as a change to it, or as its answer.
    if (doing || running.current) return doing || 'Working on it…'
    const pressed = answered(said)
    if (pressed) return (await pressed) ?? ANSWER.busy
    if (locked) return 'Saving the preview…'
    if (access === null) return ANSWER.busy
    setView(null)
    // (what the person was typing stays in the box)
    aloud.current = true
    const out = await submit(said).finally(() => { aloud.current = false })
    // a request the board could not take just then (another board's preview waits): never nothing
    return out ?? ANSWER.busy
  }

  const scenes = workshopPresentationLanes(model)
  const proposedScenes = preview && workshopPresentationLanes(preview.workshop)
  const orderChanged = Boolean(proposedScenes && scenes.some((scene, index) => scene.id !== proposedScenes[index]?.id))
  // What is being done, said once, in the talk (ChatWait), and to a voice session.
  const [waited, setWaited] = useState(0)
  useEffect(() => {
    if (!busy) { setWaited(0); return undefined }
    const steps = PREVIEW_WAIT_STEPS.map(ms => setTimeout(() => setWaited(ms), ms))
    return () => steps.forEach(clearTimeout)
  }, [busy])
  const readingNow = busy && sending ? drawingReadHere(sending.said) : null
  // (Keep is pressed or a step back is taken: said by the row's own keys, which are off)
  const asking = busy && Boolean(sending)
  const notThere = sending?.more.batch && !sending.more.batch.done && running.current ? sending.more.batch : null
  const doing = design.hold?.reason ?? (draftWait.left > 0 ? draftWaitWords(draftWait.left)
    : !asking ? null
    : askingAgent ? `${askingAgent.name} is working…`
    : notThere ? PANE_WORDS.waitsFor(notThere.names)
    : drawing || preview ? PANE_WORDS.changing
    : (readingNow === 'picture' ? drawingWaitWords : readingNow === 'unsure' ? eitherWaitWords : previewWaitWords)(waited))

  // What waits to be kept: its keys, stuck to the lower edge of the talk, and over the canvas while Ask Slatebox is out of sight.
  // (a drawing's next take, or a change to it, has to come first)
  const drawingNext = redrawing || Boolean(drawing?.drawing && asking)
  const undoStep = drawing ? drawing.last : trail?.last
  // The drawing that waits, played as the presentation it would be (previewPlay.mjs). Another one meanwhile ends it.
  const playable = Boolean(drawing && slateNow) && !drawingStale && canPlay(drawing)
  const played = playable && playing === drawing.id && <Suspense fallback={null}><PlayPreview slate={slateNow()} shareId={shareId} draft={drawing} onClose={() => setPlaying(null)} /></Suspense>
  const waits = drawing ? {
    reason: busy && !asking ? 'Adding the preview to the slate…' : drawingNext ? REDRAWING_WORDS : drawingStale ? KEEP_WHY[drawingStale] : keepAsk(drawing.example),
    check: drawingStale ? '' : previewCheck(drawing),
    // showing it past the day's free ones charged it (shownPreview.js)
    charged,
    actions: <>
      {drawingStale ? <Keep disabled={busy} data-make-again="" onClick={remake}>Make it again</Keep> : <Keep disabled={(busy && !asking) || drawingNext} onClick={() => { if (asking) cancel(); keepShown() }}>Keep changes</Keep>}
      <Drop disabled={busy && !asking} onClick={() => { if (asking) cancel({ gone: true }); dropShown() }}>Discard preview</Drop>
      {undoStep && <UndoChange disabled={busy} onClick={stepBack} />}
      {hasBefore(drawing) && !drawingStale && <BeforeAfter disabled={busy && !asking} />}
      {playable && <Play disabled={busy && !asking} onClick={() => setPlaying(drawing.id)} />}
    </>,
  } : preview ? {
    reason: stale ? (map ? 'A teammate changed this map.' : 'A teammate changed the workshop.') : (busy && !asking) || locked ? 'Saving the preview…' : preview.override ? 'Move anyway?' : keepAsk(preview.example, preview.fallback),
    actions: preview.override ? <>
      <Keep data-move-anyway="" disabled={locked || busy || stale} onClick={keepShown}>Move anyway</Keep>
      <Drop disabled={busy} onClick={dropShown}>Cancel</Drop>
    </> : <>
      {stale && trail ? <Keep disabled={busy} data-make-again="" onClick={remake}>Make it again</Keep> : <Keep disabled={locked || (busy && !asking) || stale} onClick={() => { if (asking) cancel(); keepShown() }}>Keep changes</Keep>}
      <Drop disabled={busy && !asking} onClick={() => { if (asking) cancel({ gone: true }); dropShown() }}>Discard preview</Drop>
      {undoStep && <UndoChange disabled={busy} onClick={stepBack} />}
    </>,
  } : null
  // The slate has moved on since the preview was made: the same words again, for the slate as it is now.
  function remake() {
    const all = fitWhole(drawing ? drawing.whole || drawing.message : trail.whole)
    if (!all) { setError(PANE_WORDS.tooMuch); return }
    if (drawing) { settleDrawing(PANE_WORDS.gone); setDrawing(null) } else { setHistory(prev => keep(settlePreviewTurns(prev, 'discarded'))); setPreview(null) }
    submit(all.text, null, { fresh: true, quiet: true, left: all.left })
  }
  // "keep it", "drop it", "undo that" and nothing more, while a preview waits: the button of that name, no request spent.
  // "no" and nothing more: what is wrong with it is theirs to say, and nothing is thrown away for it.
  function notThat(said, content = PANE_WORDS.whatInstead) {
    append({ role: 'user', content: said }, { role: 'assistant', content })
    requestAnimationFrame(() => input.current?.focus())
    return replyAnswer(content)
  }
  // What Slatebox asked last while it waits (in the talk, or in the card's own words): a yes or a no answers that.
  const askedNow = () => {
    const newest = history.at(-1)
    if (!waits || !newest || newest.role !== 'assistant' || newest.retry || newest.agent || newest.either || newest.pendingPreview) return ''
    return askedLast(newest.preview ? drawing?.tell : newest.content)
  }
  const pressOf = words => (eitherAsked() ? eitherAnswer(words) : null) ?? typedAnswer(words, { asked: askedNow(), waits: Boolean(waits), changed: Boolean(undoStep), plays: playable, open: drawing ? openIn(heldTurns()) : null })
  // Another thing was asked for while a preview waits ("Keep this first?"): a yes, a no, or Keep and Discard themselves answer that,
  // and what was asked for is made next.
  const eitherAsked = () => (waits && history.at(-1)?.either) || null
  async function keepShown() {
    const next = eitherAsked(), kept = await (drawing ? keepDrawing() : keepChanges())
    if (next && kept && kept.ok !== false) goOn(next)
    return kept
  }
  // (what they asked for meanwhile is not made after all)
  function stayWith() {
    const asked = eitherAsked()
    setHistory(prev => keep(prev.map(turn => (turn.either === asked ? { ...turn, either: undefined, content: PANE_WORDS.stays } : turn))))
    requestAnimationFrame(() => input.current?.focus())
    return replyAnswer(PANE_WORDS.stays)
  }
  function dropShown() {
    const next = eitherAsked(), said = drawing ? discardDrawing() : discard()
    if (next) goOn(next)
    return said
  }
  // "Put it back", of what the preview that waits took off the page: one step back, or that preview goes, when it did nothing else. The talk says so too.
  async function putBack(said) {
    const { values, lang } = openIn(heldTurns()), reply = againSaid(values, lang)
    // (what did more than take it off is changed, never undone: "take it off and make it blue" stays blue)
    if (!tookOnly(values)) return submit(said)
    if (drawing.last) { const out = await undoChange(); if (out?.ok === false) return out }
    else { settleDrawing(previewSaid(drawing, drawingHeading(drawing))); neverLands(shareId); setDrawing(null); setError('') }
    return notThat(said, reply)
  }
  function answered(said) {
    if (backAgain(said)) return Promise.resolve(bringBack(said))
    const press = pressOf(said)
    if (press === 'keep' && !(drawing ? drawingStale : stale)) return keepShown()
    if (press === 'offer') return submit(PANE_WORDS.yesTo(askedNow()), null, { shown: said })
    if (press === 'declined') return Promise.resolve(notThat(said, PANE_WORDS.stays))
    if (press === 'back') return putBack(said)
    if (press === 'undo') return stepBack()
    if (press === 'stay') return Promise.resolve(stayWith())
    if (press === 'no') return Promise.resolve(notThat(said))
    if (press === 'play') { setPlaying(drawing.id); return Promise.resolve(replyAnswer(PANE_WORDS.playing)) }
    if (press === 'first') return Promise.resolve(notThat(said, PANE_WORDS.nothingBefore))
    return press === 'discard' ? Promise.resolve(dropShown()) : null
  }
  // Slatebox has asked what to do with the files of a turn: the next words, or a tap, are the answer and take them along.
  const askedFiles = history.at(-1)?.answers ? history.at(-1) : null
  function send(said, sent = null) {
    const words = said.trim(), batch = joined(askedFiles?.batch, sent)
    if (askedFiles) setHistory(prev => keep(prev.map(turn => (turn.answers ? { ...turn, answers: undefined, batch: undefined } : turn))))
    // a long paste that is a diagram is drawn, never asked about
    if (batch && !locked && pasteIn(words, batch)) return submit(words || batch.pasted, null, { batch })
    if (batch && !words) {
      // a file is the answer to a question of Slatebox's that waits; else it is asked what to do with it, here, with no request spent
      if (!askedFiles && !history.at(-1)?.either && /\?\s*$/.test(history.at(-1)?.content || '') && !waits) return submit(PANE_WORDS.hereIs(batch.names), null, { batch })
      const { ask: question, answers } = askedFirst(fileQuestion(batch.files, { charts: false }), batch.asks)
      append({ role: 'user', content: '', files: sent.files }, { role: 'assistant', content: question, answers, batch })
      return undefined
    }
    if (batch) return submit(words, null, { batch, ...(askedFiles && !sent && { shownFiles: true }) })
    return answered(words) ?? submit(words)
  }
  const blocked = Boolean(doing) || busy || locked || access === null
  const nextWords = useNextWords({ blocked, refused: Boolean(payRefusal), send, setText: setRequest, input })
  const chatFiles = useChatFiles({ shareId })
  const files = Meteor.userId() ? chatFiles : null
  const typedSubmit = () => {
    const batch = files?.take() ?? null
    if (!request.trim() && !batch) return
    tray.peek(false)
    setRequest('')
    if (asking && !batch && stopsIt(request)) { cancel(); return }
    if (blocked || running.current) nextWords.hold(request, batch)
    else send(request, batch)
  }
  // An entry added here goes beside the boards on this slate: previewed, then kept. On a slate that holds
  // 8 boards (the most for now) it opens on a new slate, and the chat asks first.
  async function addEntry(entry) {
    const lib = await libraryModule()
    const { newSlateTurn } = lib
    const found = typeof entry === 'string' ? lib.catalogEntry(entry) : entry
    setView(null)
    if (!found) return
    if (full) { append(newSlateTurn(found)); return }
    submit(found.addSay[0], null, { press: true })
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
  exampleActs.current = { keep: () => keepShown(), discard: () => dropShown() }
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
    // what the talk planned from their files is drawn with them
    const sent = starterRun.quiet === true ? filesSent(began) : []
    submit(starterRun.text, null, { quiet: starterRun.quiet === true, ...(sent.length && { files: sent, shownFiles: true, along: true }) })
  }, [starterRun?.nonce, access, busy, locked, Boolean(drawing)])
  // What the plain slate's chat was waiting for when this board came.
  useTaken(shareId, access !== null && !busy && !running.current && !locked && !drawing && !boards.some(item => item.preview), one => {
    setView(null)
    submit(one.text, null, { under: one, batch: one.batch ?? null, quiet: one.quiet, shown: one.shown, ...(one.files?.length && { files: one.files, shownFiles: one.shownFiles, along: true }) })
  })
  useEffect(() => {
    if (!library) return
    if (library.add) addEntry(library.add)
    else browse(library.start ?? {})
  }, [library?.nonce])
  // While a press under a reply is done ("Use this one") the starters stay away: they came for a moment, and moved everything said.
  const making = Boolean(design.working)
  const broughtHere = Boolean(dropped) && !waits && !busy
  const last = history.at(-1), talk = began.length > 0 || history.length > 0
  const tray = useAskTray({ empty: false, talk, last: history.findLast(turn => turn.role === 'user')?.content ?? '', busy: blocked, waits: Boolean(waits || design.choice || last?.answers || last?.either || last?.boards || last?.choices) })
  const heldOpen = blocked || last?.answers || last?.either ? null : openIn(heldTurns()), heldKeys = choicesIn(heldOpen)
  const askable = agents.filter(agent => agent.canAsk), change = design.changes
  // Each starter puts its words in the box, as it did beside it.
  const starterPicks = starters.map(item => ({ label: item.text, onClick: () => (focus && asksWhatElse(item.text) ? whatCanItDo(item.text) : suggest(item)) }))
  const boardPicks = [...(board.focusBoard && !focus ? [{ label: 'Change this board', 'data-board-change': '', onClick: () => (onChangeBoard ? onChangeBoard(board.boardId ?? 'main') : board.focusBoard()) }] : []),
    ...(focus ? [] : [{ label: 'What can this do?', onClick: () => { tray.peek(false); whatCanItDo() } }]),
    ...(focus && !board.focusLocked ? [{ label: 'Stop editing this board', onClick: () => board.leaveFocus?.() }] : [])]
  const tools = <Suspense fallback={null}><AskTools
    groups={[
      change && { label: `Change ${change.thing}`, picks: change.sentences.map(({ label, ask: words }) => ({ label, disabled: busy || making, 'data-design-sentence': words, onClick: () => send(words) })) },
      // Where a phone (no hover, no gear) finds "Change this board": first, unless a lane or card is
      // selected, whose own phrases ("Make this 3 days") come first.
      !change && { label: 'This board', picks: focus || context ? [...starterPicks, ...boardPicks] : [...boardPicks, ...starterPicks] },
    ]}
    add={{ hasBoard: true, onAdd: addEntry, onBrowse: () => browse() }}
    after={[{ label: 'Ask an agent', picks: askable.map(agent => ({ label: `@${agent.name}`, color: plainColor(agent.color), 'data-mention-agent': agent.name, onClick: () => suggest({ text: `@${agent.name} ${request.trimStart()}` }) })) }]} /></Suspense>
  const chipBox = { display: 'inline-flex', alignItems: 'center', gap: .5, minHeight: 36, pl: 1.25, pr: .25, boxSizing: 'border-box', borderRadius: 2.5, border: '1px solid', borderColor: 'divider', typography: 'body2', overflowWrap: 'anywhere' }
  const cross = { color: 'inherit', width: 32, height: 32 }
  const chips = [
    // Who the next message goes to, after "@name" or its chip's Ask in chat: × hands the conversation back to Slatebox.
    replying && <Box key="replying" data-replying-to={replying.name} sx={{ ...chipBox, borderColor: plainColor(replying.color, 'divider') }}>
      <span>Replying to <Box component="b" sx={{ color: theme => agentInk(replying.color, theme.palette.mode === 'dark') }}>{replying.name}</Box></span>
      <IconButton size="small" aria-label={`Stop replying to ${replying.name}`} data-replying-clear="" onClick={() => setReplyingTo(null)} sx={cross}><Close sx={{ fontSize: 16 }} /></IconButton>
    </Box>,
    design.tag && React.cloneElement(design.tag, { key: 'about' }),
    // The board in focus stays named while a preview of it waits (focus is held until Keep or Discard).
    focus ? <Box key="focus" role="group" aria-label="Board in focus" data-board-focus="" sx={chipBox}>
      <span>{editingLabel(model, selection)}</span>
      <IconButton size="small" aria-label="Stop editing this board" title={board.focusLocked ? 'Keep or discard the preview first' : 'Stop editing this board'} disabled={Boolean(board.focusLocked)} onClick={() => board.leaveFocus?.()} sx={cross}><Close sx={{ fontSize: 16 }} /></IconButton>
    </Box> : selected && !design.tag && <Box key="selected" role="group" aria-label="Selected object" sx={chipBox}>
      <span>Selected {context.kind} · {selected.label}</span>
      <IconButton size="small" aria-label="Clear selection" onClick={board.clearSelection} sx={cross}><Close sx={{ fontSize: 16 }} /></IconButton>
    </Box>,
  ].filter(Boolean)
  // (an invited agent is asked in fewer words than Slatebox)
  const toAgent = agents.length > 0 && routeMessage(request, { agents, replyingTo }).kind === 'agent'
  const composer = <ConversationComposer shareId={shareId} inputRef={input} value={request} onChange={value => { setRequest(value); if (error) setError('') }} onSubmit={typedSubmit} arrived={arrived} canSubmit
    onStop={doing ? cancel : null} chips={chips.length ? chips : null} files={files} mentions={mentionList.length ? { items: mentionList, invite: null } : null}
    voice={away ? null : { surface: 'voice.chat', shareId, run: voiceRun }} maxLength={toAgent ? AGENT_ASK_MAX : undefined} error={error}
    placeholder={replying ? `Reply to ${replying.name}, or @Slatebox` : design.placeholder ?? (waits ? (last?.either ? PANE_WORDS.answer : PANE_WORDS.change) : focus ? focusPlaceholder(model, actor) : last?.stopped ? PANE_WORDS.instead : last?.answers ? PANE_WORDS.answer
      : starters[0]?.text ?? (map ? 'First step → Next step' : 'Add a card called New idea'))}
    // Said once there are words to send: the answer is mostly there before the panel is read. Few of today's free agent requests left
    // (or none) stands there too, never scrolled out of sight.
    notice={access === null && request.trim() ? 'Checking editing access. You can type while you wait.'
      : agentLeft && !payRefusal ? <Typography variant="body2" color="text.secondary" role="status" data-agent-left="">{agentLeft}</Typography> : null}
    tray={view ? null : { open: tray.open, onToggle: tray.onToggle, children: tools }} />
  // Ask Slatebox closed with a preview waiting: its dashed outlines stay on the canvas, and so do Keep and Discard
  // (growth tick 26: closing the panel hid Keep while the preview stayed). The same buttons and words as beside the
  // message box; nothing is kept without a press of Keep changes.
  const bar = canvasBar && waits ? createPortal(<PreviewBar reason={previewBarReason(waits.reason, KEEP_OR_SAY, (drawing ?? preview)?.example)} actions={waits.actions} check={waits.check} charged={waits.charged}
    example={Boolean((drawing ?? preview)?.example)} onOpen={onOpen && (() => { onOpen(); requestAnimationFrame(() => input.current?.focus()) })} />, canvasBar) : null
  const [after, setAfter] = useState(null)
  // (said again where it is made: the question and their words before it have done their work)
  const goOn = asked => {
    setHistory(prev => { const at = prev.findLastIndex(turn => turn.either === asked); return at < 0 ? prev : keep(prev.filter((_turn, i) => i !== at && i !== at - 1)) })
    setAfter({ said: asked.said, chosenId: asked.chosenId, more: asked.more })
  }
  useEffect(() => { if (!after || blocked || running.current || drawing || preview) return; setAfter(null); submit(after.said, after.chosenId, { ...after.more, fresh: true }) }, [after, blocked, drawing, preview])
  if (view) return <>{bar}{played}<ConversationPanel anchor="top" onClose={onClose} composer={composer} onFiles={files?.add}>
    <Suspense fallback={<Typography variant="body2" sx={{ my: 2 }}>Opening the library…</Typography>}>
      <LibraryView start={view.start} board={model} hasBoard full={full} onBack={() => setView(null)} onAdd={addEntry} onSay={say}
        onSend={text => { setView(null); setRequest(text) }} onWhatCanItDo={() => whatCanItDo()} />
    </Suspense>
  </ConversationPanel></>

  // What the slate's own preview is, in the turn that asked for it.
  const card = drawing && <PreviewCard label="Review proposed drawing" heading={drawingHeading(drawing)} what={drawingStale ? null : drawing.what} line={drawingStale ? KEEP_WHY[drawingStale] : previewShownLine(drawing)}>
    {(drawing.component || drawing.beside || drawing.replace) && drawing.canvas?.workshop && <BoardRules workshop={drawing.canvas.workshop} />}
    <PreviewChanges draft={drawing} />
    {!drawingStale && drawing.warnings?.filter(warning => warning.rule === 'words_lost').map(warning => <Typography key={warning.rule} variant="body2" role="note" color="warning.main">{held.ask?.wordsLostLine(warning)}</Typography>)}
    {!drawingStale && saidLeft(drawing).map(({ say }) => <Typography key={say} variant="body2" role="note" color="warning.main">{say}</Typography>)}
    {drawing.drawing && !drawingStale && <Suspense fallback={null}><DrawingPicks shareId={shareId} draft={drawing} disabled={busy} onDrawing={on => setRedrawingId(id => (on ? drawing.id : id === drawing.id ? null : id))} onPicked={shown => setDrawing(d => d?.id === drawing.id ? { ...d, ...shown } : d)} /></Suspense>}
    {/* What Keep does, in the board's own words: "play the route" is a map's only. */}
    {!drawingStale && (drawing.component || drawing.mode === 'play') && previewKeepSentence(drawing) && <Typography variant="body2">{previewKeepSentence(drawing)}</Typography>}
  </PreviewCard>
  // A change to the board, shown on it: what its own words do not say already.
  const boardCard = !drawing && preview && <Box role="group" aria-label={map ? 'Review proposed map' : 'Review proposed workshop'} data-preview-card="" sx={{ typography: 'body2' }}>
    {stale ? <Typography variant="body2" sx={{ fontWeight: 700 }}>{waits.reason} The preview was made for the {map ? 'map' : 'board'} as it was.</Typography> : <>
      {(preview.override || orderChanged) && <Typography variant="body2" sx={{ fontWeight: 700 }}>{preview.override ? 'Move anyway?' : 'Proposed presentation order'}</Typography>}
      {/* The rule the move breaks, in the board's words: what "Move anyway" overrides. */}
      {preview.override && <Typography variant="body2" data-move-anyway-rule="" sx={{ overflowWrap: 'anywhere' }}>{preview.override.sentence}</Typography>}
      {preview.diff && <Box component="section" aria-label="Rules" sx={{ my: 1, fontFamily: 'monospace', fontSize: 13 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>Rules (rev {preview.diff.from} → {preview.diff.to})</Typography>
        {preview.diff.lines.map((line, i) => <Typography key={i + line} variant="body2" sx={{ fontFamily: 'inherit', whiteSpace: 'pre-wrap' }}>{line}</Typography>)}
        <Typography variant="body2">{preview.diff.over.length ? 'Now: nothing moves. ' + preview.diff.over.join(' ') : 'Now: nothing moves.'}</Typography>
      </Box>}
      {orderChanged && <ol aria-label="Proposed presentation order">{proposedScenes.map(scene => <li key={scene.id}>{scene.label}</li>)}</ol>}
    </>}
  </Box>
  // What waited for the preview to be decided goes now, with its files.
  const boardTurn = boardCard ? history.findLastIndex(turn => turn.pendingPreview) : -1
  const retry = () => {
    const words = history.findLast(row => row.role === 'user')
    if (!words) return
    setRequest(now => (now.trim() === words.content ? '' : now))
    // (what failed is asked again in its own place)
    setHistory(prev => (prev.at(-2) === words ? prev.slice(0, -2) : prev))
    submit(words.sent ?? words.content, null, { ...(words.sent && { alone: true, apart: true }), ...(words.quiet && { quiet: true }), ...(words.files?.some(file => file.id) && { files: words.files, ...(words.shownFiles && { shownFiles: true }) }) })
  }
  const yourWords = ({ content, files, shownFiles, example, quiet }, key, li = {}) => { const sent = shownFiles ? null : files; return ((content && !quiet) || sent?.length ? <ChatTurn who={example ? 'example' : 'you'} key={key} {...li}>{sent?.length
    ? <><Box component="span" sx={{ display: 'flex', flexWrap: 'wrap', gap: .5, mb: content ? .75 : 0 }}>{sent.map((file, i) => <FileChip key={i} name={file.name} />)}</Box>{!quiet && content && <Typography component="span" variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{content}</Typography>}</>
    : content}</ChatTurn> : null) }
  const going = sending && busy ? { content: sending.said, example: sending.example, quiet: sending.more.quiet, files: sending.more.shownFiles ? null : sending.more.files ?? sending.more.batch?.files } : waitingWords && { content: waitingWords.said, quiet: waitingWords.more.quiet, files: waitingWords.more.files }

  return <>{bar}{played}<ConversationPanel room={tray.open ? 'door' : 'talk'} onClose={onClose} composer={composer} onFiles={files?.add} previewRoom={Boolean(!tray.open && !last?.either && drawing?.canvas && !drawingStale)}>
    <Box component="ol" aria-label="Conversation" data-conversation="" sx={{ listStyle: 'none', p: 0, m: 0, mt: 1 }}>
      {/* Where these words are kept, once, before the first of them. */}
      {talk && <Typography component="li" variant="caption" color="text.secondary" data-history-kept-here="" sx={{ display: 'block', textAlign: 'center', my: 1, '@media (max-width:999.98px) and (max-height:560px)': { display: 'none' } }}>{HISTORY_KEPT_HERE}</Typography>}
      <BeganTurns turns={began} />
      {/* A first-run slate's welcome, until the first message. */}
      {!talk && creationBrief && <ChatTurn who="slatebox">{PANE_WORDS.brief(creationBrief)}</ChatTurn>}
      {!talk && (firstRun ? <ChatTurn who="slatebox">{firstRunGreeting(firstRun, { own: isOwner })}</ChatTurn> : !creationBrief && <ChatTurn who="slatebox" data-first-words="">{PANE_WORDS.slate}</ChatTurn>)}
      {history.map((turn, index) => {
        const last = index === history.length - 1
        if (turn.preview && drawing?.turn === turn.id) return <ChatTurn who="slatebox" key={index}>{card}{last && design.stillWait(turn.id) && <Typography variant="body2" data-designs-wait="" sx={{ mt: 1 }}>{design.stillWait(turn.id)}</Typography>}</ChatTurn>
        return turn.role === 'user'
          ? yourWords(turn, index)
          : <ChatTurn who={turn.agent ? 'agent' : 'slatebox'} agent={turn.agent ?? null} key={index} after={(landed.under(turn.id) || turn.opens || turn.catalog || turn.feedback || turn.routed || turn.chip || turn.design || (last && (turn.retry || turn.signIn || (broughtHere && turn.content === PANE_WORDS.discarded))) || (last && (turn.adds || turn.boards || turn.choices || turn.answers || turn.either))) && <>
            {turn.answers && last && <Answers inSight items={turn.answers.map(({ label, message }) => ({ label, disabled: busy, onClick: () => send(message) }))} />}
            {turn.either && last && waits && <Answers label="Which first" inSight items={[
              { label: PANE_WORDS.keepAnd(turn.either.next), disabled: blocked || stale || drawingStale || redrawing, onClick: keepShown },
              { label: PANE_WORDS.dropAnd(turn.either.next), disabled: busy, onClick: dropShown },
              { label: PANE_WORDS.stay, disabled: busy, onClick: stayWith }]} />}
            {/* A reply about a design: the ones to choose from, or Undo and the way back to the others. */}
            {turn.design && design.under(turn.id)}
            {landed.under(turn.id, { own: Boolean(turn.design) })}
            {last && broughtHere && turn.content === PANE_WORDS.discarded && !turn.preview && <Button {...buttonsInSight()} size="small" data-bring-back="" sx={{ textTransform: 'none' }} onClick={() => bringBack()}>{PANE_WORDS.bringBack}</Button>}
            {last && turn.retry && !busy && <Button {...buttonsInSight()} size="small" variant="outlined" data-turn-next="retry" sx={{ textTransform: 'none' }} onClick={retry}>Try again</Button>}
            {last && turn.signIn && <Box {...buttonsInSight()}><SignInToAsk shareId={shareId} words={request.trim() || (history.findLast(row => row.role === 'user')?.content ?? '')} /></Box>}
            {/* A routed action's card: the same card Ask Slatebox shows on a plain slate (RoutedIntentCard). */}
            {turn.chip && <Button size="small" data-turn-next="chip" onClick={() => openAgentDetails(turn.chip)}>Open its details</Button>}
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
          </>}>{last && turn.pay && payRefusal && !busy
            // The refusal's ways on inside its own message: Pro or a balance, in the same pay sheet; the request runs again once paid.
            ? isGuestRefusal(payRefusal) ? <GuestSaveTurn reason={payRefusal.reason} agentLimit={isAgentLimitRefusal(payRefusal)} asked={payRefusal.message} />
              : <PayNotice refusal={payRefusal} from="draft" retry={() => submit(payRefusal.message, null, { quiet: payRefusal.quiet })} inline ownKey />
            : <>{turn.content}{last && turn.content && !turn.agent && !turn.design && design.stillWait(turn.id) && <Typography component="span" variant="body2" data-designs-wait="" sx={{ display: 'block', lineHeight: 1.5 }}>{design.stillWait(turn.id)}</Typography>}{index === boardTurn && boardCard}</>}</ChatTurn>
      })}
      {boardCard && boardTurn < 0 && <ChatTurn who="slatebox">{boardCard}</ChatTurn>}
      {going && yourWords(going, 'going')}
      {doing && <ChatWait as="li" words={doing} agent={asking ? askingAgent : null}>{design.hold?.actions}</ChatWait>}
      {readingNow === 'picture' && <Box component="li" sx={{ listStyle: 'none' }}><Suspense fallback={null}><DrawingWait /></Suspense></Box>}
      {/* Their words, sent while something is being made: they go next. */}
      {nextWords.turn}
      {moves && <Box component="li" sx={{ listStyle: 'none' }}><Suspense fallback={null}><BoardMoves moves={moves} onSay={text => suggest({ text })} /></Suspense></Box>}
      {/* "Take it off or leave it on?" (design/held-question.mjs): what each says is what it does. */}
      {heldKeys.length > 0 && <Box component="li" data-held-question="" sx={{ listStyle: 'none' }}>{heldOpen.asks && <Typography variant="body2">{heldOpen.asks}</Typography>}<Answers label={heldOpen.took ? 'Put it back' : 'Take it off or leave it on'} inSight items={heldKeys.map(({ label, message }) => ({ label, disabled: blocked, onClick: () => send(message) }))} /></Box>}
      {/* (the answers to "Keep this first?" are its keys while that is asked) */}
      {waits && (stale || drawingStale || !last?.either) && <KeepRow check={waits.check} charged={waits.charged} note={drawingNext ? REDRAWING_WORDS : ''} label={preview?.override && !drawing ? 'Move anyway or cancel' : undefined}>{waits.actions}</KeepRow>}
    </Box>
    <Told>{waits ? drawing ? drawingStale ? KEEP_WHY[drawingStale] : `${drawingHeading(drawing)}. ${previewShownLine(drawing)}` : last?.content ?? '' : last?.role === 'assistant' ? last.content : ''}</Told>
  </ConversationPanel></>
}

/** A catalogue turn on a slate that has a board: the cards (each added beside the boards; on a slate of 8, on a new slate). */
function CatalogCards({ ids, onAdd, onOpen, full }) {
  const [entries, setEntries] = useState(null)
  useEffect(() => { let gone = false; libraryModule().then(lib => { if (!gone) setEntries(ids.map(lib.catalogEntry).filter(Boolean)) }); return () => { gone = true } }, [ids.join()])
  return entries ? <LibraryCards entries={entries} onOpen={onOpen} onAdd={onAdd} full={full} /> : null
}

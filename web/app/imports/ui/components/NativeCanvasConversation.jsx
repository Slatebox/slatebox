import React, {Suspense,useEffect,useMemo,useRef,useState} from 'react'
import useWaitingPreview, {withPreview} from './useWaitingPreview'
import useHandOver, {useTaken} from './useHandOver'
import useLanded, {asItStands,landNow,neverLands,notHere,savedSince,standsNow} from './useLanded'
import {LANDED_WORDS,noNotes} from '../../api/common/landed.mjs'
import {useReleaseHold} from '../../api/client/release-hold.mjs'
import {askNamed,leaveAsks} from '../../api/client/leftAsks.js'
import {createPortal} from 'react-dom'
import {Meteor} from 'meteor/meteor'
import {Random} from 'meteor/random'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import ConversationPanel,{ConversationComposer,focusMessageAfterReload} from './ConversationPanel'
import PayNotice, { isCreditRefusal } from './PayNotice'
import GuestSaveTurn,{useRerunWhenSaved} from './GuestSaveTurn'
import BeforeAfter from './BeforeAfter'
import {hasBefore} from '../common/beforeAfter.mjs'
import {TOLD} from './design/tellChat.mjs'
import {isGuestRefusal} from '../../api/common/guest-save.mjs'
import {isAgentLimitRefusal} from '../../api/billing/next-step.mjs'
import {agentPressHere,canvasStarters,draftingRefusal,nativeRequestKind} from '../../api/common/native-canvas-conversation.mjs'
import {builderDescription} from '../../api/common/builder-freeform.mjs'
import {namedBoard} from '../../api/common/named-board.mjs'
import {agentLabel,firstNameOf} from '../../api/common/agent-label.mjs'
import ChatTurn,{ChatWait,Told} from './ChatTurn'
import PreviewBar,{PREVIEW_BAR} from './workshop/PreviewBar'
import PreviewCard,{Answers,Drop,Keep,KeepRow,Play,PreviewChanges,UndoChange} from './PreviewCard'
import {FileChip} from './MessageFiles'
import useChatFiles,{joined} from './useChatFiles'
import useNextWords from './useNextWords'
import useAskTray from './useAskTray'
import BeganTurns,{OpenPoint,openAtOnce,openPoint,useBegan,withOpenPoint} from './start/BeganTurns'
import CloseIcon from '@mui/icons-material/Close'
import IconButton from '@mui/material/IconButton'
import {TALK_KEPT,talkSent} from '../../api/common/talk-sent.mjs'
import {againSaid,answersIt,choicesIn,openIn,stepTook,tookIn} from '../../api/common/design/held-question.mjs'
import {PANE_WORDS,askedLast,askedWhatYouDo,eitherAnswer,filesAlong,filesSent,fitWhole,keepRows,bringsBack,otherThing,saidLeft,stopsIt,typedAnswer,wholeOf,withLeftOut} from '../../api/common/ask-pane.mjs'
import {fileQuestion,placesApart} from '../../api/common/chat-files.mjs'
import {askedFirst} from '../../api/common/pasted.mjs'
import {pastedShown} from '../../api/common/pasted-diagram.mjs'
import {drawnHere,importPasted,pasteIn,pasteLeft} from '../../api/common/chat-intents/pasted-import.mjs'
import {firstRunGreeting} from '../../api/common/first-slate-starters.mjs'
import {talkKey} from '../../api/common/unsaved-here.mjs'
import {drawingReadHere} from '../../api/common/drawings-here.mjs'
import {aboutKeptDrawing} from '../../api/common/design-art/flag.mjs'
import {drawingsHere} from '../../api/common/design/parts.mjs'
import {DRAFT_WAIT_GAVE_WAY,DRAFT_WAIT_TRIES,PREVIEW_WAIT_STEPS,REDRAWING_WORDS,designStepWords,designWordNotes,draftWaitWords,drawingWaitWords,infographicWaitWords,eitherWaitWords,keptReply,landingWaitWords,previewWaitWords} from '../../api/common/chat-words.mjs'
import {loadLibrary} from './library/libraryBus'
import {canPlay,previewAsksForCards,previewCheck,KEEP_WHY,keepProblem,NOTHING_MADE,previewHeading,previewIsEmpty,previewKeepSentence,previewSaid,previewSaidLine,previewShownLine} from '../../api/common/conversation-preview.mjs'
import SignInToAsk from './SignInToAsk'
import {buttonsInSight} from '../common/newestTurn.mjs'
import {pageTeam} from '../common/page-team.js'
import {keepAskDraft} from '../../api/client/ask-draft.mjs'
import {useAskDraft} from '../common/useAskDraft.mjs'
import {handNext} from '../pages/shellHandover.mjs'
import {useAtom,useAtomValue,useSetAtom,useStore} from 'jotai'
import {agentStarterRun,askableAgentsAtom,chatAskAtom,feedbackOpenAtom,huddleEnabled,importDiagramDialog,openChatWithAtom} from '../jotai/atoms'
import {AGENT_ASK_MAX,agentChatReply,agentErrorReply,agentOfTurn,mentionItems,routeMessage,sameAgentName,waitsOnChip} from '../../api/common/agent-mention.mjs'
import {inviteAvailableAtom,inviteRequestAtom,openAgentAtom,revealSuggestion,rosterOnSlateAtom} from './AgentPresenceListener'
import SuggestionChoice from './SuggestionChoice'
import {placedActionId} from '../../api/common/suggestion-view.mjs'
import {enterpriseState} from '../../api/common/edition.mjs'
import {freePicturesHere} from './stylebar/useOutsideSearch'
import BoardRules from './workshop/BoardRules'
import {ANSWER,previewAnswer,replyAnswer} from '../../api/common/voice-answers.mjs'
import RecipeCardSlot from './recipes/RecipeCardSlot'
import useAgentLeft from './billing/useAgentLeft'
import FeedbackChatCard from './feedback/FeedbackChatCard'
import {markAgentKept} from './GuestSaveNudge'
import {countPreview,countRefused} from '../../api/client/ownCounts'
import {FEEDBACK_WORDS,KINDS as FEEDBACK_KINDS,feedbackDraft,isFeedbackRequest} from '../../api/common/feedback.mjs'
import {infographicsHere} from '../../api/common/infographics/flag.mjs'
import {designHere} from '../../api/common/design/flag.mjs'
import held from '../../api/common/design/held.mjs'
import {NO_TALK} from '../../api/common/design/no-talk.mjs'
import useHanded from './make/useHanded.mjs'
import {DOC_QUESTIONS,goalMessage,infographicAsk,infographicStartChipHere,makeRequest,startGoal} from '../../api/common/start-goals.mjs'
import useDrawnEmpty from './useDrawnEmpty.mjs'
import {readAddToProjectRequest} from '../../api/common/project-items.mjs'
import {leftOutLine,usedLookWords} from './infographics/picker-model.mjs'
import shownPreview,{dropCanvasPreview} from './shownPreview'
import {agentsOnSlateForReply,guestIntentRefusal,intentForPerson,intentReply,matchChatIntent,needsVendors,notOnSlateReply,slateAgentsForIntents,slateNoteTexts,storedIntent} from '../../api/common/chat-intents/index.mjs'
import EnterpriseSlot from '../common/EnterpriseSlot'
import {routeImport} from '../../api/common/chat-intents/route.mjs'
import {matchAgentConnect} from '../../api/common/chat-intents/agent-connect.mjs'
import {matchToolBoard} from '../../api/common/chat-intents/tool-board.mjs'
import {askToolBoard,showSources} from '../../api/client/toolBoardAsk.js'
import {importReply} from '../../api/common/chat-intents/import.mjs'
import {chatCard} from './chat-cards/import-cards.jsx'
// An import action's card, shared with the board's chat (chat-cards/RoutedIntentCard.jsx).
import {ChatCardTurn} from './chat-cards/RoutedIntentCard.jsx'
import {enterpriseSlots} from '../../api/client/enterprise-slots.mjs'
import useOutsideApps from '../common/useOutsideApps'
import {matchSharePresent,stepNotes} from '../../api/common/chat-intents/share-present.mjs'
import {solidsHere} from '../../api/common/solids/flag.mjs'
import {soundHere} from '../../api/common/talk-sound-flag.mjs'
import {openCard} from '../../api/common/chat-intents/share-present-cards.mjs'
import {PendingInviteCards,SharePresentTurn,createCardSession} from './chat-cards/share-present'
import {chatClientSteps,liveCanOpen,runChatAction} from '../../api/client/chatActions'
import {roomsHere} from '../../api/common/rooms/flag.mjs'
import {sharedLinksHere} from '../../api/common/shared-links/flag.mjs'
import {educatorWords} from '../../api/common/educator-start.mjs'
import {useSearchParams} from '../router'
import {FACILITATION_ROWS} from '../../api/common/chat-intents/facilitation.mjs'
import {matchFacilitationIntent} from '../../api/common/chat-intents/facilitation-match.mjs'
import {cardForPending,pressCard,startIntent} from '../../api/common/chat-intents/facilitation-later.mjs'
import {facilitationContext} from '../../api/client/chatFacilitation.js'
import ChatCard from './chat-cards/facilitation-cards.jsx'
import {slateCarriesFacts} from './infographics/factsModel.mjs'
import useMaking from './infographics/useMaking.js'
import {keysGoToCanvas,undoKeyOf} from '../../api/common/undo-after-keep.mjs'
import {focusChatBox} from './presence/agentDetailsFocus.mjs'
import { lazyInside as lazy } from '../common/guarded'
import { plainColor } from '../../api/common/svg-values.mjs'
import { HISTORY_KEPT_HERE, ownerOf, wordsBelong } from '../../api/common/clear-browser-storage.mjs'
import { plainError } from '../../api/common/plain-error.mjs'
import { agentInk } from '../../api/common/agent-colors.mjs'

// The library (a view inside this conversation) and its cards: the library chunk, loaded on demand.
// What stands in the tray under the message box: loaded the first time it is open.
const AskTools=lazy(()=>import('./AskTools'))
AskTools.what='Tools'
const LibraryView=lazy(loadLibrary)
LibraryView.what = 'The library'
const LibraryCards=lazy(()=>loadLibrary().then(m=>({default:m.LibraryCards})))
LibraryCards.what = 'The library'
const FirstTurn=lazy(()=>loadLibrary().then(m=>({default:m.FirstTurn})))
FirstTurn.what = 'The first ideas'
// "What should we make?" (designs on): what was picked or typed, and the finished designs under a design's question.
const MakeAsked=lazy(()=>import('./make/MakeAsked'))
MakeAsked.what='The ready-made designs'
const libraryModule=()=>import('../../api/common/library.mjs')
// An infographic's Compare looks (the picker and the compiler), loaded only when a preview offers it.
const InfographicLooks=lazy(()=>import('./infographics/InfographicLooks.jsx'))
InfographicLooks.what = 'The other looks'
// A drawing's takes to choose from, under its preview.
const PlayPreview=lazy(()=>import('./PlayPreview.jsx'))
PlayPreview.what='The presentation'
const DrawingPicks=lazy(()=>import('./shapes/DrawingPicks.jsx'))
DrawingPicks.what = 'The other drawings'
const DrawingWait=lazy(()=>import('./shapes/DrawingWait.jsx'))
DrawingWait.what = 'The drawing on its way'
// An intent's card (Connect, Disconnect, What's connected, Invite…: chat-cards/index.jsx), loaded only when one is shown.
const ChatIntentCard=lazy(()=>import('./chat-cards/index'))
ChatIntentCard.what = 'This card'
const Seen=({on,children})=>on ? <held.ask.Newest>{children}</held.ask.Newest> : children
// The studio's part of the conversation (ui/studioParts.js hands it in as held.ask before this page is drawn), and what stands in
// for it where the studio is off: nothing is selected, answered or shown, and what the start page hands over is said.
const NO_ASK=Object.freeze({useDesignTalk:()=>NO_TALK,useMakeTurn:useHanded,settledDesign:()=>null,firstAsk:()=>null})

// What landed for an agent's turn, as counts only (null when nothing did).
const addedOf=added=>{
  const notes=Math.max(0,Math.min(99,Math.floor(Number(added?.notes)||0))), lines=Math.max(0,Math.min(99,Math.floor(Number(added?.lines)||0)))
  return notes||lines ? {notes,lines} : null
}
// An agent's turn as Slatebox's AI hears it: who was asked and what landed, in this page's words.
const agentSummary=(name,added)=>{
  const a=addedOf(added), what=a ? [a.notes && `${a.notes} ${a.notes===1?'note':'notes'}`,a.lines && `${a.lines} ${a.lines===1?'line':'lines'}`].filter(Boolean).join(' and ') : ''
  return `(${name} was asked this${what ? ` and suggested ${what} on the slate` : ''}.)`
}

// Drawing requests run on exec (canvasConversation.*); workshop and interactive-route requests
// keep their own methods (nativeCanvas.*) until the registry has actions for them, and so does a smart
// component described on a builder slate (a board of lanes, never loose notes: builder-freeform.mjs), and a board asked for
// on a slate of one's own that holds none (named-board.mjs).
const methodsFor=(message,board,own=false)=>nativeRequestKind(message)==='draw' && !builderDescription(board,message) && !(own && namedBoard(board,message)) ? 'canvasConversation' : 'nativeCanvas'
const BOARD_FORMATS=['launch-plan','pipeline','budget']
const staleSaid=why=>`${KEEP_WHY[why]} Say what to change and it is made for the slate as it is now, or discard it.`
const WARNINGS={
  removes:count=>`This removes ${count===1?'a note or connection':(count||'some')+' notes or connections'}.`,
  rewrites_text:count=>`This rewrites the text of ${count} notes.`,
  others_notes:()=>'This changes notes someone else wrote.',
  widens_audience:()=>'This puts content where more people can see it.',
  widens_access:(_count,reason)=>reason?.say || 'This gives more people access.',
  // a contact or a price on a design that differs from theirs (server/exec/design-draft.mjs designWarning)
  design_check:(count,reason)=>reason?.words || '',
  own_facts:(count,reason)=>reason?.words || '',
  breaks_board_rule:(count,reason)=>`This moves ${count===1?'a card':(count||'some')+' cards'} past the board's rules: ${(reason?.rules||[]).join(' ')}`.trim(),
  said_left:count=>PANE_WORDS.changesLeft(count),
  words_lost:(_count,reason)=>held.ask?.wordsLostLine(reason) ?? '',
}

// A preview that makes the slate one with a board: kept, the board's own panel takes this one's place.
const goesToBoard = d => Boolean(d && (d.mode==='play' || d.canvas?.workshop))

export default function NativeCanvasConversation({shareId,board,onClose,onKeep,onKeeping=null,onCanvasKey=null,onPreview,onStay=null,readNodes,readSelection=null,readFrame=null,about=null,selection:frame=null,slateNow=null,library=null,canvasBar=null,away=false,onOpen=null,arrived=null,canEdit=false,isOwner=false,mayEdit=false}) {
  const {useDesignTalk,useMakeTurn,settledDesign,firstAsk,followRun,paneMessage,paneNext,DOOR}=held.ask ?? NO_ASK
  // The library view, when it is open in place of the conversation (Back returns to the chat).
  const [view,setView]=useState(null)
  const [text,setText]=useAskDraft(shareId), [draft,setDraft]=useState(null), [error,setError]=useState('')
  const [dropped,setDropped]=useState(null)
  const draftNow=useRef(null)
  draftNow.current=draft
  // What is in flight: 'asking' while a preview is prepared, 'keeping' while it is saved.
  const [busy,setBusy]=useState(null)
  // Kept, and nothing written or asked since: Undo and Redo in the box are the canvas's (undo-after-keep.mjs).
  const keptQuiet=useRef(false)
  // The preview whose next drawing is being made (DrawingPicks): Keep waits for it.
  const [redrawingId,setRedrawingId]=useState(null)
  const redrawing=Boolean(draft) && redrawingId===draft.id
  const drawingNext=redrawing || Boolean(draft?.drawing && busy==='asking')
  // How long the preview being drafted has taken, read at each of PREVIEW_WAIT_STEPS: the words above the box say what
  // is happening and that a big drawing takes longer, instead of one line for a minute (chat-words.mjs).
  const [waited,setWaited]=useState(0)
  useEffect(() => {
    if(busy!=='asking') {setWaited(0);return undefined}
    const start=Date.now()
    const timers=PREVIEW_WAIT_STEPS.map(ms=>setTimeout(()=>setWaited(Date.now()-start),ms))
    return () => timers.forEach(clearTimeout)
  }, [busy])
  // A goal picked on the empty slate's first turn (Make an infographic, Make a presentation, Build a course: start-goals.mjs):
  // Slatebox has asked its question, and the next message is the answer, sent as the goal's own words (goalMessage).
  const [goal,setGoal]=useState(null)
  // A refusal the pay sheet answers (Get Pro, top up…), with the message it refused, to send again after.
  const [refusal,setRefusal]=useState(null)
  // A guest's refused request runs again, once, as soon as they save their work (register).
  useRerunWhenSaved(isGuestRefusal(refusal) ? refusal : null, pending => ask(pending.message,{shown:pending.shown,quiet:pending.quiet}))
  const inFlight=useRef(false), asked=useRef(0), before=useRef(''), input=useRef(null)
  // the next message, begun on the start page while this slate was made, is written on here
  useEffect(()=>handNext({box:()=>input.current,set:setText}),[])
  // This page was left: nobody sees a preview that is ready now, so it is dropped and never asked for (asking charges it).
  const left=useRef(false)
  const hand=useHandOver(shareId)
  useEffect(() => {left.current=false;return () => {left.current=true}}, [])
  // A design being made in steps (server/design): followed until it ends, its step said above the box. Each better version
  // takes the last one's place on the canvas, and any of them can be kept. A page that closes stops it.
  const designRun=useRef(null)
  const [designStep,setDesignStep]=useState(null)
  const leaveDesign=()=>{designRun.current?.leave();designRun.current=null;setDesignStep(null)}
  useEffect(() => () => {designRun.current?.leave()}, [])
  // The turn waiting for its answer (its "thinking" bubble goes if the person cancels).
  const pendingTurn=useRef(null)
  const historyKey = talkKey(Meteor.userId(),shareId)
  const whose=useRef(null)
  whose.current ??= ownerOf(Meteor.userId())
  const [history,setHistory] = useState(() => {
    try {
      const rows = JSON.parse(localStorage.getItem(historyKey) || '[]')
      return Array.isArray(rows) ? rows.filter(turn => typeof turn?.message === 'string' && typeof turn?.reply === 'string')
        .map(({id,message,sent,reply,attach,agent,failed,added,suggestion,quiet,files,shownFiles,gone}) => ({id,message,reply,...(typeof sent==='string' && {sent}),...(typeof suggestion?.actionId==='string' && suggestion.actionId && {suggestion:{actionId:suggestion.actionId}}),...(agentOfTurn(agent) && addedOf(added) && {added:addedOf(added)}),...(attach?.type==='catalog' && Array.isArray(attach.entries) && {attach:{type:'catalog',entries:attach.entries.filter(e=>typeof e==='string').slice(0,10)}}),...(attach?.type==='design' && {attach:{type:'design'}}),...(attach?.type==='feedback' && typeof attach.draft?.text==='string' && {attach:{type:'feedback',draft:{text:attach.draft.text.slice(0,4000),kind:FEEDBACK_KINDS.includes(attach.draft.kind) ? attach.draft.kind : null}}}),...(attach?.type==='intent' && storedIntent(attach.intent) && {attach:{type:'intent',intent:storedIntent(attach.intent)}}),...(attach?.type==='card' && typeof attach.card?.kind==='string' && JSON.stringify(attach.card).length<20000 && {attach:{type:'card',card:attach.card}}),...(agentOfTurn(agent) && {agent:agentOfTurn(agent)}),...(failed===true && {failed:true}),...(quiet===true && {quiet:true}),...(Array.isArray(files) && {files:files.filter(f=>typeof f?.name==='string').slice(0,10).map(f=>({name:f.name.slice(0,120),kind:String(f.kind || ''),...(typeof f.id==='string' && {id:f.id})}))}),...(shownFiles===true && {shownFiles:true}),...(gone===true && {failed:true,next:{kind:'retry'}})})).slice(-TALK_KEPT) : []
    } catch {return []}
  })
  const brief=board.options?.creationBrief
  // The talk this slate began with (its first words, what was asked, the plan): the beginning of this same conversation.
  const began=useBegan(shareId)
  // Invited agents on this slate (enterprise; none where it is locked): "@GitHub …" asks one here,
  // and only here (its chip shows what it did and opens this conversation, never a box of its own).
  const agents=useAtomValue(askableAgentsAtom)
  // Every agent the corner shows on this slate, a visiting MCP agent too: the "isn't on this slate" reply lists them all.
  // Read when a message is sent (the roster changes every second while an agent works; this never re-renders on it).
  const rosterStore=useStore()
  const openChip=useSetAtom(openAgentAtom)
  // Edit on a feedback card: the Send feedback dialog, with the draft (components/feedback/FeedbackDialog.jsx).
  const openFeedback=useSetAtom(feedbackOpenAtom)
  // Import a diagram, opened at a picture or document (the agent reads it; ImportDiagramDialog).
  const openImport=useSetAtom(importDiagramDialog)
  // Who the conversation is with: after "@GitHub", follow-ups go to GitHub until the person clears it
  // ("Replying to GitHub ×") or names someone else ("@Slatebox", "@Linear"). For this visit only: a
  // reload starts with Slatebox, so a message is never sent to an agent the person can't see chosen.
  const [replyingTo,setReplyingToState]=useState(null)
  // Few of today's free agent requests left (or none): said under the conversation after the agent answers.
  const [agentLeft,checkAgentLeft]=useAgentLeft(shareId)
  // A refusal (today's free agent requests used up, the network's too) is the newest thing said: brought into
  // sight in the conversation, even one read from the top (the empty slate's board cards above it).
  const refusalRef=useRef(null)
  useEffect(() => { if(refusal && !busy) refusalRef.current?.scrollIntoView?.({block:'nearest'}) }, [refusal, busy])
  const setReplyingTo=agentId => setReplyingToState(agentId || null)
  const replying=replyingTo ? agents.find(a=>a.agentId===replyingTo && a.canAsk) ?? null : null
  // The @ picker in the box: the agents routeMessage can reach by "@name" (and @Slatebox while replying
  // to one). With none on the slate, it says how to invite one: + Invite agent here, else Integrations.
  // Where neither is possible (a guest, enterprise code locked) there is no picker, never an empty one.
  const inviteAvailable=useAtomValue(inviteAvailableAtom)
  const requestInvite=useSetAtom(inviteRequestAtom)
  const outsideApps=useOutsideApps()
  const integrationsOpen=Boolean(Meteor.userId()) && enterpriseState(Meteor.settings).unlocked && outsideApps
  const mentionList=mentionItems(agents,{replyingTo:replying?.agentId ?? null})
  const mentionInvite=inviteAvailable ? {onInvite:()=>requestInvite(input.current)} : integrationsOpen ? {href:'/integrations'} : null
  const mentions=mentionList.length || mentionInvite ? {items:mentionList,invite:mentionInvite} : null
  // The vendors a message may name ("connect to PostHog"): the integrations this server offers, read once and only
  // where integrations run (integrations.connectables). Elsewhere there are none, so no message is read as one.
  const vendorsRead=useRef(null)
  const chatVendors=()=>{
    if(!integrationsOpen) return Promise.resolve([])
    if(!vendorsRead.current) vendorsRead.current=Meteor.callAsync('integrations.connectables',{}).then(res=>Array.isArray(res?.cards) ? res.cards : []).catch(()=>{vendorsRead.current=null;return []})
    return vendorsRead.current
  }
  // Share, present, Join by phone, Slatebox Live and the huddle by plain words (chat-intents/share-present.mjs): a card
  // whose buttons run the registry's own actions as this person (chatActions.run), or this screen's own steps.
  const cardSession=useRef(createCardSession())
  const [,setSearchParams]=useSearchParams()
  const setHuddleOn=useSetAtom(huddleEnabled)
  const cardHost=useMemo(()=>({shareId,session:cardSession.current,guest:()=>Meteor.user()?.isAnonymous===true,run:runChatAction,
    client:chatClientSteps({setSearch:next=>setSearchParams(next),setHuddleOn,slateId:board?._id || null}),
    slots:{place:()=><EnterpriseSlot name="place.present.menu" variant="card" shareId={shareId} />}}),[shareId,board?._id])
  // Invites an agent asked to email (invites.email): each waits here for the owner's Send.
  const [pendingInvites,setPendingInvites]=useState([])
  useEffect(() => {
    if(!Meteor.userId()) return undefined
    let gone=false
    Meteor.callAsync('invites.pendingEmail',{shareId}).then(res=>{if(!gone) setPendingInvites(res?.invites || [])}).catch(()=>{})
    return () => {gone=true}
  }, [shareId])
  // Words asked from outside the conversation (a link to this slate's call: CanvasToolbar), once it is open.
  const [chatAsk,setChatAsk]=useAtom(chatAskAtom)
  useEffect(() => {
    if(!chatAsk?.text) return
    setChatAsk(null)
    ask(chatAsk.text,{to:'slatebox'})
  }, [chatAsk?.nonce])
  // "Ask in chat" on an agent's chip: replying to it, the box ready to type.
  const [chatWith,setChatWith]=useAtom(openChatWithAtom)
  useEffect(() => {
    if(!chatWith?.agentId) return
    setReplyingTo(chatWith.agentId)
    setChatWith(null)
    // the box takes focus and keeps it while the agent's details close: once their popover has gone, never a gap on the
    // page body (focusChatBox; r2w3-1213 walk B: body from ~180 to ~600 ms with the old 600 ms retry)
    // (kept in a ref and stopped only on unmount: setChatWith(null) above re-runs this effect at once, and a cleanup here
    // would stop it 7 ms after it started; r2w2-1213 re-walk)
    requestAnimationFrame(()=>{holdFocus.current?.();holdFocus.current=focusChatBox(()=>input.current)})
  }, [chatWith?.nonce])
  const holdFocus=useRef(null)
  useEffect(() => () => holdFocus.current?.(), [])
  // What Slatebox's AI is told of the conversation: its own turns, and an agent's as what this page
  // knows for certain ("GitHub was asked this and suggested 2 notes"), so "make notes about those"
  // has something to point at. Never the agent's own words: they were written from an outside
  // server's answer, and Slatebox's AI must not take them as its own.
  const aiHistory=()=>talkSent(history.filter(turn=>!turn.pending && !turn.failed && !turn.waiting && !turn.answers && !turn.either && turn.message)
    // files: a file went with it, so what it says may be from that file (the server opens no address it was not given: exec/addresses.mjs)
    .map(({id,message,sent,reply,agent,added,files,quiet})=>({...(files?.length && {files:true}),message:sent ?? message,reply:(agent ? agentSummary(agent.name,added) : id===draft?.turn ? previewSaid(draft) : quiet ? withOpenPoint(reply,began) : reply)})),{lost:history.length>=TALK_KEPT})
  // An agent's own thread: the person's last messages to it and what landed (counts), for a follow-up's context.
  const agentHistory=name=>history.filter(turn=>!turn.pending && !turn.failed && turn.agent && sameAgentName(turn.agent.name,name)).slice(-3).map(({message,added})=>({message:message.slice(0,1200),...(addedOf(added) && {added:addedOf(added)})}))
  // A preview is made against the drawing as it was asked about. Once the drawing has moved on
  // (a note moved, renamed or deleted, by this person or a teammate) Keep would be refused, so it
  // is not offered, and the preview, drawn against the old drawing, leaves the canvas.
  // (false, or why Keep can't take it: conversation-preview.mjs KEEP_WHY. It stays in the talk either way.)
  const [stale,setStale]=useState(false)
  // While a Keep is saved, the note it adds may reach this page before its answer does: that is no one else's change.
  const keepAsked=useRef(false)
  // Under the canvas, the sheet stays as low as it was for the preview once it is kept, so what was kept is not covered:
  // until the next message.
  const [roomKept,setRoomKept]=useState(false)
  useEffect(() => {
    setStale(false)
    // (a design is a page of its own beside whatever the slate holds, so nothing that moves there makes it old)
    if(!draft || draft.run) return undefined
    const check=()=>{try {if(!keepAsked.current && readNodes()!==before.current) setStale('stale')} catch {}}
    check()
    const timer=setInterval(check,600)
    return () => clearInterval(timer)
  }, [draft])
  // The page was loaded again while it waited: it waits again, in its own turn.
  useWaitingPreview({panel:'slate',shareId,draft,readNodes,free:()=>!draftNow.current && !inFlight.current,put:(kept,nodes)=>{
    before.current=nodes
    const {gone:_g,...row}=historyNow.current.find(turn=>turn.id===kept.turn) ?? {id:kept.turn || kept.id,message:kept.message}
    remember({...row,reply:'',preview:true})
    setDraft(kept)
  }})
  // the words when a preview was charged as it was shown (shownPreview.js)
  const charged=draft?.charged || ''
  // The conversation as shown, and as kept on this device (a turn still waiting is shown, never kept).
  // A turn that is not to be shown as said (`quiet`): the plan's own words for the drawing it begins, sent as they are.
  const historyNow=useRef(history)
  historyNow.current=history
  function store(next) {
    historyNow.current=next
    setHistory(next)
    if(!wordsBelong(whose.current,Meteor.userId())) return
    // (a preview does not outlive the page: its turn is kept as one that can be asked again)
    try {keepRows(localStorage,historyKey,next.filter(turn=>!turn.pending && !turn.waiting && !turn.either && !turn.answers).map(({signIn:_s,preview,...turn})=>preview ? {...turn,reply:PANE_WORDS.gone,gone:true} : turn).map(({next:_n,hint:_h,pending:_p,...turn})=>keptTurn(turn)))} catch {}
  }
  // A turn kept in the conversation (and on this device), with what it shows; it replaces a turn of the same id.
  function remember(entry) {
    const rows=historyNow.current
    const at=rows.findIndex(turn=>turn.id===entry.id)
    store(at>=0 ? rows.map(turn=>turn.id===entry.id ? entry : turn) : [...rows,entry].slice(-TALK_KEPT))
  }
  // Designs (design/useDesignTalk.jsx): what is selected, what a sentence does to it, and the cards under its reply.
  const madeNow=useRef(null)
  // What they asked for with a design ("a flyer and a board with the jobs until then"), on a slate of their own with no board on it yet:
  // a request of its own once the design is there (design/talk.mjs). whole: all they said, for the day and the place.
  const boardToo={may:()=>isOwner && canEdit && !board.creative && board.library?.mode!=='build',
    make:(part,whole)=>{if(inFlight.current || draftNow.current) return false;ask(part,{notFeedback:true,fresh:true,outside:true,beside:whole,under:{via:'nativeCanvas'}});return true}}
  // (planned: a drawing the start page's plan asked for, which makes what stands beside it too)
  const design=useDesignTalk({planned:id=>historyNow.current.find(turn=>turn.id===id)?.quiet===true,onLeave:hand.leaves,made:()=>madeNow.current,onAgent:message=>ask(message,{notFeedback:true,byAgent:true}),onBoard:boardToo,shareId,slateNow:canEdit ? slateNow : null,viewed:!canEdit && mayEdit ? slateNow : null,readNodes,selection:frame,readFrame,busy:Boolean(busy),drafted:Boolean(draft),onKeeping,onStay,onKeep,onLanded:one=>landed.put(one),
    onTurn:(turnId,said)=>{const row=historyNow.current.find(turn=>turn.id===turnId);if(row) remember({...row,...said,pending:false,failed:false,next:undefined})}})
  // What is made on an empty slate of theirs is on it at once (useLanded.jsx). landing: what is drawn until its notes are here.
  const [landing,setLanding]=useState(null)
  const landed=useLanded({shareId,readNodes,step:onCanvasKey,busy:Boolean(busy || draft),say:({turn},reply)=>{const row=historyNow.current.find(({id})=>id===turn);if(row) remember({...row,reply,failed:false,next:undefined})},
    ask:({turn})=>{const row=historyNow.current.find(({id})=>id===turn);return row && ask(row.sent ?? row.message,{shown:row.message,replace:row.id,quiet:row.quiet===true,attached:row.files?.some(file=>file.id) ? row.files : null,shownFiles:row.shownFiles===true,to:'slatebox',outside:true,fresh:true,anew:true})}})
  // The draft is drawn on the canvas while it waits for Keep or Discard.
  useEffect(() => { onPreview?.(landing ? {canvas:landing,landing:true} : draft?.canvas && stale!=='stale' ? {canvas:draft.canvas} : design.canvas ? {canvas:design.canvas} : null) }, [landing,draft?.canvas,stale,design.canvas])
  useEffect(() => () => onPreview?.(null), [])
  // a line of what was done beside the canvas (tellChat.mjs), as Slatebox's own turn
  useEffect(() => {
    const told=event=>{if(event.detail?.shareId!==shareId) return;event.preventDefault();remember(event.detail.turn)}
    window.addEventListener(TOLD,told)
    return () => window.removeEventListener(TOLD,told)
  }, [shareId])
  const forget=id=>store(historyNow.current.filter(turn=>turn.id!==id))
  // A drawing asked for past the draft burst (canvasConversation.preview says busy, with retryAfterMs): the wait is
  // counted down in its turn ("One moment: I can start the next one in 20 seconds."), and the request is sent
  // again when the time is up, while the person stays: up to DRAFT_WAIT_TRIES times in a row, then Try again. A newer
  // request gives it way (its turn says so, with Try again); closing the conversation drops it.
  const [draftWait,setDraftWait]=useState(null)
  // The board asked for with a design (boardToo) stays that board when it is sent again, by itself or by them.
  const boardOf=turn=>turn?.beside ? {beside:turn.beside,under:{via:'nativeCanvas'}} : {}
  // The preview, a request on its way or waiting its turn, one refused for now, and words back in the box are only on this page.
  useReleaseHold(draft || draftWait || busy || refusal || text.trim())
  useEffect(() => {
    if(!draftWait) return undefined
    const tick=()=>{
      if(asked.current!==draftWait.turn) {setDraftWait(null);return}
      const left=draftWait.until-Date.now()
      if(left>0) {remember({...historyNow.current.find(row=>row.id===draftWait.id),id:draftWait.id,message:draftWait.shown,reply:draftWaitWords(left),waiting:true});return}
      setDraftWait(null)
      ask(draftWait.message,{shown:draftWait.shown,replace:draftWait.id,outside:draftWait.outside,waits:draftWait.waits,quiet:draftWait.quiet,attached:draftWait.attached,shownFiles:draftWait.shownFiles,...boardOf(historyNow.current.find(row=>row.id===draftWait.id))})
    }
    const timer=setInterval(tick,1000)
    return () => clearInterval(timer)
  }, [draftWait])
  // "@name …": the invited agent of that name answers in this conversation, as itself (its name,
  // colour and mark), and what it suggests appears on the slate as one group to keep or discard there.
  // Only its inviter can ask it. A failure is its reply, with what to do next.
  async function askAgent({agent,request},message,turn,row) {
    const {id}=row
    const who=agentOfTurn(agent)
    // What it answered is also what a voice session's agent says (voiceRun).
    const answer=(reply,extra={})=>{remember({...row,reply,agent:who,...extra});return replyAnswer(reply)}
    if(!agent.canAsk) return answer(agent.why || `Only ${agent.inviterName || 'the person who invited it'} can ask ${agent.name}.`)
    if(request.length<2) return answer(`What should ${agent.name} do? Write it after @${agent.name}.`)
    remember({...row,reply:'',agent:who,pending:true})
    pendingTurn.current=id
    try {
      // The turn's id is the ask's key: sent again (a reconnect, Try again), it is answered once.
      const result=await agent.ask(request,agentHistory(agent.name),{askId:id})
      if(turn!==asked.current) return
      answer(agentChatReply(agent.name,result),{...(addedOf(result?.added) && {added:addedOf(result.added)}),...(waitsOnChip(result) && {next:{kind:'chip',agentId:agent.agentId}})})
    } catch(e) {
      if(turn!==asked.current) return
      const {text:reply,next}=agentErrorReply(agent.name,e)
      answer(reply,{failed:true,next:{kind:next,agentId:agent.agentId,refusal:next==='pay' ? {error:e.error,reason:e.reason,details:e.details,message} : null}})
    }
  }
  // The server hears that something was said here, never the words: a new slate is in My slates from then on, also when all
  // that came of it is this conversation (server/slates-opened). Once a visit; not heard, it is told with the next message.
  const toldWorked=useRef(false)
  const tellWorked=() => {
    if(toldWorked.current) return
    toldWorked.current=true
    Promise.resolve(Meteor.callAsync('slates.workedOn',shareId)).then(heard=>{toldWorked.current=heard!==false},()=>{toldWorked.current=false})
  }
  // What is asked leaves the message box if it stands there; anything else being written stays (a press on Try again, on an answer).
  const unwrite = words => setText(now => (now.trim()===words.trim() ? '' : now))
  // notFeedback: asked again from a feedback card's "No, do it on the slate": the words go to the slate as they are.
  // outside: the words were not typed by the person (an agent's starter, a library entry's add message, the voice agent,
  // the brief): a share/present card they open runs nothing, and an action they name waits for the person's click on its card.
  // quiet: the words are the page's own (the plan's drawing), sent and never shown as something the person said.
  // batch: the files sent with it (useChatFiles take). press: something picked (a board, a kind), so with a preview waiting it is
  // another thing, never words about the preview. fresh: made anew, whatever waits. attached: files sent before that go again; along: with an
  // earlier message, so one that is no longer kept is left out. alone: none of an earlier message goes along.
  // shown: what the person typed, where the message says what was picked with it ("Make a flyer: …"): the talk shows their words only.
  // While a preview waits, what is written changes it: it is sent with the preview's id (`view.revise`), and the preview that is
  // shown stays, and can be kept, until the new one is there.
  async function ask(message,{to=null,replace=null,notFeedback=false,outside=false,byAgent=false,waits=0,quiet=false,batch=null,attached=null,press=false,fresh=false,sends=null,shownFiles=false,along=false,alone=false,anew=false,under=null,beside=null,shown=message,tried=false}={}) {
    if(inFlight.current || !message.trim()) return
    const revising=fresh ? null : draftNow.current
    // a diagram they pasted goes to its importer (tried: it could not read it, and the agent does; under: another chat's, its answer on its way: the importer's, or the agent's)
    const paste=under ? under.paste ?? null : !canEdit || tried || attached || byAgent ? null : pasteIn(message===batch?.pasted ? '' : message,batch)
    if(paste) shown=pastedShown(paste) // eslint-disable-line no-param-reassign
    if(revising) {
      const thing=press || paste || (batch && placesApart(message,batch.files)) ? 'go on' : otherThing(message,[revising.title,previewHeading(revising)].join(' '))
      if(thing) {
        const kind=revising.format==='design' && revising.title ? 'the '+String(revising.title).toLowerCase() : 'this'
        remember({id:replace || 'turn-'+Date.now(),message:shown,...(shown!==message && {sent:message}),reply:PANE_WORDS.either(kind),either:{next:thing==='go on' ? thing : 'make the '+thing,options:{to,notFeedback,outside,quiet,batch}}})
        unwrite(message)
        return replyAnswer(PANE_WORDS.either(kind))
      }
    }
    if(paste) return putPasted(paste,{message,replace,batch,under})
    // going on with what landed is their word that it stays: what waited for that (the save card, Bring a teammate) may ask now
    if(!anew) {if(['here','changed'].includes(landed.on?.phase)) markAgentKept(shareId);landed.over()}
    keptQuiet.current=false
    inFlight.current=true;setBusy('asking');setError('');setRefusal(null);setRoomKept(false)
    tellWorked()
    const turn=++asked.current
    const asOf=readNodes()
    if(!revising) before.current=asOf
    // The person's message is in the conversation at once, whatever happens next.
    const id=replace || 'turn-'+Date.now()
    // A drawing still waiting out the draft burst gives way to this newer request: never a countdown left frozen.
    historyNow.current.filter(row=>row.waiting && row.id!==id).forEach(waiting=>remember({...waiting,waiting:false,reply:DRAFT_WAIT_GAVE_WAY,failed:true,next:{kind:'retry'}}))
    const row={id,message:shown,...(shown!==message && {sent:message}),...(quiet && {quiet:true}),...(beside && {beside}),...((batch?.files || attached) && {files:batch?.files ?? attached,...(shownFiles && {shownFiles:true})})}
    const tell=entry=>remember({...row,...entry})
    let direct=false, again=false, passed=null, going=null
    unwrite(message)
    try {
      // Who it goes to: a named agent, the agent the conversation is with, or Slatebox (routeMessage).
      const route=routeMessage(message,{agents,replyingTo,to})
      setReplyingTo(route.replyingTo)
      if(route.kind==='agent') return row.files ? (tell({reply:PANE_WORDS.agentFiles(route.agent.name),failed:true}),replyAnswer(PANE_WORDS.agentFiles(route.agent.name))) : await askAgent(route,message,turn,row)
      // A question only an invited agent can answer (Slatebox can't read GitHub): say so, and offer both.
      if(route.kind==='hint') {
        const reply=`Slatebox can't read ${route.agent.name}. ${route.agent.name} can answer that: ask @${route.agent.name}.`
        tell({reply,hint:{agentId:route.agent.agentId,name:route.agent.name}})
        return replyAnswer(reply)
      }
      // The drawing the start conversation planned (a flyer that says "share", a sign asking for feedback) is drawn: its words
      // are never taken for one of the cards below.
      const settled=revising ? null : settledDesign(board,message)
      // the files have to be there first: the turn says what it waits for
      let files=attached?.map(({id:fileId})=>fileId).filter(Boolean) ?? null
      if(batch) {
        tell({reply:'',pending:true,...(!batch.done && {waitsFor:batch.names})})
        pendingTurn.current=id
        const there=await batch.ready().catch(()=>null)
        if(turn!==asked.current) return
        if(!there) {
          batch.back(chatFiles)
          if(shown!==PANE_WORDS.hereIs(batch.names)) setText(now=>now.trim() ? now : shown)
          tell({reply:PANE_WORDS.notUploaded(...batch.missing()),failed:true})
          return {text:PANE_WORDS.notUploaded(...batch.missing()),ok:false}
        }
        files=there.map(({id:fileId})=>fileId)
        row.files=there.map(({id:fileId,name,kind})=>({id:fileId,name,kind}))
      }
      // with files the words are the agent's: none of the readings by rule below. About a preview that waits, only the cards
      // (share, import, connect) are still read.
      const withFiles=Boolean(files?.length)
      direct=withFiles || Boolean(revising)
      if(settled || direct || under) notFeedback=true // eslint-disable-line no-param-reassign
      // Feedback for the Slatebox team ("feedback: …", "I wish Slatebox could …"): a card to send, edit or dismiss,
      // or take back to the slate. No agent call. "Send feedback" with nothing more opens the dialog, empty.
      if(!notFeedback && isFeedbackRequest(message)) {
        const draft=feedbackDraft(message)
        if(!draft.text) {
          const reply='Send feedback is open. Write it there.'
          tell({reply})
          openFeedback({via:'chat'})
          return replyAnswer(reply)
        }
        const reply='That sounds like feedback for the people who make Slatebox. Check it, then send it.'
        tell({reply,attach:{type:'feedback',draft}})
        return replyAnswer(reply)
      }
      // A page of a design: what plainly changes it is read by rule and lands here, with no agent call (design/talk.mjs). What
      // only an agent can say goes on with the page it is about (`does`), or in other words (`send`).
      // "What can you do?": said here, and the tray opens on it (ask-pane.mjs trayOpen)
      if(!direct && !under && askedWhatYouDo(message)) {
        tell({reply:PANE_WORDS.can})
        return replyAnswer(PANE_WORDS.can)
      }
      const first=settled || withFiles || under || byAgent ? null : design.keepFirst(message)
      if(first) { tell({reply:first}); return replyAnswer(first) }
      const changed=settled || direct || under ? null : byAgent ? {send:message} : await design.answer(message,{turn:id})
      if(turn!==asked.current) return
      if(changed?.reply) {
        const {keep:unread,...kept}=changed
        tell({...kept})
        // (words nobody read go back in the box, to say another way)
        if(unread && !outside) setText(now=>now.trim() ? now : shown)
        return replyAnswer(changed.reply)
      }
      // "Make a presentation about our Q3 plan" on an empty slate (start-goals.mjs makeRequest): there is nothing to present
      // yet, so the topic is drawn first (previewed and kept as any drawing), and its Keep opens the presentation card.
      // Never on a board builder's slate: there a description is the board (methodsFor, builderDescription).
      // (all that was said about a preview, to make it again: never cut, and what no longer goes along is said)
      const all=sends ? fitWhole(sends) : null
      if(sends && !all) {
        tell({reply:PANE_WORDS.tooMuch,failed:true})
        if(!outside) setText(now=>now.trim() ? now : shown)
        return {text:PANE_WORDS.tooMuch,ok:false}
      }
      const withLeft=answer=>(all?.left ? {...answer,warnings:[...(answer.warnings || []),{rule:'said_left',count:all.left}]} : answer)
      const made=under ? {draw:message} : withFiles || all ? {draw:all?.text ?? message} : revising ? null : changed ? {draw:changed.send || message} : board.library?.mode==='build' ? null : makeRequest(message,{empty}) || (settled && {draw:message})
      // An action said in words ("import from Canva", "import this file"): its card, here, with no agent call.
      // Only the person's click on the card runs the action: the same registry actions as MCP, exec and the API.
      // A tool this server has not turned on (SharePoint and OneDrive while their switch is off): it says so plainly.
      // How to connect an agent over MCP ("How do I connect Claude Code or Cursor to this slate?"): this install's MCP
      // address and setup, with no agent call (chat-intents/agent-connect.mjs, first in route.mjs ROUTE_ORDER).
      const agentConnect=settled || withFiles ? null : matchAgentConnect(message,{origin:Meteor.absoluteUrl()})
      if(agentConnect) {
        tell({reply:agentConnect.say})
        return replyAnswer(agentConnect.say)
      }
      // "A board of my open PRs": the person's own items from a tool they connected, on a board here,
      // with no agent call. Said any other way, the agent finds out what is meant (server/own-facts.mjs).
      const toolBoard=changed || direct || settled ? null : matchToolBoard(message)
      if(toolBoard) {
        tell({reply:'',pending:true})
        pendingTurn.current=id
        const reply=await askToolBoard({shareId,message}).catch(err=>err.reason || 'That could not be done just now. Try again.')
        if(turn!==asked.current) return
        tell({reply})
        return replyAnswer(reply)
      }
      // The one import step every chat on a slate reads (chat-intents/route.mjs routeImport; a board's chat reads it too).
      const picked=made ? null : routeImport(message,{importSources:enterpriseSlots.get('chat.importSources') || [],importUnavailable:enterpriseSlots.get('chat.importUnavailable') || [],acceptImportCard:name=>Boolean(chatCard(name))})?.match
      if(picked && !picked.card && picked.say) {
        tell({reply:picked.say})
        return replyAnswer(picked.say)
      }
      if(picked && chatCard(picked.card)) {
        const reply=importReply(picked) || 'Here it is.'
        tell({reply,card:{name:picked.card,intent:picked.intent,params:picked.params}})
        return replyAnswer(reply)
      }
      // Share, present, rooms, Live and the huddle ("share with ana@example.com as editor", "present to everyone here",
      // "start a huddle"): a card, with no agent call. Anything else, a drawing about sharing too, goes on as before.
      const sharePresent=made ? null : aboutKeptDrawing(message) ? null : matchSharePresent(message,{rooms:roomsHere(),live:liveCanOpen(),places:enterpriseState(Meteor.settings).unlocked,solids:solidsHere(),sound:soundHere(),afterSound:cardSession.current.sound,links:sharedLinksHere(),leading:Boolean(cardSession.current?.live),stepIsNote:stepNotes(cardSession.current,slateNoteTexts({nodes:(()=>{try {return JSON.parse(readNodes())} catch {return null}})()}))})
      cardSession.current.sound=sharePresent?.intent==='present.sound'
      if(sharePresent) {
        const typed=!outside
        const reply=openCard(sharePresent,{shareId,session:cardSession.current,typed})?.title || 'Here you go.'
        tell({reply,attach:{type:'sharePresent',match:{intent:sharePresent.intent,params:sharePresent.params,typed}}})
        return replyAnswer(reply)
      }
      // Facilitation and slate controls said in words ("start a vote", "delete this slate", "turn on the grid"): the
      // registry action the slate menu, MCP and exec run, through its card (a confirm first for anything destructive,
      // the person's own click for a sign-off or a send). A drawing request matches nothing here and goes on as before.
      // A fact edit ("change the 6 to 7 and cite ...") is read only on a slate whose notes carry facts (the live one, else the saved one).
      const factsHere=!revising && typeof window!=='undefined' && slateCarriesFacts(window.slate?.v2 ?? window.slate) || (!revising && slateCarriesFacts(board))
      const facilitation=made ? null : matchFacilitationIntent(message,{factsHere})
      // A guest's comment: an account first, with the words back in the box, and the card opens once they have one.
      const guestComment=guestIntentRefusal(facilitation,Meteor.user()?.isAnonymous===true,FACILITATION_ROWS)
      if(guestComment) {
        forget(id);setText(shown)
        setRefusal({...guestComment,message,shown,quiet})
        return {text:guestComment.reason,ok:false}
      }
      if(facilitation) {
        tell({reply:'',pending:true})
        pendingTurn.current=id
        const out=await startIntent(facilitation,chatContext({typed:!outside}))
        if(turn!==asked.current) return
        tell({reply:out.reply || '',...(out.card && {attach:{type:'card',card:out.card}}),...(out.failed && {failed:true})})
        return replyAnswer(out.reply || '')
      }
      tell({reply:'',pending:true})
      pendingTurn.current=id
      // "Add the retro to project Launch": a copy of a library item in one of the person's projects, with no agent call.
      // Anything that only looks like it (no such project or item) goes on as usual.
      if(!made && !revising && readAddToProjectRequest(message)) {
        const added=await import('../../api/client/projectLibraryChat.js').then(m=>m.addLibraryItemFromChat(message))
        if(turn!==asked.current) return
        if(added) {
          tell({reply:added.reply})
          return replyAnswer(added.reply)
        }
      }
      // Something a person can do on the slate UI, asked in words ("connect to PostHog", "what's connected"): its card,
      // which runs the same registry action MCP, exec and the API call (chat-intents/index.mjs). Anything else goes on as before.
      const vendors=!made && needsVendors(message) ? await chatVendors() : []
      if(turn!==asked.current) return
      // The agents invited here, gallery and custom MCP alike: "remove Walk Ideas", "take DeepWiki off this slate".
      const intent=made ? null : intentForPerson(matchChatIntent(message,{vendors,onSlate:slateAgentsForIntents(agents),agentsHere:agents,shareId,integrations:integrationsOpen,pictures:held.ask?.picturesHere() ?? null}),{student:!freePicturesHere()})
      // A guest asking for what only a member gets (a course from this slate): Save your work, never a card that ends at a
      // refusal; the request runs again once they have saved (useRerunWhenSaved).
      const guestAsk=guestIntentRefusal(intent,Meteor.user()?.isAnonymous===true)
      if(guestAsk) {
        forget(id)
        setRefusal({...guestAsk,message,shown,quiet})
        return {text:guestAsk.reason,ok:false}
      }
      // (one photo it can mean: its Cut out is open already, and nothing is left to choose here)
      const cutting=intent && held.ask?.cutOutNow(intent)
      if(cutting) {
        remember({id,message,reply:cutting})
        return replyAnswer(cutting)
      }
      if(intent) {
        const reply=intentReply(intent)
        tell({reply,attach:{type:'intent',intent:storedIntent(intent)}})
        return replyAnswer(reply)
      }
      // "remove DeepWiki" or "take X off this slate" naming no agent here: said in plain words (with the agents that are
      // here), never an empty drawing preview. A note that says X is the drawing's to remove.
      const absent=made || revising ? null : notOnSlateReply(message,{vendors,canEdit,agentsHere:agentsOnSlateForReply(agents,rosterStore.get(rosterOnSlateAtom)),noteTexts:slateNoteTexts({nodes:(()=>{try {return JSON.parse(readNodes())} catch {return null}})()}),isOwner,mayEdit})
      if(absent) {
        tell({reply:absent.say})
        return replyAnswer(absent.say)
      }
      // The library reads "Add a retro" and answers "what can I add?" here, with no AI call.
      const lib=await libraryModule().catch(()=>null)
      if(turn!==asked.current) return
      const local=lib?.libraryTurn(message)
      if(local && !made && !revising) {
        const reply=local.all?'Here is everything you can add to this slate.':'These fit what you described.'
        tell({reply,attach:{type:'catalog',entries:local.entries}})
        return replyAnswer([reply,...local.entries.map(entry=>lib.catalogEntry(entry)?.title).filter(Boolean).slice(0,8)].join(' '))
      }
      // A recipe (an agent that keeps a slate up to date): drafted from the words and answered as its card.
      // Where none can be built here (no project, recipes off, signed out), the server says fallback and it is answered as usual.
      if(!made && !revising && nativeRequestKind(message)==='recipe') {
        const res=await Meteor.callAsync('nativeCanvas.recipe',shareId,message)
        if(turn!==asked.current) return
        if(!res?.fallback) {
          tell({reply:res.reply,...((res.recipe || res.setUp) && {attach:{type:'recipe',draft:res.recipe || null,projectId:res.projectId || null,words:res.setUp?.words || null}})})
          return replyAnswer(res.reply)
        }
      }
      // what is drawn: the person's words, or a presentation's topic as points worth presenting
      const drawing=made ? made.draw : message
      // the person's words choose the path (a builder slate's description is a board); a presentation's topic is drawn
      // (an answer to "Take it off or leave it on?" goes where designs are made, whatever its words)
      const via=under ? under.via : revising ? revising.via : files?.length ? methodsFor(message,board,isOwner) : made || quiet || answersIt(openIn(aiHistory()),message) ? 'canvasConversation' : methodsFor(message,board,isOwner)
      // The line selected on the canvas is what “this line” means.
      // a preview the server still holds is changed there; any other is made again from everything that was said
      const changes=revising && !revising.run && !stale && !sends
      const selection=via==='canvasConversation' && !design.ignores ? (readSelection?.() ?? null) : null
      // A phone-wide screen asks for a drawing that keeps to its width (a mind map round its center, not one long row).
      const narrow=via==='canvasConversation' && typeof window!=='undefined' && window.innerWidth<600
      // The page of a design in view is what a drawing asked for here is for.
      const pageId=via==='canvasConversation' && (drawingsHere() || design.on) ? (await import('../../api/common/design-art/brief.mjs')).pageInView(JSON.parse(readNodes()),readFrame?.()) : null
      // their words may be the answer to what was asked about a file, or speak of it: it goes along
      if(!files && !press && !quiet && !alone) passed=filesAlong(historyNow.current.filter(turn=>turn.id!==id && !turn.quiet),shown)
      if(passed) {
        files=passed.files.map(({id:fileId})=>fileId)
        Object.assign(row,{files:passed.files,shownFiles:true})
        tell({reply:'',pending:true})
      }
      // nothing here yet: what is made may be on the slate at once, if the server finds it empty and theirs too
      const lands=!revising && canEdit && !stale && (Boolean(beside) || noNotes(asOf))
      const seen=lands || narrow || pageId || design.on || files?.length || revising ? {...(lands && {lands:Random.id()}),...(beside && {beside}),...(narrow && {narrow:true}),...(pageId && {pageId}),...(design.on && via==='canvasConversation' && {choose:true}),...(changed?.does && {does:changed.does}),...(files?.length && {files}),...(changes && {revise:revising.id})} : null
      // (another chat's, when it gave way to this one: useHandOver.js; the first asking only)
      let given=under?.answer
      const ask=async view=>{
        const answering=given ?? withPreview(shareId,changes ? revising : null,()=>askNamed(shareId,name=>Meteor.callAsync(via+'.preview',shareId,drawing,aiHistory(),selection ?? null,{...view,ask:name},...(via==='canvasConversation' ? [{teamId:pageTeam()}] : [])),view?.lands))
        given=null
        going=revising ? null : hand.begin({text:message,shown,quiet,files:row.files ?? null,shownFiles:row.shownFiles===true,via,answer:answering})
        if(await hand.overtaken(going)) return null
        const ready=await answering
        // canceled while it was prepared: what it holds goes back, as on Discard
        if(turn!==asked.current) {dropPreview(via,ready?.id);return null}
        const answer=withLeft(await shownPreview(shareId,ready,{here:()=>turn===asked.current && !left.current,aloud:outside}))
        if(turn!==asked.current || (left.current && ready?.tellShown)) {dropPreview(via,ready?.id);return null}
        return answer
      }
      let res=await ask(seen)
      if(!res) return
      // (under a name of its own: the first one's answer is kept under the first name)
      const askUsual=unfit=>ask({...seen,...(lands && {lands:Random.id()}),unfit})
      if(res.provider==='ai' || res.reply) checkAgentLeft()
      // designs or a drawing to choose, or a change to the page the agent named: landed as a press on its bar would
      if(design.on && (res.run || res.action || res.drawing?.on)) {
        const out=await design.take(res,{turn:id,message})
        if((out.left && await hand.overtaken(going)) || turn!==asked.current) return
        checkAgentLeft()
        if(!out.unfit) {
          const {failed,left:_left,...said}=out
          if(res.files || all?.left) said.reply=withLeftOut(said.reply,[...(res.files || []),...saidLeft(res)])
          tell({...said,...(failed && {failed:true,next:{kind:'retry'}})})
          return replyAnswer(out.reply)
        }
        // a page that does not hold all they said is never shown: the same words, drawn the usual way
        res=await askUsual(out.unfit)
        if(!res) return
        checkAgentLeft()
      }
      if(res.run) {
        const out=await followRun({call:(...args)=>Meteor.callAsync(...args),shareId,res,run:designRun,onStep:setDesignStep,onEnd:checkAgentLeft,onVersion:shown=>setDraft(was=>was?.canvas===shown.canvas ? was : {...withLeft(shown),...(res.files && {files:res.files}),message,via,turn:id,whole:wholeOf(revising,message),...(revising && {revised:true})})})
        if(turn!==asked.current) return
        if(out.shown) {
          const shownNow={...withLeft(out.shown),...(res.files && {files:res.files}),message,via,turn:id}
          if(lands) {
            const on=await land(shownNow,going)
            if(on.over) return
            if(on.said) return on.said
          }
          settleDraft(revising)
          tell({reply:'',preview:true})
          return spokenPreview(shownNow)
        }
        if(!out.unfit) {
          tell({reply:out.reply,...(out.failed && {failed:true,next:{kind:'retry'}})})
          return replyAnswer(out.reply)
        }
        res=await askUsual(out.unfit)
        if(!res) return
        checkAgentLeft()
      }
      if(res.reply) {
        // A question answered in words: nothing to keep, so it joins the conversation.
        // Their real items are in a tool they connected (server/own-facts.mjs): put on a board here, as "a board of my open PRs" is.
        if(res.toolBoard) {
          const reply=await askToolBoard({shareId,message:res.toolBoard}).catch(()=>res.reply)
          if(turn!==asked.current) {dropPreview(via,res.id);return}
          tell({reply})
          return replyAnswer(reply)
        }
        // A tool that is not connected, so nothing was drawn: its Connect, as if they had asked for it.
        const connect=res.connect ? intentForPerson(matchChatIntent('connect '+res.connect,{vendors:await chatVendors(),onSlate:[],agentsHere:agents,shareId,integrations:integrationsOpen}),{student:!freePicturesHere()}) : null
        if(turn!==asked.current) {dropPreview(via,res.id);return}
        const reply=withLeftOut(res.reply,[...(res.files || []),...saidLeft(res)])
        tell({reply,...(typeof res.suggestion?.actionId==='string' && {suggestion:{actionId:res.suggestion.actionId}}),...(connect && {attach:{type:'intent',intent:storedIntent(connect)}})})
        if(res.suggestion?.actionId) revealSuggestion(shareId,res.suggestion.actionId)
        return replyAnswer(reply)
      } else {
        // A launch plan, pipeline or budget is previewed by its own rules, loaded only now.
        if(BOARD_FORMATS.includes(res.format)) await import('slateboxjs/workshops/rules')
        if(turn!==asked.current) {dropPreview(via,res.id);return}
        // Nothing in it: said plainly, never offered to keep, and the box is free with their words in it.
        if(previewIsEmpty(res)) {
          tell({reply:revising ? PANE_WORDS.notChanged(NOTHING_MADE) : NOTHING_MADE,failed:true,next:{kind:'retry'}})
          if(!outside) setText(now=>now.trim() ? now : shown)
          return {text:NOTHING_MADE,ok:false}
        }
        // The preview is this turn's answer: its card stands in it. One it took the place of is named in its own turn.
        const present=made?.brief && {present:{brief:made.brief,...(made.style && {style:made.style}),...(made.near && {near:made.near}),...(made.unknown && {unknown:made.unknown})}}
        if(res.lands) {
          const on=await land({...res,message,via,turn:id,...present},going)
          if(on.over) return
          if(on.said) return on.said
          // somebody has something here by now: it waits, clear of that, as anything else does
          tell({reply:'',preview:true})
          setDraft({...on.waits,whole:wholeOf(null,message)})
          return spokenPreview(on.waits)
        }
        before.current=asOf
        settleDraft(revising)
        tell({reply:'',preview:true})
        setDraft({...res,message,via,turn:id,whole:wholeOf(revising,message),...(revising && {revised:true,before:res.before ? {...revising,before:null} : null}),...present})
        return spokenPreview(res)
      }
    } catch(e) {
      if(turn===asked.current && e?.error==='file-gone' && ((passed && !passed.named) || along)) again='alone'
      else if(turn===asked.current && ['stale','gone'].includes(e?.error) && revising && !revising.run && !stale && !sends) again=true
      else if(turn===asked.current) {
        const wait=e?.error==='busy' ? Math.min(60000,Math.floor(Number(e.details?.retryAfterMs)||0)) : 0
        if(wait>0 && waits<DRAFT_WAIT_TRIES) {
          tell({reply:draftWaitWords(wait),waiting:true})
          setDraftWait({id,message,shown,turn,outside,quiet,attached:row.files ?? null,shownFiles:row.shownFiles===true,waits:waits+1,until:Date.now()+wait})
          return {text:draftWaitWords(wait),ok:false}
        }
        countRefused(e)
        // no agent here: finished designs in their words, or how to do it by hand
        const without=direct ? null : await design.refused(e,message,{turn:id}).catch(error=>{console.error('[designs] ready-made',error);return null})
        if(without) {
          // used up: finished designs to choose from, and the ways on under them
          setRefusal(isCreditRefusal(e.error) || Boolean(e.details?.pay) || isGuestRefusal(e) ? {error:e.error,reason:e.reason,details:e.details,message,shown,quiet,beside:true} : null)
          const {keep:unread,...kept}=without
          tell({...kept,...(e.details?.signIn && {signIn:true})})
          // what nobody read is theirs to say another way: it goes back in the box, unless they have begun something new
          if(unread && !outside) setText(now=>now.trim() ? now : shown)
          return replyAnswer(without.reply)
        }
        // A refusal the pay sheet answers is said in the conversation, its ways on inside the message. Anything else is
        // said as Slatebox's reply, with what to do next: never red words under the box.
        // A guest is asked to save their work (Save your work in the message); the request runs again once they have.
        const paying=isCreditRefusal(e.error) || Boolean(e.details?.pay) || isGuestRefusal(e)
        setRefusal(paying ? {error:e.error,reason:e.reason,details:e.details,message,shown,quiet} : null)
        // The refused request is said once, in the refusal's own block: its waiting turn goes.
        // (used up while a preview waits: the preview stays, and the words are back in the box)
        if(paying) {forget(id);setText(revising ? shown : '')}
        else {
          // told to sign in: the button is right there, and their words are in the box
          const signIn=Boolean(e.details?.signIn)
          if(signIn && !outside) setText(now=>now.trim() ? now : shown)
          if(revising && !outside) setText(now=>now.trim() ? now : shown)
          tell({reply:revising ? PANE_WORDS.notChanged(plainError(e,'')) : plainError(e),failed:true,...(signIn ? {signIn} : {next:{kind:'retry'}})})
        }
        return {text:plainError(e),ok:false}
      }
    }
    finally {hand.done(going);if(turn===asked.current) {inFlight.current=false;setBusy(null)}}
    // the preview these words are about is no longer held (its ten minutes, another server): made again from everything said
    if(again==='alone') return ask(message,{shown,to,replace:id,outside,quiet,press,fresh,sends,alone:true})
    return again ? ask(message,{shown,to,replace:id,outside,quiet,attached:row.files?.some(file=>file.id) ? row.files : null,shownFiles:row.shownFiles===true,sends:wholeOf(revising,message)}) : undefined
  }
  // A pasted diagram, on the slate at once as its importer draws it: no agent, nothing counted, one step to undo. The words beside
  // it are asked next, about the drawing that stands. What the importer cannot read is said with its line, and the agent tries.
  // Stop does not reach the importer: its turn says so (cancel), then what came of it, and Try again has the diagram's own text.
  // A chat that takes this one's place meanwhile goes on with that very import (under), often because of it: a kanban becomes a board.
  const pasting=useRef(null)
  function pasteStopped(row,out,{message,batch}) {
    if(!historyNow.current.some(({id})=>id===row.id)) return
    if(out?.ok) remember({...row,sent:out.then || message,reply:PANE_WORDS.pasteLanded(out.then,out.board),stopped:true,...(out.then && {next:{kind:'retry'}})})
    else {
      if(batch) batch.back(chatFiles)
      remember({...row,reply:PANE_WORDS.stopped,failed:true,stopped:true,...(!batch && {next:{kind:'retry'}})})
    }
  }
  async function putPasted(paste,{message,replace=null,batch=null,under=null}) {
    if(['here','changed'].includes(landed.on?.phase)) markAgentKept(shareId)
    landed.over()
    inFlight.current=true;setBusy('asking');setError('');setRefusal(null)
    tellWorked()
    const turn=++asked.current, id=replace || 'turn-'+Date.now(), row={id,message:pastedShown(paste),pasted:true,...(!batch && {sent:message})}, had=under?.had ?? readNodes()
    unwrite(message)
    remember({...row,reply:'',pending:true})
    pendingTurn.current=id
    pasting.current=id
    const answer=under ? under.answer : importPasted(paste,(...args)=>Meteor.callAsync(...args),{shareId,onKeeping})
    const going=hand.begin({text:message,shown:row.message,paste,batch,had,answer})
    let out
    try {
      out=await answer
      if(await hand.overtaken(going)) return undefined
      if(out.ok && out.then) await drawnHere(readNodes,had)
      if(await hand.overtaken(going)) return undefined
    } finally {if(pasting.current===id) pasting.current=null;if(turn===asked.current) {inFlight.current=false;setBusy(null)}}
    hand.done(going)
    if(turn!==asked.current) {pasteStopped(row,out,{message,batch});return undefined}
    // they left the chat, and no other one came: what became of it stands there when they are back, and nothing more is asked
    if(left.current) {
      remember({...row,reply:pasteLeft(out),...(!out.ok && {failed:true})})
      return undefined
    }
    if(isGuestRefusal(out.refused)) {
      forget(id)
      setRefusal({...out.refused,message:batch ? batch.pasted : message,shown:row.message})
      return {text:out.refused.reason,ok:false}
    }
    if(out.refused) {
      const reply=plainError(out.refused)
      remember({...row,reply,failed:true})
      setText(now=>now.trim() || batch ? now : message)
      return {text:reply,ok:false}
    }
    if(out.ok) {
      remember({...row,reply:out.reply})
      return out.then ? ask(out.then,{to:'slatebox',quiet:true,alone:true}) : replyAnswer(out.reply)
    }
    remember({...row,reply:out.reply+' '+PANE_WORDS.agentTries})
    return ask(batch ? [paste.title, paste.words || PANE_WORDS.drawDiagram].filter(Boolean).join('\n') : message,{to:'slatebox',batch,quiet:true,tried:true})
  }
  // A preview that another took the place of (it was changed, or something else was made) is named in the turn that made it.
  const settleDraft=old=>{
    const at=old && historyNow.current.find(turn=>turn.id===old.turn)
    if(at) remember({...at,preview:false,reply:previewSaid(old)})
  }
  // Leaving a preview that is still being prepared: its answer, when it comes, is dropped. gone: the one it was to change is discarded with it.
  function cancel({gone=false}={}) {
    asked.current++
    hand.done()
    leaveAsks(shareId)
    neverLands(shareId)
    leaveDesign();design.leave()
    inFlight.current=false;setBusy(null)
    // Its turn says so, with their words to send again or to change.
    const waiting=historyNow.current.find(turn=>turn.id===pendingTurn.current && turn.pending)
    if(waiting && pasting.current===waiting.id) remember({...waiting,pending:false,reply:PANE_WORDS.stoppedPaste,stopped:true})
    else if(waiting) remember({...waiting,pending:false,waitsFor:undefined,reply:draftNow.current && !gone ? PANE_WORDS.stoppedChange : PANE_WORDS.stopped,failed:true,stopped:true,next:{kind:'retry'}})
    pendingTurn.current=null
    requestAnimationFrame(()=>input.current?.focus())
  }
  // The context a facilitation card runs in (chat-intents/facilitation-run.mjs): this slate, its notes now, the registry.
  const chatContext=({typed=true}={})=>facilitationContext({shareId,board,readNodes,readSelection,typed})
  // A press on a turn's card: the card says which button, facilitation-run says what it does; the turn shows what came of it.
  const [cardBusy,setCardBusy]=useState(null)
  async function pressTurnCard(turn,button,values) {
    if(cardBusy) return
    setCardBusy(turn.id)
    try {
      const out=await pressCard(turn.attach.card,{button,values},chatContext())
      if(out.open) {window.open(out.open,'_blank','noopener');return}
      remember({...turn,reply:out.reply ?? turn.reply,attach:out.card ? {type:'card',card:out.card} : undefined,...(out.failed && {failed:true})})
    } finally {setCardBusy(null)}
  }
  // Cards an agent left for this person on this slate (a sign-off, a send to a compliance tool): shown once, as turns.
  useEffect(() => {
    if(!Meteor.userId() || Meteor.user()?.isAnonymous) return undefined
    let live=true
    Meteor.callAsync('pendingCards.list',{shareId}).then(async ({cards=[]}={}) => {
      for(const pending of cards) {
        if(!live || historyNow.current.some(turn=>turn.id==='pending-'+pending.cardId)) continue
        const out=await cardForPending(pending,chatContext())
        if(live && out.reply) remember({id:'pending-'+pending.cardId,message:'',reply:out.reply,...(out.card && {attach:{type:'card',card:out.card}})})
      }
    },()=>{})
    return () => {live=false}
  }, [shareId])
  async function keep() {
    if(inFlight.current || redrawing) return undefined
    if(!draft.run && readNodes()!==before.current) {setError('Your drawing changed. Discard this preview and ask again.');return {text:'Your drawing changed. Discard this preview and ask again.',ok:false}}
    inFlight.current=true;setBusy('keeping');setError('');keepAsked.current=true
    // what is kept is what is on the canvas now: no more is made of it
    leaveDesign()
    try {
      const keeping=withPreview(shareId,draft,()=>Meteor.callAsync(draft.via+'.keep',shareId,draft.id,...(draft.run ? [draft.n] : [])))
      const here=keeping.then(kept=>Array.isArray(kept?.revisions) && draft.canvas?.nodes?.length ? standsNow({shareId,slate:slateNow?.(),draft,kept}) : null)
      here.catch(()=>{}) // (a Keep that is refused is said below)
      // The page hears of the Keep before it is saved: the change it saves is drawn here as its person's own step.
      onKeeping?.(keeping,here)
      const kept=await keeping
      // a guest's first Keep on this slate is when the save nudge asks (GuestSaveNudge, once per slate)
      markAgentKept(shareId)
      countPreview('kept')
      const there=await here
      if(notHere(there)) return notYetHere(draft,there)
      const said=await isOn(asItStands(draft,there),kept)
      savedSince(there)
      return said
    }
    catch(e){
      // Keep can never take it now: its card says why, and stays, to be made again or changed in other words
      const why=keepProblem(e)
      if(why) {setStale(why);inFlight.current=false;setBusy(null);return {text:staleSaid(why),ok:false}}
      setError(plainError(e))
      inFlight.current=false;setBusy(null);return {text:plainError(e,'That could not be kept.'),ok:false}}
    finally {keepAsked.current=false}
  }
  // What is on the slate now: said, and drawn here as the server saved it. byItself: nobody pressed Keep for it (land).
  async function isOn(d,kept,{byItself=false}={}) {
    const byIt=byItself ? {landed:true,id:d.id,...(kept?.seal && {seal:kept.seal})} : null
    // What was kept is where its preview was: the view stays as the preview goes.
    onStay?.()
    setRoomKept(Boolean(d.canvas))
    // Said as a sentence ("Added a retro: Went well, Change and Try, up to three cards each."), naming
    // a library board the way its own add message does.
    const lib=d.component ? await libraryModule().catch(()=>null) : null
    const said=kept?.said ?? keptReply(d,{addSay:lib?.catalogEntry(d.component)?.addSay?.[0] ?? null})
    // (what its preview would have said beside Keep is said here: there was none)
    const reply=byItself ? withLeftOut([said,...(d.warnings || []).filter(({rule})=>rule!=='said_left').map(w=>WARNINGS[w.rule]?.(w.count,w)),...(d.run ? designWordNotes(d,{landed:true}) : [])].filter(Boolean).join(' '),[...(d.files || []),...saidLeft(d)]) : said
    // what connected tools offer after a reply (ask.suggest: "Make a Gamma deck"), under it while it is the newest
    remember({...turnOf(d),...(byItself && {pending:false,waitsFor:undefined}),reply,suggest:!d.present})
    if(byItself) landed.put({turn:d.turn,id:d.id,via:d.via,kind:goesToBoard(d) ? 'board' : d.run ? 'design' : 'drawing',reply,...(goesToBoard(d) && {said:{...turnOf(d),reply},who:whose.current})})
    // A presentation asked for on an empty slate: its points are on the slate now, so the presentation is made of them.
    if(d.present) remember({id:'present-'+d.id,message:'',reply:'Now the presentation.',attach:{type:'sharePresent',match:{intent:'present.create',params:d.present,typed:true}}})
    // A board kept here is drawn on this page as it is (no reload): the board's own chat takes over.
    // (its panel is another one: what they asked for next, or words still being written, go over to its message box)
    if(goesToBoard(d)) keepAskDraft(shareId,eitherAsked()?.message ?? input.current?.value)
    if(d.mode==='play' && kept?.kept) {
      // filled from a tool as it was kept: the page draws it from the slate, with its cards, and says where they are from
      if(kept.sources) showSources({shareId,sources:kept.sources,named:kept.name})
      keptQuiet.current=true
      setDraft(null);inFlight.current=false;setBusy(null)
      onKeep(kept.sources ? null : {board:true,...byIt,origin:kept.origin,nativeConversationRevision:kept.nativeConversationRevision,...(kept.examples && {examples:kept.examples}),...(kept.name && {name:kept.name})})
      return replyAnswer(reply)
    }
    // A drawing kept here is drawn on this page as the server saved it (no reload), as one step its person can undo.
    if(Array.isArray(kept?.revisions)) {
      keptQuiet.current=true
      setDraft(null);inFlight.current=false;setBusy(null)
      onKeep({...byIt,...(byItself && kept.pageName && {pageName:kept.pageName}),revisions:kept.revisions,nativeConversationRevision:kept.nativeConversationRevision,stay:Boolean(d.present)})
      requestAnimationFrame(()=>input.current?.focus())
      return replyAnswer(reply)
    }
    // A Keep that added a board (or wrote more than notes): the page draws it in place (Canvas.jsx awaitingOwn), no
    // reload, so this conversation goes on as it is: the preview is done and the message box is free again.
    keptQuiet.current=true
    setDraft(null);inFlight.current=false;setBusy(null)
    focusMessageAfterReload(shareId)
    onKeep(byItself ? byIt : null)
    requestAnimationFrame(()=>input.current?.focus())
    return replyAnswer(reply)
  }
  // A board on its way to the slate. When it is not there after all, a board's chat may be here by now (somebody else's board came): that chat
  // goes on with what came of it, the preview that waits or the refusal. No agent is asked again for it, and it is said once.
  async function landBoard(d,going) {
    const put=draft=>landNow({shareId,draft,onKeeping,slate:slateNow?.()})
    try {
      let out=await put(d)
      // (it may be there although the answer was an error: asked once more, the server says so, and puts nothing there twice)
      if(out.error) out=await put(out.waits)
      if(!out.landed) {const {turn:_t,message:_m,...waits}=out.waits;hand.again(going,Promise.resolve(waits))}
      return out
    } catch(error) {
      const refused=Promise.reject(error)
      refused.catch(()=>{}) // (said by whoever goes on)
      hand.again(going,refused)
      if(await hand.overtaken(going)) return {}
      throw error
    }
  }
  // Made for an empty slate of theirs: there is nothing a Keep would protect, so it is on the slate at once, with Undo under what is
  // said of it. → { said }, or { waits: the preview that waits after all }
  async function land(d,going) {
    setBusy('keeping');keepAsked.current=true
    if(!goesToBoard(d)) setLanding(d.canvas ?? null)
    try {
      // (a board brings its own chat, often before the server's answer is here: what that board is said to be is this chat's to finish)
      const own=goesToBoard(d)
      if(own) hand.done(going)
      const {landed:on,waits,there}=await (own ? landBoard(d,going) : landNow({shareId,draft:d,onKeeping,slate:slateNow?.()}))
      if(!(own && on) && await hand.overtaken(going)) return {over:true}
      hand.done(going)
      if(on && notHere(there)) return {said:notYetHere(d,there)}
      if(on) {const said=await isOn(asItStands(d,there),on,{byItself:true});savedSince(there);return {said}}
      landed.over()
      before.current=readNodes()
      return {waits}
    } finally {keepAsked.current=false;setLanding(null)}
  }
  // The server says it is on the slate, and nothing of it is on this page, also after the slate was read and it was put there once more
  // (standsHere.mjs): nothing is said to be drawn. Try again takes the same road once more with the same drawing, asking no agent.
  const unseen=useRef(null)
  function notYetHere(d,there) {
    landed.over()
    unseen.current=d
    keptQuiet.current=true
    setDraft(null);inFlight.current=false;setBusy(null)
    // (stored nowhere: the page goes on from what the server holds, or its next save would be refused)
    if(there.how==='missing' && Number.isInteger(there.kept?.nativeConversationRevision)) onKeep({revisions:[],nativeConversationRevision:there.kept.nativeConversationRevision,stay:true,landed:true,id:d.id})
    remember({...turnOf(d),pending:false,waitsFor:undefined,reply:LANDED_WORDS.notHere,failed:true,next:{kind:'there'}})
    return {text:LANDED_WORDS.notHere,ok:false}
  }
  async function thereAgain(turn) {
    const d=unseen.current
    if(d?.turn!==turn.id) return again(turn)
    if(inFlight.current) return undefined
    inFlight.current=true
    remember({...turnOf(d),reply:'',pending:true})
    try {
      const {said,waits}=await land(d)
      if(waits) {remember({...turnOf(d),reply:'',preview:true});setDraft(waits)}
      return said
    } catch(e) {remember({...turnOf(d),pending:false,reply:plainError(e),failed:true,next:{kind:'there'}});return undefined}
    finally {inFlight.current=false;setBusy(null)}
  }
  // The slate has moved on since the preview was made: the same words again, for the slate as it is now.
  const remake = () => {const row=turnOf(draft);if(fitWhole(draft.whole ?? '')) setDraft(null);ask(draft.message,{shown:row.message,sends:draft.whole,to:'slatebox',outside:true,replace:row.id,quiet:row.quiet===true,attached:row.files?.some(f=>f.id) ? row.files : null,shownFiles:row.shownFiles===true,fresh:true})}
  // The turn a preview stands in, without the marks of its waiting.
  const turnOf=d=>{const {preview:_v,failed:_f,next:_n,...row}=historyNow.current.find(turn=>turn.id===d.turn) ?? {id:d.turn || d.id,message:d.message};return row}
  // The server gives back what an infographic, or a change to one, planned for a preview holds, once nobody will keep it.
  const dropPreview=(via,id)=>dropCanvasPreview(shareId,via,id)
  function discard({say=PANE_WORDS.discarded}={}) {
    if(draft) {dropPreview(draft.via,draft.id);if(say===PANE_WORDS.discarded) countPreview('discarded')}
    neverLands(shareId)
    leaveDesign()
    // (words that waited to change it have nothing to change)
    nextWords.giveBack()
    if(draft) {remember({...turnOf(draft),reply:say});setDropped({draft,nodes:before.current})}
    setDraft(null);setError('')
    requestAnimationFrame(()=>input.current?.focus())
  }
  // What was discarded last, as long as the page is here: "bring it back", or Undo right after it, and it waits again.
  function bringBack(message=null) {
    if(draftNow.current || !dropped || inFlight.current) return undefined
    const {draft:one,nodes}=dropped, row=turnOf(one), id=message===null || historyNow.current.at(-1)?.id===row.id ? row.id : 'turn-'+Date.now()
    before.current=nodes
    remember(id===row.id ? {...row,reply:'',preview:true} : {id,message,reply:'',preview:true})
    setDropped(null);setError('')
    setDraft({...one,turn:id})
    requestAnimationFrame(()=>input.current?.focus())
    return replyAnswer(PANE_WORDS.broughtBack)
  }
  // One step back in a preview that was changed: the server has the one before (no request is spent).
  async function undoChange() {
    if(inFlight.current || !draft?.before) return undefined
    inFlight.current=true;setBusy('undoing');setError('')
    try {
      await withPreview(shareId,draft,()=>Meteor.callAsync(draft.via+'.unrevise',shareId,draft.id))
      setDraft(d=>({...d.before,message:d.message,turn:d.turn,revised:true,change:PANE_WORDS.undone,before:null}))
      return replyAnswer(PANE_WORDS.undone)
    } catch(e) {setError(plainError(e));return {text:plainError(e,'That could not be undone.'),ok:false}}
    finally {inFlight.current=false;setBusy(null)}
  }
  // (what the change took off the page is there again: the talk says so, or the next change would take it off once more)
  const tookOnly = values => {const at=historyNow.current.find(turn=>turn.id===draft?.turn);return stepTook(draft?.tell,at?.sent ?? at?.message ?? '',values)}
  async function stepBack() {
    const was=tookIn(draft?.tell), out=await undoChange()
    if(was && out && out.ok!==false) remember({id:'turn-'+Date.now(),message:PANE_WORDS.undo,reply:againSaid(was.values,was.lang)})
    return out
  }
  // A preview as a voice session's agent hears it: what the screen shows under "Review the preview".
  const spokenPreview = d => previewAnswer({heading:previewHeading(d),shown:previewShownLine(d),repaints:Boolean(d.repaints),labels:d.labels||[],changes:[...(d.changes||[]),...(d.lineWords||[]).map(({on,before,after})=>({before:`${on ? on+': ' : ''}${before}`,after}))],removed:d.removed||[],
    warnings:(d.warnings||[]).map(w=>WARNINGS[w.rule]?.(w.count,w)).filter(Boolean),
    extra:[...(d.run ? designWordNotes(d) : []),previewSaidLine(d),!d.said && (d.component || d.mode==='play') ? previewKeepSentence(d) : null,previewAsksForCards(d) ? 'Add your cards in the workshop after Keep.' : null,d.charged].filter(Boolean)})
  // A starter fills the message with something that can be previewed as it stands. The part
  // a person is most likely to replace is selected, so typing over it is one gesture. The list
  // is the one every read of this slate returns, worked out from the drawing as it is now.
  const suggest = ({text:value, select=[value.length,value.length]}) => {
    setText(value)
    requestAnimationFrame(() => {input.current?.focus();input.current?.setSelectionRange(select[0],select[1])})
  }
  // What is in the box after a chip's "@Name " (that name typed already at its start is not said twice).
  const withoutMention = (value,name) => {
    const rest=value.trimStart()
    return rest.startsWith('@') && sameAgentName(rest.slice(1,1+name.length),name) ? rest.slice(1+name.length).trimStart() : rest
  }
  const liveNodes = () => {try {return JSON.parse(readNodes())} catch {return []}}
  // A change that removes anything waits for a yes, as an agent's held plan does: Yes keeps
  // exactly this preview (its id is the confirmation), No discards it.
  const removing = draft && !stale && busy!=='keeping' && draft.warnings?.find(w=>w.rule==='removes')
  const removeCount = draft?.removed?.length || removing?.count || 0
  const removeWhat = draft?.removed?.length ? (removeCount===1?'1 note':removeCount+' notes') : (removeCount===1?'a note or connection':(removeCount||'some')+' notes or connections')
  const pending = history.find(turn=>turn.pending)
  const waitingFor = busy==='asking' ? pending?.agent : null
  const reading = busy==='asking' ? drawingReadHere(pending?.message) : null
  const drawingNow = reading==='picture'
  // the step of an infographic is the server's to say, in whatever language it was asked for
  const makingStep = useMaking(shareId,busy==='asking' && !waitingFor && infographicsHere() && pending ? asked.current : null)
  // a contact or a price to look at: beside Keep, never where the reply scrolls
  const check = draft && !stale ? previewCheck(draft) : ''
  // What is being done, said once, in the talk (ChatWait), and to a voice session.
  const doing = design.hold?.reason ?? (busy!=='asking' ? null
    : waitingFor ? `${waitingFor.name} is working…`
    : pending?.waitsFor ? PANE_WORDS.waitsFor(pending.waitsFor)
    : designStep ? designStepWords(designStep)
    : draft ? PANE_WORDS.changing
    : makingStep || (infographicsHere() && infographicAsk(pending?.sent ?? pending?.message)) ? infographicWaitWords(waited,makingStep,pending?.sent ?? pending?.message)
    : (drawingNow ? drawingWaitWords : reading==='unsure' ? eitherWaitWords : previewWaitWords)(waited))
  const working = Boolean(doing)
  // (its turn waits on while it goes on the slate, after `doing` is over)
  const lastWait=useRef(null)
  useEffect(() => {if(pending && doing) lastWait.current={turn:pending.id,words:doing}})
  // An empty slate opens with the library's first turn ("What are you working on?") instead of starters.
  // Watched live: a new slate starts empty, and its first note (the welcome's, a double-click, an
  // agent's) turns the first turn into the usual starters without a reload; emptied, it comes back.
  const drawnEmpty = useDrawnEmpty(liveNodes)
  const empty = (drawnEmpty ?? !(board.nodes||[]).some(node=>!node?.options?.isComment)) && !brief
  const ownStarters = useMemo(() => canvasStarters(drawnEmpty===false ? liveNodes() : board.nodes), [drawnEmpty,board.nodes])
  const talk = began.length>0 || history.length>0
  const guestWaits = Boolean(brief) && canEdit && !talk && !draft && (drawnEmpty ?? !(board.nodes||[]).length) && !agentPressHere({guest:Meteor.user()?.isAnonymous===true,metered:Meteor.settings.public?.metered===true})
  const firstTurn = empty && !talk && !draft && !view
  useEffect(() => { if(goal && !firstTurn) setGoal(null) }, [firstTurn])
  const seededStarters = !history.length && board.options?.firstRun?.starters?.length
    ? board.options.firstRun.starters.slice(0,3).map(item=>({label:item.text,text:item.text,...(item.select && {select:item.select})})) : null
  // Add from the library, the strip or the + menu: the entry's own add message, previewed, then kept.
  async function addEntry(entry) {
    const lib=await libraryModule()
    const found=typeof entry==='string' ? lib.catalogEntry(entry) : entry
    if(!found) return
    setView(null)
    ask(found.addSay[0],{to:'slatebox',outside:true,press:true})
  }
  const browse = (start={}) => setView({start})
  // what the start page or the empty slate's card was asked for ("What should we make?")
  const handed=useMakeTurn({ready:canEdit && !busy && !draft,askGoal:picked=>{setView(null);askGoal(picked)},addEntry,openPicture:()=>openImport('picture'),send:(value,shown,batch=null)=>{setView(null);ask(value,{shown,batch,to:'slatebox',outside:true,press:true})},ask:(words,batch)=>{setView(null);send(words,batch)},
    toBox:()=>requestAnimationFrame(()=>{holdFocus.current?.();holdFocus.current=focusChatBox(()=>input.current,{within:4000})})})
  // the finished design just opened, and what to say beside it, until the first message
  const [madeHere,setMadeHere]=useState(null)
  const made=madeHere ?? board.options?.made
  madeNow.current=made ?? null
  const say = value => { setView(null); suggest({text:value}) }
  useEffect(() => {
    if(!library) return
    // a goal's link (/new?empty=1&goal=presentation): its question is Slatebox's first turn, the box waits for the topic
    const linked=library.goal ? startGoal(library.goal) : null
    if(linked?.kind==='ask') { setView(null); askGoal(linked) }
    else if(library.add) addEntry(library.add)
    else browse(library.start ?? {})
  }, [library?.nonce])
  // An agent starter picked on this slate (AgentStarters.jsx): sent to Slatebox as it stands, once nothing waits.
  const [starterRun,setStarterRun]=useAtom(agentStarterRun)
  useEffect(() => {
    if(!starterRun || starterRun.shareId!==shareId || busy || inFlight.current || draft) return
    setStarterRun(null)
    setView(null)
    // what the talk planned from their files is drawn with them
    const sent=starterRun.quiet===true ? filesSent(began) : []
    ask(starterRun.text,{to:'slatebox',outside:true,quiet:starterRun.quiet===true,...(sent.length && {attached:sent,shownFiles:true,along:true})})
  }, [starterRun?.nonce, busy, Boolean(draft)])
  // What the chat before this one was waiting for (a board taken off this slate meanwhile).
  useTaken(shareId,!busy && !inFlight.current && !draft,one=>{setView(null);ask(one.text,{to:'slatebox',outside:one.quiet,quiet:one.quiet,shown:one.shown,under:one,batch:one.batch ?? null,...(one.files?.length && {attached:one.files,shownFiles:one.shownFiles,along:true})})})
  // Talking with the agent: what it asks Slatebox goes through this conversation's own submit, and
  // "yes, keep it" presses Keep (or No on a removal), as the buttons above the box do.
  async function voiceRun({text:said='',confirm}={}) {
    if(confirm==='keep') {
      if(!draft) return ANSWER.none
      if(stale) return {text:staleSaid(stale),ok:false}
      return (await keepShown()) ?? doing ?? ANSWER.busy
    }
    if(confirm==='discard') {
      if(!draft) return ANSWER.none
      return (await dropShown()) ?? ANSWER.discarded
    }
    if(!said.trim()) return ANSWER.empty
    // Something is being made: the agent hears what. A preview that waits takes the words as a change to it, or as its answer.
    if(working || inFlight.current) return doing || 'Working on it…'
    const pressed=answered(said)
    if(pressed) return (await pressed) ?? ANSWER.discarded
    setView(null)
    // What the person was typing stays in the box (ask empties it for its own message).
    const typed=text
    const out=await ask(said,{outside:true})
    if(typed.trim()) setText(typed)
    // a turn that came to nothing (a newer one took its place): the agent hears why, never nothing
    return out ?? ANSWER.busy
  }
  // A first-turn goal that asks first: its question is Slatebox's turn, the box waits for the answer. doc: picked under
  // "Turn a picture or document into", so the question asks for the document's words.
  const askGoal = (picked,{doc=false}={}) => {
    if(!picked) return
    setGoal({...(picked.make && picked),id:picked.id,label:picked.label,placeholder:picked.placeholder,question:(doc && DOC_QUESTIONS[picked.id]) || picked.question})
    requestAnimationFrame(()=>input.current?.focus())
  }
  const type = value => {keptQuiet.current=false;setText(value);if(error) setError('')}
  // Another thing was asked for while a preview waits ("Keep the newsletter first?"): a yes, a no, or Keep and Discard themselves
  // answer that, and what was asked for is made next. → the turn that asks, or null
  const eitherAsked = () => {const newest=historyNow.current.at(-1);return draftNow.current && newest?.either ? newest : null}
  const goOn = turn => ask(turn.sent ?? turn.message,{...turn.either.options,shown:turn.message,replace:turn.id,fresh:true})
  async function keepShown() {
    const turn=eitherAsked(), leaves=goesToBoard(draft), kept=await keep()
    return turn && !leaves && kept && kept.ok!==false ? goOn(turn) : kept
  }
  function dropShown() {
    const turn=eitherAsked()
    discard()
    return turn ? goOn(turn) : Promise.resolve()
  }
  // (what they asked for meanwhile is not made after all)
  function stayWith() {
    const {either:_e,...turn}=eitherAsked()
    remember({...turn,reply:PANE_WORDS.stays})
    requestAnimationFrame(()=>input.current?.focus())
    return replyAnswer(PANE_WORDS.stays)
  }
  // The change that waits, played as the presentation it would be. Another preview meanwhile ends it.
  const [playing,setPlaying]=useState(null)
  const playable=Boolean(slateNow) && !stale && canPlay(draft)
  // "no" and nothing more: what is wrong with it is theirs to say, and nothing is thrown away for it.
  function notThat(message,reply=PANE_WORDS.whatInstead) {
    remember({id:'turn-'+Date.now(),message,reply})
    requestAnimationFrame(()=>input.current?.focus())
    return replyAnswer(reply)
  }
  // What Slatebox asked last while it waits (in the talk, or in the card's own words): a yes or a no answers that.
  const askedNow = () => {const newest=historyNow.current.at(-1);return !draft || !newest || newest.failed || newest.pending || newest.agent || newest.either ? '' : askedLast(newest.id===draft.turn ? draft.tell : newest.reply)}
  const backAgain = said => Boolean(dropped) && bringsBack(said,historyNow.current.at(-1)?.id===dropped.draft.turn)
  const pressOf = said => (eitherAsked() ? eitherAnswer(said) : null) ?? typedAnswer(said,{asked:askedNow(),waits:Boolean(draft),changed:Boolean(draft?.before),removes:Boolean(removing),plays:playable,open:openIn(aiHistory())})
  // "keep it", "drop it", "undo that" and nothing more, while a preview waits: the button of that name, no request spent.
  // "Put it back", of what the preview that waits took off the page: one step back, or that preview goes, when it did nothing else. The talk says so too.
  async function putBack(said) {
    const {values,lang}=openIn(aiHistory()), reply=againSaid(values,lang)
    // (what did more than take it off is changed, never undone: "take it off and make it blue" stays blue)
    if(!tookOnly(values)) return ask(said)
    if(draft.before) {const out=await undoChange();if(out?.ok===false) return out}
    else {discard({say:previewSaid(draft)});setDropped(null)}
    return notThat(said,reply)
  }
  function answered(said) {
    if(!draft) return backAgain(said) ? Promise.resolve(bringBack(said)) : null
    const press=pressOf(said)
    if(press==='keep' && !stale) return keepShown()
    if(press==='offer') return ask(PANE_WORDS.yesTo(askedNow()),{shown:said,...((stale || draft.run) && {sends:wholeOf(draft,PANE_WORDS.yesTo(askedNow()))})})
    if(press==='declined') return Promise.resolve(notThat(said,PANE_WORDS.stays))
    if(press==='back') return putBack(said)
    if(press==='undo') return stepBack()
    if(press==='discard') return dropShown()
    if(press==='stay') return Promise.resolve(stayWith())
    if(press==='no') return Promise.resolve(notThat(said))
    if(press==='play') {setPlaying(draft.id);return Promise.resolve(replyAnswer(PANE_WORDS.playing))}
    if(press==='first') return Promise.resolve(notThat(said,PANE_WORDS.nothingBefore))
    return null
  }
  // Slatebox has asked what to do with the files of a turn: the next words, or a tap, are the answer and take them along.
  const askedFiles = history.at(-1)?.answers ? history.at(-1) : null
  function send(said,sent=null) {
    const words=said.trim(), batch=joined(askedFiles?.batch,sent)
    if(askedFiles) remember({...askedFiles,answers:undefined,batch:undefined})
    // a long paste that is a diagram is drawn, never asked about
    if(batch && canEdit && pasteIn(words,batch)) return ask(words || batch.pasted,{batch})
    if(batch && !words) {
      // a file is the answer to a question of Slatebox's that waits; else it is asked what to do with it, here, with no request spent
      if(goal || (!askedFiles && !history.at(-1)?.either && /\?\s*$/.test(history.at(-1)?.reply || ''))) return ask(PANE_WORDS.hereIs(batch.names),{batch})
      const {ask:question,answers}=askedFirst(fileQuestion(batch.files,{charts:infographicsHere() && infographicStartChipHere()}),batch.asks)
      return remember({id:'turn-'+Date.now(),message:'',files:sent.files,reply:question,answers,batch})
    }
    if(batch) return ask(words,{batch,...(askedFiles && !sent && {shownFiles:true}),...(draft && (stale || draft.run) && !placesApart(words,batch.files) && {sends:wholeOf(draft,words)})})
    if(draft && !answeredSoon(words)) {
      // the slate has moved on, or the design is made in steps of its own: it is made again from its words and these
      return ask(words,stale || draft.run ? {sends:wholeOf(draft,words)} : {})
    }
    if(draft || backAgain(words)) {setText('');return answered(words)}
    // words that name a design or a talk but not what it is for are asked about once, before anything is made (make/pane.mjs)
    const first=!goal && firstTurn ? firstAsk(words,{on:designHere()}) : null
    if(first) return askGoal(first)
    if(!goal) return ask(words)
    if(goal.make) {
      const going=paneNext(goal,words)
      if(going.stop) return setGoal(null)
      if(going.look) {setGoal(null);return ask(going.look)}
      if(going.ask) return askGoal(going.ask)
      setGoal(null)
      return ask(going.send,{shown:words})
    }
    const goes=goalMessage(goal.id,words)
    setGoal(null)
    return ask(goes,{shown:words})
  }
  const answeredSoon = words => {const press=pressOf(words);return press && !(press==='keep' && stale)}
  const submit = () => {
    const batch=files?.take() ?? null
    if(!text.trim() && !batch) return
    tray.peek(false)
    if(busy==='asking' && !batch && stopsIt(text)) {cancel();setText('');return}
    if(working || busy || inFlight.current) {nextWords.hold(text,batch);setText('');return}
    setText('')
    send(text,batch)
  }
  const nextWords=useNextWords({blocked:working || Boolean(busy),refused:Boolean(refusal),send,setText,input})
  // While a press under a reply is done ("Use this one") the tools stay away.
  const making=Boolean(design.working)
  // The files of the next message, for anyone signed in: the server decides again before a byte is kept.
  const chatFiles=useChatFiles({shareId})
  const files=Meteor.userId() ? chatFiles : null
  const last=history.at(-1)
  const tray=useAskTray({empty:firstTurn,talk,last:last?.message ?? '',busy:working || Boolean(busy),waits:Boolean(draft || design.choice || goal || last?.answers || last?.either)})
  const askable=agents.filter(a=>a.canAsk)
  const change=design.changes
  const press=value=>{setView(null);ask(value,{to:'slatebox',outside:true,press:true})}
  const tools=<Suspense fallback={null}><AskTools
    groups={[
      change && {label:`Change ${change.thing}`,picks:change.sentences.map(({label,ask:words})=>({label,disabled:Boolean(busy) || making,'data-design-sentence':words,onClick:()=>send(words)}))},
      // Slatebox's own starters: the message they fill goes to Slatebox, not the agent the conversation was with.
      // A first-run drawing (typed steps) opens with its planned starters until its first message.
      !firstTurn && !change && !goal && {label:'Start with',picks:(seededStarters || ownStarters).map(({label},i)=>({label,onClick:()=>{setReplyingTo(null);suggest((seededStarters || canvasStarters(liveNodes()))[i])}}))},
    ]}
    add={firstTurn || goal || view ? null : {empty,hasBoard:false,onAdd:addEntry,onBrowse:()=>browse()}}
    after={[{label:'Ask an agent',picks:askable.length
      ? askable.map(a=>({label:`@${a.name}`,color:plainColor(a.color),'data-mention-agent':a.name,onClick:()=>suggest({text:`@${a.name} `+withoutMention(text,a.name)})}))
      : mentionInvite && !goal ? [{label:'Connect an agent','data-connect-agent':'',...(mentionInvite.href ? {href:mentionInvite.href} : {onClick:mentionInvite.onInvite})}] : []}]}>
    {goal?.make && <MakeAsked goal={goal} text={text} shareId={shareId} onDraw={()=>(text.trim() ? submit() : input.current?.focus())} onOpened={opened=>{setText('');setMadeHere(opened)}} />}
    {firstTurn && !goal && <Box sx={{mb:1.5}}><FirstTurn onAdd={addEntry} onOpen={entry=>browse({entry:entry.id})} onBrowse={browse} onGoal={value=>suggest({text:value})} onAsk={askGoal} text={text} all={handed.all}
      infographics={infographicsHere() && infographicStartChipHere()} build={board.library?.mode==='build' ? board.library : null} onSend={press} /></Box>}
  </AskTools></Suspense>
  const heldOpen = working || busy || last?.answers || last?.either ? null : openIn(aiHistory()), heldKeys = choicesIn(heldOpen)
  const placeholder = replying ? `Reply to ${replying.name}, or @Slatebox` : design.placeholder ?? (draft ? (last?.either ? PANE_WORDS.answer : PANE_WORDS.change)
    : goal && firstTurn ? goal.placeholder
    : firstTurn ? (board.library?.mode==='build' ? 'Describe the board, or pick a shape' : designHere() ? DOOR.hint : 'What are you working on?')
    : last?.stopped ? PANE_WORDS.instead : last?.reply===PANE_WORDS.discarded ? PANE_WORDS.another
    : last?.answers || /\?\s*$/.test(last?.reply || '') ? PANE_WORDS.answer
    : askable.length ? `Ask anything, or @${askable[0].name}` : talk ? PANE_WORDS.after : PANE_WORDS.any)
  const chips = [
    // Who the next message goes to, after "@name": × hands the conversation back to Slatebox.
    replying && <Box key="replying" data-replying-to={replying.name} sx={{display:'inline-flex',alignItems:'center',gap:.5,minHeight:36,pl:1.25,pr:.25,boxSizing:'border-box',borderRadius:2.5,border:'1px solid',borderColor:plainColor(replying.color, 'divider'),typography:'body2'}}>
      <span>Replying to <Box component="b" sx={{color:theme=>agentInk(replying.color,theme.palette.mode==='dark')}}>{replying.name}</Box></span>
      <IconButton size="small" aria-label={`Stop replying to ${replying.name}`} data-replying-clear="" onClick={()=>setReplyingTo(null)} sx={{color:'inherit',width:32,height:32}}><CloseIcon sx={{fontSize:16}} /></IconButton>
    </Box>,
    design.tag && React.cloneElement(design.tag,{key:'about'}),
  ].filter(Boolean)
  // (an invited agent is asked in fewer words than Slatebox)
  const toAgent=agents.length>0 && routeMessage(text,{agents,replyingTo}).kind==='agent'
  const composer = <ConversationComposer shareId={shareId} inputRef={input} value={text} onChange={type} onSubmit={submit} canSubmit mentions={mentions} arrived={arrived}
    onKeyFirst={event=>{const kind=undoKeyOf(event);return Boolean(kind && onCanvasKey && keysGoToCanvas({kept:keptQuiet.current,text,busy,preview:draft}) && onCanvasKey(kind))}}
    onStop={working ? cancel : null} chips={chips.length ? chips : null} files={files} placeholder={placeholder} maxLength={toAgent ? AGENT_ASK_MAX : undefined} error={error}
    voice={away ? null : {surface:'voice.chat',shareId,run:voiceRun}}
    // Few of today's free agent requests left (or none): pinned under the box, never scrolled out of sight.
    notice={agentLeft && !refusal ? <Typography variant="body2" color="text.secondary" role="status" data-agent-left="">{agentLeft}</Typography> : null}
    tray={view ? null : {open:tray.open,onToggle:tray.onToggle,children:tools}} />
  // What is wanted to be removed is asked in the card; the preview's own keys, under what was said and over the canvas.
  const removeAsks = removing && agentLabel(firstNameOf(Meteor.user()))+' wants to remove '+removeWhat+'. Remove '+(removeCount===1?'it':'them')+'?'
  const keys = draft && (removing ? <><Keep disabled={Boolean(busy)} onClick={keepShown}>Yes, remove</Keep><Drop disabled={Boolean(busy)} onClick={dropShown}>No, keep {removeCount===1 ? 'it' : 'them'}</Drop>{hasBefore(draft) && <BeforeAfter disabled={Boolean(busy)} />}</>
    : <>{stale ? <Keep disabled={Boolean(busy)} data-make-again="" onClick={remake}>Make it again</Keep>
      // while it is changed the one shown can still be kept: that stops the change (a drawing's next take has to come first)
      : <Keep disabled={(Boolean(busy) && busy!=='asking') || drawingNext} onClick={()=>{if(busy==='asking') cancel();keepShown()}}>Keep changes</Keep>}
    {designStep && <Drop disabled={busy==='keeping'} onClick={()=>designRun.current?.stop()}>Stop here</Drop>}
    <Drop disabled={busy==='keeping'} onClick={()=>{if(busy==='asking') cancel({gone:true});dropShown()}}>Discard preview</Drop>
    {draft.before && <UndoChange disabled={Boolean(busy)} onClick={stepBack} />}
    {hasBefore(draft) && !stale && <BeforeAfter disabled={busy==='keeping'} />}
    {playable && <Play disabled={busy==='keeping'} onClick={()=>setPlaying(draft.id)} />}</>)
  const played = playable && playing===draft.id && <Suspense fallback={null}><PlayPreview slate={slateNow()} shareId={shareId} draft={draft} onClose={()=>setPlaying(null)} /></Suspense>
  // Ask Slatebox closed (a phone's person looks at the slate) with a preview waiting: it stays there, with its keys over the canvas.
  const bar = canvasBar && draft && createPortal(<PreviewBar reason={stale ? KEEP_WHY[stale] : removeAsks || PREVIEW_BAR.plain} check={check} actions={keys} charged={charged}
    onOpen={onOpen && (() => {onOpen();requestAnimationFrame(()=>input.current?.focus())})} />,canvasBar)
  if(view) return <>{bar}{played}<ConversationPanel anchor="top" onClose={onClose} composer={composer} onFiles={files?.add}>
    <Suspense fallback={<Typography variant="body2" sx={{my:2}}>Opening the library…</Typography>}>
      <LibraryView start={view.start} onBack={()=>setView(null)} onAdd={addEntry} onSay={say} onSend={press} />
    </Suspense>
  </ConversationPanel></>
  // A drawing previewed on the canvas: under it (a phone), the sheet gives the canvas room to show it.
  // Sent again as it was: its words, whether they are shown, and its files (one that is no longer kept is said by the server).
  const again = (turn,more={}) => ask(turn.sent ?? turn.message,{shown:turn.message,replace:turn.id,quiet:turn.quiet===true,attached:turn.files?.some(file=>file.id) ? turn.files : null,shownFiles:turn.shownFiles===true,...boardOf(turn),...more})
  const plain = ({id,message,sent,quiet,files:went,shownFiles,beside}) => ({id,message,...(beside && {beside}),...(sent && {sent}),...(quiet && {quiet}),...(went && {files:went}),...(shownFiles && {shownFiles})})
  // What waits to be kept, in the turn that asked for it.
  const card = draft && <PreviewCard heading={previewHeading(draft)} what={stale ? null : draft.what} line={stale ? KEEP_WHY[stale]
        : designStep ? designStepWords(designStep,{shown:true}) : previewShownLine(draft)}>
      {draft.run && designWordNotes(draft).map(line=><Typography key={line} variant="body2" data-design-note="">{line}</Typography>)}
      <PreviewChanges draft={draft} />
      {!draft.component && draft.capacities?.map(l=><Typography variant="body2" key={l.label}>{l.label} holds up to {l.capacity} cards.</Typography>)}
      {/* The board's rules as the chips it draws above itself on the canvas (boardLegend): the chat and the canvas say the same. */}
      {draft.canvas?.workshop && <BoardRules workshop={draft.canvas.workshop} />}
      {/* Only a board that comes with no cards asks for them; a described smart component brings its pieces. */}
      {previewAsksForCards(draft) && <Typography variant="body2">Add your cards in the workshop after Keep.</Typography>}
      {/* What Keep does, in the board's own words: "play the route" is a map's only. */}
      {(draft.component || draft.mode==='play') && previewKeepSentence(draft) && <Typography variant="body2">{previewKeepSentence(draft)}</Typography>}
      {draft.warnings?.filter(w=>w.rule!=='design_check').filter(w=>w.rule!=='own_facts').map(w=><Typography variant="body2" key={w.rule} role="note" color="warning.main">{WARNINGS[w.rule]?.(w.count,w)}</Typography>)}
      {draft.drawing && !stale && <Suspense fallback={null}><DrawingPicks shareId={shareId} draft={draft} disabled={Boolean(busy)} onDrawing={on=>setRedrawingId(id=>on ? draft.id : id===draft.id ? null : id)} onPicked={shown=>setDraft(d=>d?.id===draft.id ? {...d,...shown} : d)} /></Suspense>}
      {/* An infographic's three looks: compare them and use another (placed as a suggestion), only where infographics are on. */}
      {/* What fitting the infographic on one page left out, never silently (fit.mjs). */}
      {draft.picker && infographicsHere() && !stale && leftOutLine(draft.picker) && <Typography variant="body2" role="note" data-left-out="">{leftOutLine(draft.picker)}</Typography>}
      {draft.picker && infographicsHere() && !stale && <Suspense fallback={null}><Box sx={{mt:1}}>
        <InfographicLooks picker={draft.picker} charged={Boolean(charged)} disabled={Boolean(busy)} onUsed={(index,placed)=>{
          // the look placed as a suggestion: Keep and Discard here too, and the canvas brings it into view (suggestion-view.mjs)
          const actionId=placedActionId(placed)
          leaveDesign()
          remember({...turnOf(draft),reply:usedLookWords(index,{suggested:Boolean(actionId)}),...(actionId && {suggestion:{actionId}})})
          // the preview goes without giving the earlier view back: the look placed is what the person looks at now
          if(actionId) onStay?.()
          if(actionId) revealSuggestion(shareId,actionId)
          setDraft(null);setError('')}} />
      </Box></Suspense>}
      {removing && <Typography variant="body2" sx={{mt:.5,fontWeight:600}}>{removeAsks}</Typography>}
    </PreviewCard>
  const door = designHere() ? DOOR : null
  // A drawing previewed on the canvas: under it (a phone), the sheet gives the canvas room to show it.
  return <>{bar}{played}<ConversationPanel room={tray.open ? 'door' : 'talk'} onClose={onClose} composer={composer} onFiles={files?.add} previewRoom={!tray.open && !last?.either && (Boolean(draft?.canvas && !stale) || roomKept)}>
    {about}
    {/* A save into this person's own Canva or Google that an agent asked for (MCP, exec, the API): it waits here for them. */}
    <EnterpriseSlot name="chat.pendingPlaces" shareId={shareId} />
    <PendingInviteCards invites={pendingInvites} host={cardHost} />
    <Box component="ol" aria-label="Conversation" data-conversation="" sx={{listStyle:'none',p:0,m:0,mt:1}}>
      {/* Where these words are kept, once, before the first of them. */}
      {talk && <Typography component="li" variant="caption" color="text.secondary" data-history-kept-here="" sx={{display:'block',textAlign:'center',my:1,'@media (max-width:999.98px) and (max-height:560px)':{display:'none'}}}>{HISTORY_KEPT_HERE}</Typography>}
      {/* A launch-day welcome's slate (Show HN, Product Hunt) says hello first, until the first message. */}
      {!talk && board.options?.firstRun?.welcome && <ChatTurn who="slatebox">{firstRunGreeting(board.options.firstRun,{own:isOwner})}</ChatTurn>}
      {/* A teacher's first slate (/teach): what to do with it is said here, never on a note. */}
      {!talk && board.options?.educatorStart && <ChatTurn who="slatebox">{educatorWords(board.options.educatorStart, { rooms: roomsHere() })}</ChatTurn>}
      <BeganTurns turns={began} />
      {openAtOnce(began) && !history.some(turn=>turn.quiet) && <ChatTurn who="slatebox"><OpenPoint words={openAtOnce(began)} /></ChatTurn>}
      {/* Somebody else's device: what the slate was asked for, and nothing said here yet. */}
      {!talk && !draft && brief && <ChatTurn who="slatebox" after={(drawnEmpty ?? !(board.nodes||[]).length) &&
        agentPressHere({guest:Meteor.user()?.isAnonymous===true,metered:Meteor.settings.public?.metered===true}) &&
        <Answers items={[{label:'Draft from this brief',disabled:Boolean(busy),onClick:()=>ask(brief,{to:'slatebox',outside:true})}]} />}>{PANE_WORDS.brief(brief)}</ChatTurn>}
      {/* A guest where guests don't have the agent: nobody makes it, so it says so, with the way on and their words kept for it. */}
      {guestWaits && <ChatTurn who="slatebox" as="div" after={<SignInToAsk shareId={shareId} words={brief} />}>{draftingRefusal({selfHosted:true,aiOn:Meteor.settings.public?.start?.textTalk===true,guest:true}).reason}</ChatTurn>}
      {!talk && !goal && !draft && !brief && !board.options?.firstRun?.welcome && !board.options?.educatorStart && <ChatTurn who="slatebox" data-first-words="">{made?.told || (firstTurn ? (board.library?.mode==='build' ? PANE_WORDS.build : door ? `${door.question} ${door.memberLine}` : PANE_WORDS.first) : PANE_WORDS.slate)}</ChatTurn>}
      {firstTurn && goal && <Box component="li" aria-label="Opening message" data-goal-asked={goal.id} sx={{listStyle:'none'}}>
        <ChatTurn who="you" as="div">{goal.label}</ChatTurn>
        <ChatTurn who="slatebox" as="div" after={<Answers items={[
          ...(goal.make && goal.asked && goal.need==='day' ? [{label:door?.noDate,'data-make-skip':'',onClick:()=>{setGoal(null);ask(paneMessage(goal,text))}}] : []),
          ...(goal.make && !tray.open ? [{label:'Show me designs','data-make-show':'',onClick:()=>tray.peek(true)}] : []),
          {label:'Pick something else','data-goal-back':'',onClick:()=>setGoal(null)}]} />}>{goal.question}</ChatTurn>
      </Box>}
      {history.map(turn=>{
        const card_=turn.id===draft?.turn
        return <Box component="li" key={turn.id} data-turn-failed={turn.failed ? '' : undefined} sx={{listStyle:'none'}}>
        {((turn.message && !turn.quiet) || (turn.files?.length>0 && !turn.shownFiles)) && <ChatTurn who="you" as="div">{turn.files?.length>0 && !turn.shownFiles
          ? <><Box component="span" sx={{display:'flex',flexWrap:'wrap',gap:.5,mb:turn.message ? .75 : 0}}>{turn.files.map((file,i)=><FileChip key={i} name={file.name} />)}</Box>{turn.message && <Typography component="span" variant="body2" sx={{whiteSpace:'pre-wrap'}}>{turn.message}</Typography>}</>
          : turn.message}</ChatTurn>}
        {turn.pending && !card_ ? <><ChatWait words={doing || landingWaitWords(lastWait.current,{turn:turn.id,busy}) || previewWaitWords(waited)} agent={turn.agent ?? null}>{design.hold?.actions}</ChatWait>{drawingNow && <Suspense fallback={null}><DrawingWait /></Suspense>}</>
          : card_ ? <ChatTurn who="slatebox" as="div">{card}{turn===last && design.stillWait(turn.id) && <Typography variant="body2" data-designs-wait="" sx={{mt:1}}>{design.stillWait(turn.id)}</Typography>}</ChatTurn>
          : <ChatTurn who={turn.agent ? 'agent' : 'slatebox'} agent={turn.agent ?? null} as="div" after={turn.attach?.type!=='design' && landed.under(turn.id) ? <>{landed.under(turn.id)}{turn.suggest && turn===last && <EnterpriseSlot name="place.ask.suggest" shareId={shareId} />}</>
            : turn.answers ? <Answers inSight items={turn.answers.map(({label,message})=>({label,disabled:Boolean(busy),onClick:()=>send(message)}))} />
            : turn.either && turn===last && draft ? <Answers label="Which first" inSight items={[
              {label:PANE_WORDS.keepAnd(turn.either.next),disabled:Boolean(busy) || stale || redrawing,onClick:keepShown},
              {label:PANE_WORDS.dropAnd(turn.either.next),disabled:Boolean(busy),onClick:dropShown},
              {label:PANE_WORDS.stay,disabled:Boolean(busy),onClick:stayWith}]} />
            : turn.suggest && turn===history[history.length-1] && turn.attach?.type!=='intent' ? <EnterpriseSlot name="place.ask.suggest" shareId={shareId} />
            : turn.attach?.type==='catalog' ? <Suspense fallback={null}><CatalogTurn ids={turn.attach.entries} onAdd={addEntry} onOpen={entry=>browse({entry:entry.id})} onBrowse={()=>browse()} /></Suspense>
            : turn.attach?.type==='design' ? <>{design.under(turn.id)}{landed.under(turn.id,{own:true})}</>
            : turn.attach?.type==='sharePresent' ? <Seen on={design.on}><SharePresentTurn match={turn.attach.match} host={cardHost} /></Seen>
            : turn.attach?.type==='card' ? <ChatCard card={turn.attach.card} busy={cardBusy===turn.id} onPress={(button,values)=>pressTurnCard(turn,button,values)} />
            : turn.attach?.type==='recipe' ? <RecipeCardSlot draft={turn.attach.draft} projectId={turn.attach.projectId} words={turn.attach.words} />
            : turn.attach?.type==='feedback' ? <FeedbackChatCard draft={turn.attach.draft}
              onSent={(to,{admin}={})=>remember({...plain(turn),reply:to!=='admin' ? FEEDBACK_WORDS.thanksSlatebox : admin ? FEEDBACK_WORDS.thanksKept : FEEDBACK_WORDS.thanksAdmin})}
              onEdit={()=>{openFeedback({...turn.attach.draft,via:'chat'});remember({...plain(turn),reply:'Opened in Send feedback to finish there.'})}}
              onDismiss={()=>remember({...plain(turn),reply:'Not sent.'})}
              onNotFeedback={busy ? null : ()=>again(turn,{notFeedback:true})} />
            // An intent's card (Connect, Disconnect, What's connected, Invite…): once it settles, its words replace it.
            : turn.attach?.type==='intent' ? <><Seen on={design.on}><Suspense fallback={null}><ChatIntentCard intent={turn.attach.intent} shareId={shareId} onSettled={said=>remember({...plain(turn),reply:said})}
              onReply={said=>{const row=historyNow.current.find(one=>one.id===turn.id);if(row && row.reply!==said) remember({...row,reply:said})}} /></Suspense></Seen>
              {/* after a Save to or a download, what connected tools offer (ask.suggest: "Make a Gamma deck"), while it is the newest turn */}
              {['save-to','download'].includes(turn.attach.intent.card) && turn===history[history.length-1] && <EnterpriseSlot name="place.ask.suggest" shareId={shareId} />}</>
            : turn.hint ? <Box sx={{display:'flex',flexWrap:'wrap',gap:.5}}>
              <Button size="small" variant="contained" data-hint-ask={turn.hint.name} disabled={Boolean(busy)} onClick={()=>again(turn,{to:turn.hint.agentId})}>Ask @{turn.hint.name}</Button>
              <Button size="small" disabled={Boolean(busy)} onClick={()=>again(turn,{to:'slatebox'})}>Ask Slatebox anyway</Button>
            </Box>
            : turn.card ? <ChatCardTurn card={turn.card} shareId={shareId} onDone={outcome=>{
              // What the card did is the turn's reply: a suggestion keeps Keep and Discard here, a new slate its link.
              remember({...plain(turn),reply:outcome.reply,...(outcome.kind==='suggestion' && {suggestion:{actionId:outcome.actionId}}),...(outcome.kind==='slate' && {link:{shareId:outcome.shareId}})})
              if(outcome.kind==='suggestion') revealSuggestion(shareId,outcome.actionId)}} />
            : turn.link ? <Button size="small" variant="contained" data-turn-link="" href={`/canvas/${turn.link.shareId}`}>Open the new slate</Button>
            : turn.suggestion ? <SuggestionChoice shareId={shareId} actionId={turn.suggestion.actionId} />
            : turn===last && !draft && dropped?.draft.turn===turn.id ? <Button {...buttonsInSight()} size="small" data-bring-back="" disabled={Boolean(busy)} onClick={()=>bringBack()}>{PANE_WORDS.bringBack}</Button>
            : turn.next?.kind==='pay' ? <PayNotice refusal={turn.next.refusal} from="draft" retry={() => again(turn)} inline ownKey />
            : turn.next?.kind==='signIn' || turn.next?.kind==='chip' ? <Button size="small" data-turn-next={turn.next.kind} onClick={()=>openChip(turn.next.agentId)}>{turn.next.kind==='signIn' ? 'Sign in again' : 'Open its details'}</Button>
            : turn.next?.kind==='there' ? <Button {...buttonsInSight()} size="small" data-turn-next="there" disabled={Boolean(busy)} onClick={()=>thereAgain(turn)}>Try again</Button>
            : turn.next?.kind==='retry' ? <Box {...buttonsInSight()} sx={{display:'flex',flexWrap:'wrap',gap:.5}}>
              <Button size="small" data-turn-next="retry" disabled={Boolean(busy)} onClick={()=>again(turn,{to:turn.next.agentId || 'slatebox'})}>Try again</Button>
              {/* The person's words back in the box, to say it another way (never lost to a failed turn). */}
              <Button size="small" data-turn-next="edit" disabled={Boolean(busy)} onClick={()=>{setText(turn.message);if(turn.pasted) setText(turn.sent ?? '');requestAnimationFrame(()=>input.current?.focus())}}>Edit request</Button>
            </Box>
            : null}>{turn.reply}{turn===last && turn.reply && !turn.agent && turn.attach?.type!=='design' && design.stillWait(turn.id) && <Typography component="span" variant="body2" data-designs-wait="" sx={{display:'block',lineHeight:1.5}}>{design.stillWait(turn.id)}</Typography>}{turn.quiet && turn.reply && !turn.failed && !turn.waiting && turn.reply!==PANE_WORDS.discarded && <OpenPoint words={openPoint(began)} />}{turn.signIn && turn===last && <Box {...buttonsInSight()} sx={{mt:1}}><SignInToAsk shareId={shareId} words={text.trim() || turn.message} /></Box>}</ChatTurn>}
      </Box>})}
      {/* Something made that no turn waits for (a press under a reply, designs still coming): said here. */}
      {working && !pending && <ChatWait as="li" words={doing}>{design.hold?.actions}</ChatWait>}
      {/* Their words, sent while something is being made: they go next. */}
      {nextWords.turn}
      {/* The refused request and the refusal, with Pro or a balance as buttons in the message (the same pay sheet); it runs again once paid. */}
      {refusal && !busy && <Box component="li" ref={refusalRef} aria-label="Refused request" data-refused-request="" sx={{listStyle:'none'}}>
        {!refusal.beside && !refusal.quiet && <ChatTurn who="you" as="div">{refusal.shown ?? refusal.message}</ChatTurn>}
        <ChatTurn who="slatebox" as="div">{isGuestRefusal(refusal) ? <GuestSaveTurn reason={refusal.reason} agentLimit={isAgentLimitRefusal(refusal)} asked={refusal.message} />
          : <PayNotice refusal={refusal} from="draft" retry={() => ask(refusal.message,{shown:refusal.shown,quiet:refusal.quiet})} inline ownKey />}</ChatTurn>
      </Box>}
      {/* "Take it off or leave it on?" (design/held-question.mjs): what each says is what it does. */}
      {heldKeys.length>0 && <Box component="li" data-held-question="" sx={{listStyle:'none'}}>{heldOpen.asks && <Typography variant="body2">{heldOpen.asks}</Typography>}<Answers label={heldOpen.took ? 'Put it back' : 'Take it off or leave it on'} inSight items={heldKeys.map(({label,message})=>({label,disabled:Boolean(busy),onClick:()=>send(message)}))} /></Box>}
      {/* (the answers to "Keep the newsletter first?" are its keys while that is asked) */}
      {draft && (stale || !last?.either) && <KeepRow check={check} charged={charged} note={drawingNext ? REDRAWING_WORDS : ''}>
        {keys}
      </KeepRow>}
    </Box>
    <Told>{draft && stale ? staleSaid(stale) : draft ? `${previewHeading(draft)}. ${previewShownLine(draft)}` : last && !last.pending ? last.reply : ''}</Told>
  </ConversationPanel></>
}

/**
 * A turn as this device keeps it: an action's card comes back closed (resumed: it neither lists from the
 * tool again nor runs anything until the person opens it) and never keeps a file's bytes, so reopening the
 * conversation can never repeat an import.
 */
export function keptTurn(turn) {
  if(!turn.card) return turn
  const {attachment:_a,...params}=turn.card.params || {}
  return {...turn,card:{...turn.card,resumed:true,params}}
}

/** A catalogue turn: the entries the conversation answered with, as cards (the library chunk). */
function CatalogTurn({ids,onAdd,onOpen,onBrowse}) {
  const [entries,setEntries]=useState(null)
  useEffect(()=>{let gone=false;import('../../api/common/library.mjs').then(lib=>{if(!gone) setEntries(ids.map(lib.catalogEntry).filter(Boolean))});return()=>{gone=true}},[ids.join()])
  if(!entries) return null
  return <><LibraryCards entries={entries} onOpen={onOpen} onAdd={onAdd} />
    {entries.length<10 && <Button size="small" onClick={onBrowse}>See everything</Button>}</>
}

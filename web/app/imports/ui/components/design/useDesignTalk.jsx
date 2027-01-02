import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { withPreview } from '../useWaitingPreview'
import { askNamed } from '../../../api/client/leftAsks.js'
import { landNow } from '../useLanded'
import { noNotes } from '../../../api/common/landed.mjs'
import { Meteor } from 'meteor/meteor'
import { SlateOperations } from 'slateboxjs'
import { useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import useMediaQuery from '@mui/material/useMediaQuery'
import { designHere } from '../../../api/common/design/flag.mjs'
import { cutOutHere } from '../../../api/common/design/parts.mjs'
import { designStepWords } from '../../../api/common/chat-words.mjs'
import { sayNames } from '../../../api/common/design/said-name.mjs'
import { readyFor } from '../../../api/common/design/ready-for.mjs'
import { watchDesign } from '../../../api/common/design/watch.mjs'
import executeSlateOperations from '../../../api/client/executeSlateOperations'
import { askForPhotos, PHOTO_WORDS_LATER } from '../photos/photoBus'
import { PREVIEW_GONE, PREVIEW_SHOWN } from '../../../api/client/kept-view.mjs'
import { asOwnStep } from '../../../api/client/replaceSlate.mjs'
import { focusNote } from '../../common/note-focus.mjs'
import { inClear, showPage } from '../../common/showPage.mjs'
import { boardNotes } from '../../common/boardNotes.mjs'
import { pageMostSeen } from '../../../api/common/design/bar-place.mjs'
import { plainError } from '../../../api/common/plain-error.mjs'
import { partSoon } from './partSoon.mjs'
import { useReleaseHold } from '../../../api/client/release-hold.mjs'
import { lazyQuiet as lazy } from '../../common/guarded'
import { pageTeam } from '../../common/page-team'
import { markAgentKept } from '../GuestSaveNudge'
import { countPreview } from '../../../api/client/ownCounts'
import MakeTag from '../make/MakeTag'
import { askCutOut } from './cutout/cutoutBus.mjs'
import { conversationOpen, currentSlateName } from '../../jotai/atoms'
import { askForSwap } from './swapBus'

// Ask Slatebox's hold on designs: what is selected, as a tag in the message box and up to four sentences for its tray; what a sentence does (talk.mjs, fetched when
// the slate has a page or a design is asked for); and the cards under a reply. NativeCanvasConversation.jsx puts each in a slot it has.
const loadTalk = () => import('./talk.mjs')
const TakesCard = lazy(() => import('./TakesCard'))
const Small = lazy(() => import('../make/StarterPage'))
TakesCard.what = 'The designs'
Small.what = 'The small picture'

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const frame = () => new Promise((resolve) => { requestAnimationFrame(() => resolve()) })
// the last step on the slate that is open, for when Ask Slatebox is closed and opened again (talk.mjs memory)
let kept = {}
const memoryOf = (shareId) => (kept.shareId === shareId ? kept : (kept = { shareId, last: null }))
const onDesign = (o) => Boolean(o?.page || o?.pageId || o?.sbRole === 'background')

/**
 * made() → the ready-made design this slate was opened with: { make, starter, text }.
 * drafted: something else waits for its own Keep, so nothing of a design is taken before that.
 * onAgent(message): asks the agent for a change of the page that just landed, past what is read by rule.
 * onLeave(id, stop): this chat goes while the design id is being made: another one may go on with it, else stop() (useHandOver.js leaves).
 * slateNow() → the open slate; readNodes() → its notes as stored, as JSON; frame: what is selected (Canvas selectionFrame);
 * viewed() → the open slate where somebody who may edit it only looks at it (a phone, before Edit), else null; nearby: with nothing selected, the page that fills the view is spoken about as if it were; onTurn(id, { reply, attach }) says something under a turn; onKeeping, onKeep, onStay: Canvas's own Keep.
 */
export default function useDesignTalk({ shareId, slateNow, readNodes, selection, readFrame, onTurn, onKeeping, onKeep, onStay, onLanded = null, made = null, busy = false, drafted = false, nearby = true, viewed = null, onAgent = null, onLeave = null, planned = null, onBoard = null }) {
  const on = designHere() && Boolean(slateNow)
  const phone = useMediaQuery('(max-width:599.95px)')
  const [lib, setLib] = useState(null)
  const [state, setState] = useState({ choice: null, last: null })
  const [working, setWorking] = useState(false)
  const [whole, setWhole] = useState(null) // the selection whose tag was taken off: they mean the whole slate
  const setName = useSetAtom(currentSlateName), setOpen = useSetAtom(conversationOpen)
  // (a change on its way, and takes to choose from, are only on this page)
  useReleaseHold(working || state.choice)
  const talk = useRef(null), props = useRef({}), lib_ = useRef(null), gone = useRef(false)
  // a phone that only shows the slate: a change asked for in words starts with Edit, for whoever may edit
  const lookOnly = async (message) => {
    const nodes = designHere() && viewed ? viewed()?.v2?.getAllNodes?.() ?? [] : []
    if (!nodes.some(({ options }) => onDesign(options))) return null
    const mod = lib_.current ?? (lib_.current = await loadTalk())
    return mod.wantsEdit(nodes.map(({ options }) => ({ options })), message, props.current.readFrame?.()) ? { reply: mod.TAP_EDIT, keep: true } : null
  }
  props.current = { slateNow, readNodes, readFrame, onTurn, onKeeping, onKeep, onStay, onLanded, made, phone, whole, near: null, busy, onAgent, onLeave, planned, onBoard }
  const pressed = selection?.kind === 'node' || selection?.kind === 'nodes' ? selection.ids ?? [] : []
  // nothing selected, and one page fills the view (it was opened from "What should we make?"): that one, with the same tag and chips
  // (looked at all the while, so it is there the moment nothing is selected any more)
  const seen = usePageNear(on && nearby ? slateNow : null, readFrame), near = pressed.length ? null : seen
  const ids = pressed.length ? pressed : near ? [near] : []
  const key = near && !pressed.length ? `near ${near}` : ids.join()
  const tagged = useRef([])

  // the drawing that waits on a page, as the server sealed it: handed back where it has it no longer (useWaitingPreview.js)
  const drawn = useRef(null)
  const told = async (id, ask) => { const answer = await withPreview(shareId, drawn.current?.id === id ? drawn.current : null, ask); if (answer?.seal) drawn.current = answer; return answer }
  const open = useCallback(async () => {
    if (talk.current) return talk.current
    const mod = lib_.current ?? (lib_.current = await loadTalk())
    if (talk.current) return talk.current
    const engine = () => props.current.slateNow()?.v2
    const nodes = () => JSON.parse(props.current.readNodes())
    // the slate as it is: an Undo under a reply is only for the change it is under, so anything else that has changed since stops it
    const mark = () => props.current.readNodes()
    talk.current = mod.createDesignTalk({
      shareId, nodes, boards: () => boardNotes(engine()), memory: memoryOf(shareId), selected: () => (tagged.current.length ? tagged.current : null),
      pageInView: () => props.current.near ?? mod.pageInView(nodes(), props.current.readFrame?.()),
      can: { cutOut: cutOutHere() }, cutOut: askCutOut, phone: () => props.current.phone, made: () => props.current.made?.() ?? null,
      prepare: (plan) => SlateOperations.designReady?.(plan),
      // (the kit of the slate's own team; with another team open by now than the page shows, that is said)
      kit: () => Meteor.callAsync('canvasConversation.teamKit', shareId, { teamId: pageTeam() }).catch((error) => (error?.error === 'team_switched' ? { refused: error.reason } : { hasKit: false })),
      team: pageTeam,
      logo: (how = {}) => Meteor.callAsync('canvasConversation.teamLogo', shareId, { ...how, teamId: pageTeam() }).catch(() => null),
      // (another take of a drawing is one more ask of the agent: Stop reaches it by its name, as the others)
      call: (method, ...args) => told(args[1], () => (method === 'canvasConversation.redraw' ? askNamed(shareId, (ask) => Meteor.callAsync(method, ...args, null, { ask })) : Meteor.callAsync(method, ...args))),
      watch: watchDesign, change: setState,
      // (once the reply it is said under is there, and nothing else is being asked)
      agent(message) { const go = () => { if (!talk.current) return; if (props.current.busy) setTimeout(go, 200); else props.current.onAgent?.(message) }; setTimeout(go, 100) },
      // the board they asked for with a design, once that is here and nothing else is being asked or waits (onBoard.may: whether it can be made; asked again each time, they may have made a board themselves meanwhile)
      get board() { return props.current.onBoard?.may() ? (part, whole) => { const go = () => { if (talk.current && props.current.onBoard?.may() && !props.current.onBoard.make(part, whole)) setTimeout(go, 300) }; setTimeout(go, 100) } : null },
      say: (id, reply) => props.current.onTurn(id, { reply }),
      planned: (id) => Boolean(props.current.planned?.(id)),
      async apply(plans, label) {
        const slate = props.current.slateNow()
        const all = plans.map((operations) => ({ message: label, operations }))
        for (const plan of all) await SlateOperations.designReady?.(plan)
        return asOwnStep(slate.v2, async () => {
          if (all.length === 1) return executeSlateOperations({ slate, plan: all[0], userMessage: label, as: 'own', laidOut: true })
          return slate.v2.ownStep(async () => { for (const plan of all) await executeSlateOperations({ slate, plan, userMessage: label, laidOut: true }) })
        })
      },
      undo: () => engine()?.undo?.(), canUndo: () => Boolean(engine()?.undoRedoState?.().canUndo), mark,
      // the history takes a change once it has been drawn, and words may still be measured again: until nothing moves
      async settled() {
        await frame()
        for (let i = 0, was = null; i < 12; i += 1) { const now = mark(); if (was === now) return; was = now; await pause(90) }
      },
      look(box) {
        const now = engine(), show = () => { if (!inClear(now, box)) showPage(now, box) }, el = now?.element
        show()
        // what was shown to choose from goes a moment later, and takes the view back to where it was before: look again then
        el?.addEventListener(PREVIEW_GONE, show, { once: true })
        setTimeout(() => el?.removeEventListener(PREVIEW_GONE, show), 1500)
      },
      // a page that just came is what is spoken about next: the tag and the bar go with it
      choose(id) { const now = engine(), node = now?.getNode?.(id); if (node) now.selectNodes([node]) },
      called(name) { if (name && /^(untitled( slate)?)?$/i.test(String(props.current.slateNow()?.options?.name ?? '').trim())) setName(name) },
      named(name) { if (name) setName(name); return String(props.current.slateNow()?.options?.name ?? '') },
      photos: askForPhotos,
      // (on a phone the drawing's own sheet takes the place of the conversation)
      swap({ noteId, words }) {
        const now = engine(), node = now?.getNode?.(noteId)
        if (node) now.selectNodes([node])
        if (props.current.phone) setTimeout(() => setOpen(false), 900)
        setTimeout(() => askForSwap({ noteId, words }), props.current.phone ? 1100 : 0)
      },
      starters: () => import('../../../api/common/make/starters.mjs'),
      empty: () => noNotes(props.current.readNodes()),
      async keep(id, n, _label, { byItself = false, turn = null } = {}) {
        const { onKeeping: keepingHere, onStay: stay, onKeep: keptHere, onLanded: landedHere } = props.current
        if (byItself) {
          const { landed } = await landNow({ shareId, draft: { id, via: 'canvasConversation', run: true, n }, onKeeping: keepingHere, slate: props.current.slateNow?.() })
          if (!landed) return false
          stay?.()
          landedHere?.({ turn, id, via: 'canvasConversation', kind: 'design' })
          keptHere({ landed: true, id, revisions: landed.revisions ?? [], nativeConversationRevision: landed.nativeConversationRevision, stay: true })
          return true
        }
        const keeping = told(id, () => Meteor.callAsync('canvasConversation.keep', shareId, id, n))
        keepingHere?.(keeping)
        const kept = await keeping
        countPreview('kept')
        markAgentKept(shareId)
        stay?.()
        // (stay: the talk goes on, "Say what to change", so on a phone Ask Slatebox stays open under it)
        keptHere(Array.isArray(kept?.revisions) ? { revisions: kept.revisions, nativeConversationRevision: kept.nativeConversationRevision, stay: true } : null)
        return true
      },
    })
    if (gone.current) talk.current.close(props.current.onLeave)
    setLib(mod)
    return talk.current
  }, [shareId])
  useEffect(() => { gone.current = false; return () => { gone.current = true; talk.current?.close(props.current.onLeave) } }, [])
  useEffect(() => (on ? partSoon({ nodes: () => props.current.slateNow?.()?.v2?.getAllNodes?.(), onDesign, fetch: () => SlateOperations.designReady?.() }) : undefined), [on, shareId])
  useEffect(() => {
    if (!on) return undefined
    const memory = memoryOf(shareId), wake = () => { open().then((now) => now.recall()) }
    memory.wake = wake
    if (memory.last) wake()
    return () => { if (memory.wake === wake) memory.wake = null }
  }, [on, open, shareId])

  const { choice, last } = state
  // Something else was asked for and made while finished designs wait: they step aside once it is on the slate (a kept drawing is drawn a moment later)
  useEffect(() => {
    if (busy || drafted || choice?.source !== 'ready') return undefined
    const looks = [0, 700, 2500].map((ms) => setTimeout(() => talk.current?.stepAside(), ms))
    return () => looks.forEach(clearTimeout)
  }, [busy, drafted, choice?.source])
  // a page, or something on one, selected: what is said next is about it
  const engine = on ? slateNow()?.v2 : null
  // a page has no words: selected, it is said by its name (the engine announces a note by its words)
  useEffect(() => sayNames(engine), [engine])
  const picked = on && ids.some((id) => onDesign(engine?.getNode?.(id)?.options))
  useEffect(() => { if (picked) open() }, [picked, open])
  // its tag says what it is now: a new size, name or color, by hand or by somebody else (the engine tells nobody of those)
  const [as, setAs] = useState('')
  useEffect(() => {
    if (!picked) return undefined
    const read = () => setAs(looksOf(engine, ids))
    read()
    const every = setInterval(read, 700)
    return () => clearInterval(every)
  }, [picked, engine, key]) // eslint-disable-line react-hooks/exhaustive-deps
  const selected = useMemo(() => {
    if (!on || !lib || !ids.length || whole === key) return null
    const notes = engine.getAllNodes().map(({ options }) => ({ options }))
    const pages = lib.readPages(notes), found = lib.readSelected(notes, ids, pages)
    return found?.page ? { ...found, sentences: lib.sentencesFor(found, { pages, can: { cutOut: cutOutHere() } }).slice(0, phone ? 3 : 4), small: found.kind === 'words' ? null : lib.smallOf(notes, found) } : null
  }, [on, lib, key, whole, phone, state.last, as]) // eslint-disable-line react-hooks/exhaustive-deps
  tagged.current = whole === key ? [] : pressed
  props.current.near = pressed.length ? null : near
  // a phone shows little of the slate over the conversation: what is spoken about is brought into it, unless it is all there already
  useEffect(() => {
    // (while some are shown to choose from, the one that is pressed is looked at: TakesCard onLook)
    if (!phone || !selected?.page || choice || !pressed.length) return undefined
    const { page, kind, notes } = selected
    const wait = setTimeout(() => {
      const of = kind === 'words' ? lib.boxOf(notes[0]) : page.box
      if (inClear(engine, of)) return
      if (kind === 'words') showPage(engine, { x: page.box.x, width: page.box.width, y: Math.max(page.box.y, of.y - 24), height: of.height + 48 }, { pad: 16 })
      else showPage(engine, page.box)
    }, 250)
    return () => clearTimeout(wait)
  }, [phone, Boolean(selected), key, Boolean(choice)]) // eslint-disable-line react-hooks/exhaustive-deps

  // on a phone the one that is marked stays the one in view: each that comes draws the row again, and the row brings itself into view
  const marked = useRef(null)
  const lookAt = () => { if (marked.current) showPage(slateNow()?.v2, marked.current) }
  useEffect(() => {
    const el = phone && choice && engine?.element
    if (!el) { marked.current = null; return undefined }
    el.addEventListener(PREVIEW_SHOWN, lookAt)
    return () => el.removeEventListener(PREVIEW_SHOWN, lookAt)
  }, [phone, Boolean(choice), engine]) // eslint-disable-line react-hooks/exhaustive-deps

  /** A press under a reply: what came of it is that reply's new words. */
  const press = async (work) => {
    if (working) return
    setWorking(true)
    const turn = choice?.turn ?? last?.turn
    try {
      const out = await work(talk.current)
      if (out?.reply && !out.left) props.current.onTurn(out.turn ?? turn, { reply: out.reply, attach: { type: 'design' } })
    } catch (error) { props.current.onTurn(turn, { reply: plainError(error), attach: { type: 'design' } }) } finally { setWorking(false) }
  }
  const finishing = choice?.phase === 'finishing'
  const waiting = choice?.phase === 'making' && !choice.items.length // a design on its way, with nothing to look at yet

  return {
    on, choice, selected,
    /** A press under a reply is being done. */
    working,
    /** What a sentence does here, before anything else reads it (talk.mjs answer). Null where there is nothing of a design. */
    async answer(message, about) {
      if (!on) return lookOnly(message)
      window.dispatchEvent(new Event(PHOTO_WORDS_LATER))
      const engineNow = slateNow()?.v2
      if (!talk.current && !engineNow?.getAllNodes?.().some(({ options }) => onDesign(options))) return null
      return (await open()).answer(message, about)
    },
    take: async (answered, about) => { drawn.current = answered; return (await open()).take(answered, about) },
    refused: async (error, message, about) => (on && (readyFor(error) || error?.error === 'guest') ? (await open()).refused(error, message, about) : null),
    leave() { talk.current?.stopped() },
    /** Which of the finished designs they mean while something else waits for its Keep: that comes first, and no agent is asked. */
    keepFirst: (message) => (drafted && choice?.source === 'ready' ? talk.current?.keepFirst(message) ?? null : null),
    /** What the answer to something else says of the finished designs that wait, or null. */
    stillWait: (turnId) => (choice?.source === 'ready' ? talk.current?.stillWait(turnId) ?? null : null),
    canvas: useMemo(() => (choice ? talk.current?.canvas() ?? null : null), [choice]),
    /** What is selected, when it is not to be told to the agent. */
    ignores: whole === key && pressed.length > 0,
    room: choice || selected ? 'talk' : null,
    placeholder: drafted ? null : choice ? (['keep', 'drawing'].includes(choice.source) ? 'Say “do it”, or what to change' : choice.source === 'ops' ? 'The first one' : 'The second one, in green') : selected ? 'Say what to change' : null,
    /** What the button says: what is typed here changes the page at once, or picks one. Nothing is a preview then. */
    // (once it is being kept the button is off, not gone: the line over the message box keeps its height)
    hold: waiting ? { reason: designStepWords(choice.step), actions: null } : finishing ? { reason: designStepWords(choice.step), actions: <Button size="small" disabled={choice.step === 'keep'} onClick={() => talk.current?.enough()}>Keep it as it is</Button> } : null,
    /** Up to four sentences that change what is selected, for the tray under the message box: { thing: 'the newsletter', sentences: [{ label, ask }] }. */
    changes: selected && !choice && selected.sentences.length ? { thing: thingWords(selected), sentences: selected.sentences } : null,
    /** What is selected, as a tag in the message box: × and the next message is about the whole slate. */
    tag: selected && !choice ? <MakeTag data-design-about="" data-design-tag={selected.kind} onClear={() => setWhole(key)} clearLabel="Ask about the whole slate"
      art={selected.kind === 'words' ? <Letter /> : null} thumb={selected.small ? <Suspense fallback={null}><Small page={selected.small} /></Suspense> : null}>{selected.label}</MakeTag> : null,
    /** What stands under a reply that changed or offers a design. */
    under: (turnId) => {
      const mine = choice?.turn === turnId ? choice : null, done = last?.turn === turnId ? last : null
      return mine || done ? <Suspense fallback={null}><TakesCard choice={mine} last={done} busy={busy || working} drafted={drafted} phone={phone}
        onPick={(one) => press((t) => t.pick(one))} onMore={() => press((t) => t.more())} onDrop={() => press((t) => { t.drop(); return { reply: 'Gone. Nothing on your slate changed.', turn: turnId } })}
        onUndo={() => press((t) => t.undo())} onOthers={() => press((t) => t.others())} onSlide={(value) => press((t) => t.slide(value))} onFill={(id) => focusNote(props.current.slateNow()?.v2 ?? props.current.slateNow(), id, { reduced: Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) })}
        onLook={(one) => { talk.current?.mark(one.key); if (phone) { marked.current = one.page; lookAt() } }} /></Suspense> : null
    },
  }
}
/** The page that takes the most of the canvas (bar-place.mjs pageMostSeen), looked at a little more than once a second. slateNow: null for none. */
function usePageNear(slateNow, readFrame) {
  const [near, setNear] = useState(null), now = useRef({})
  now.current = { slateNow, readFrame }
  const on = Boolean(slateNow)
  useEffect(() => {
    if (!on) { setNear(null); return undefined }
    const look = () => {
      const v2 = now.current.slateNow?.()?.v2, view = now.current.readFrame?.()
      const pages = v2 && view?.width ? (v2.getAllNodes?.() ?? []).map((node) => node.options).filter((o) => o?.page && !String(o.id).startsWith('preview-')) : []
      setNear(pages.length ? pageMostSeen(pages, view)?.id ?? null : null)
    }
    look()
    const every = setInterval(look, 700)
    return () => clearInterval(every)
  }, [on])
  return on ? near : null
}
/** What can be seen of the page something is on, as words to compare. */
const looksOf = (engine, ids) => {
  const own = engine?.getNode?.(ids[0])?.options, page = own?.page ? own.id : own?.pageId
  return page ? JSON.stringify(engine.getAllNodes().map(({ options: o }) => o).filter((o) => o.id === page || o.pageId === page)
    .map((o) => [o.id, o.page, o.width, o.height, o.text, o.backgroundColor, o.foregroundColor, o.fontFamily, o.fontSize, o.image, o.imageCrop, o.image && o.shape, o.image && o.vectorPath, o.artwork?.tokens])) : ''
}
/** What is selected, as "Change …" says it. */
const thingWords = ({ kind, label, page }) => ({ page: `the ${String(page?.name || 'page').toLowerCase()}`, words: 'these words', photo: 'the photo', drawing: 'the drawing' }[kind] ?? (kind === 'several' ? `these ${label}` : 'this note'))
const Letter = () => <Box sx={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', fontFamily: 'Georgia, serif', fontSize: 18, fontWeight: 700 }}>T</Box>

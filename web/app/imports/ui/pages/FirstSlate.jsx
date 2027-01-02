// The signed-out "Create slate" first run (/new with no hash, before any slate exists): "What should
// your first slate do?", eight jobs, a second one-click question for five of them, their own words, or
// Skip. One call builds a real working board for the answer (methods/first-slate.js) and the canvas
// opens on it. The answer is remembered here (localStorage 'slatebox.start') and on the account, so the
// next "Create slate" opens a blank slate. Deep links: /new?job=<id> and /new?job=<id>&with=<id>.
// Under their own words, "Talk it through with Slatebox" (/new?talk=1) opens the use-case interview in place
// (components/start/StartInterview.jsx): the plan it ends with is kept as the person's own tile, shown
// under "Yours" (components/start/YourTiles.jsx) with Make another, Make a fresh version, Rename and
// Remove; For you's ideas follow as "Made for you" (personal/ForYou.jsx), then "Or start from a job" and
// the eight jobs. Under the talk, where Slatebox Live runs, "Turn a call into a slate" (EnterpriseSlot start.live): a new
// slate with Listen to a call opened on it, for someone with a call coming up. A member, or anyone who keeps tiles, comes back to it on "Create slate": it then asks what
// this slate should do, and keeps "Start with an empty slate" at the top.
// Theme tokens only; no timers; reduced motion turns the transitions off. Copy in lowercase prose.
import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { Link as RouterLink, useNavigate, useSearchParams } from '../router'
import { openMadeSlateEditing } from '../common/phoneView.mjs'
import { useTracker } from 'meteor/react-meteor-data'
import { useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import TextField from '@mui/material/TextField'
import useMediaQuery from '@mui/material/useMediaQuery'
import Typography from '@mui/material/Typography'
import RocketLaunchOutlined from '@mui/icons-material/RocketLaunchOutlined'
import ViewKanbanOutlined from '@mui/icons-material/ViewKanbanOutlined'
import TrendingUpOutlined from '@mui/icons-material/TrendingUpOutlined'
import HandshakeOutlined from '@mui/icons-material/HandshakeOutlined'
import FormatQuoteOutlined from '@mui/icons-material/FormatQuoteOutlined'
import HistoryOutlined from '@mui/icons-material/HistoryOutlined'
import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined'
import EventNoteOutlined from '@mui/icons-material/EventNoteOutlined'
import ForumOutlined from '@mui/icons-material/ForumOutlined'
import EmojiEventsOutlined from '@mui/icons-material/EmojiEventsOutlined'
import GroupsOutlined from '@mui/icons-material/GroupsOutlined'
import ChecklistOutlined from '@mui/icons-material/ChecklistOutlined'
import SpaOutlined from '@mui/icons-material/SpaOutlined'
import SchoolOutlined from '@mui/icons-material/SchoolOutlined'
import SlideshowOutlined from '@mui/icons-material/SlideshowOutlined'
import ArrowBack from '@mui/icons-material/ArrowBack'
import CONSTANTS from '../../api/common/constants'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import { startPage } from '../../api/client/first-load.mjs'
import { accountKind } from '../../api/common/account-kind.mjs'
import { StartMark, StartSignIn } from '../components/start/StartTop'
import { forgetShellWords, keepOnReload, keptShellWords, startWait } from '../../api/client/startWait'
import { leaveShell, nextWords, ownWords, readShell, samePlace, shellBox, takeOver, unsend } from './shellHandover.mjs'
import useShell from './useShell.mjs'
import { keepAskDraft } from '../../api/client/ask-draft.mjs'
import { CODE_MS } from '../../api/common/start-wait.mjs'
import { JOBS, STEP_TWO, STORAGE_KEY, asksStepTwo, buildingLine, cardAnswer, firstSlatePlan, jobOf, startRecord, textRoute, tileAnswer, validWith } from '../../api/common/first-slate.mjs'
import { START_EXTRAS, WELCOMED_KEY, launchWelcome, linkedWords, startExtras, startOrder } from '../../api/common/first-slate-route.mjs'
import { welcomeLine } from '../../api/common/welcome-start.mjs'
import { initialPrompt, createSlateWithAIContent } from '../jotai/atoms'
import SlateLoading from '../components/SlateLoading'
import EnterpriseSlot from '../common/EnterpriseSlot'
import StartInterview from '../components/start/StartInterview'
import YourTiles from '../components/start/YourTiles'
import ForYou from '../components/personal/ForYou'
import QuickRuns from '../components/learn/QuickRuns'
import { tileBuildWords } from '../../api/common/personal-tiles.mjs'
import { sectionHeading, space } from '../common/AccountLayout'
import { CARD } from '../../api/common/card-tokens.mjs'
import { lazy } from '../common/guarded'
import { designHere } from '../../api/common/design/flag.mjs'
import { PHONE_TAP, PHONE_TAP_MIN } from '../common/muiThemes'
import { makeAtom } from '../jotai/make.mjs'
import { asksAbout, pastedDiagram } from '../../api/common/pasted-diagram.mjs'
import TooLong from '../components/TooLong'
import { tooLongLine } from '../../api/common/words-limit.mjs'

// Import a diagram from another tool: its own chunk, loaded when someone opens it.
const ImportDiagramDialog = lazy(() => import('../components/slate/ImportDiagramDialog'))
ImportDiagramDialog.what = 'Import a diagram'
// A signed-in member's account entry (My slates, Settings, Sign out): loaded with import() once the page draws, so /new's
// first bytes stay as they were; its 48px spot is held while it loads, so nothing moves when it arrives.
const StartAccountMenu = lazy(() => import('../components/start/StartAccountMenu'))
StartAccountMenu.what = 'Your account menu'
// "What should we make?" (components/make/DoorPage.jsx): the start page where designs are on, with this page's own ways to make
// a board, to talk and to open a tile. Off, the page below is drawn as it always was.
const DoorPage = lazy(() => import('../components/make/DoorPage'))
DoorPage.what = 'The start page'
const accountSpot = { width: 48, height: 48, flex: 'none' }

// The start page's icon set: the eight jobs' and a few general ones (start-interview.mjs TILE_ICONS names them for the
// agent, which picks one for each tile it plans), and the talk's.
const icons = { ship: RocketLaunchOutlined, week: ViewKanbanOutlined, deals: TrendingUpOutlined, golive: HandshakeOutlined,
  feedback: FormatQuoteOutlined, lookback: HistoryOutlined, money: AccountBalanceWalletOutlined, plan: EventNoteOutlined,
  trophy: EmojiEventsOutlined, group: GroupsOutlined, checklist: ChecklistOutlined, leaf: SpaOutlined, talk: ForumOutlined,
  learn: SchoolOutlined, present: SlideshowOutlined }
// The card under their own words: the use-case interview, in place. Where no meter runs (a self-hosted server), a guest
// gets no agent turns, so the card says so and opens saving the account instead (server/start/meteor.js guestOnly).
const TALK = { id: 'talk', title: 'Talk it through with Slatebox', line: 'Say what you want to make. Slatebox asks a few questions, then builds it, and keeps it here for next time.' }
const TALK_SAVE_FIRST = 'Save your account to talk it through with Slatebox on this server.'
const T = CONSTANTS.methods.start.tiles
const reasonOf = (error, fallback) => error?.reason || error?.message || fallback
const still = { '@media (prefers-reduced-motion: reduce)': { transition: 'none', transform: 'none !important' } }
const ring = { outline: '3px solid', outlineColor: 'primary.main', outlineOffset: '2px' }
// a card on the page (the talk's and each job's)
const cardSx = { display: 'flex', flexDirection: { xs: 'row', sm: 'column' }, alignItems: { xs: 'center', sm: 'flex-start' }, justifyContent: 'flex-start',
  gap: { xs: space.text, sm: space.group }, textAlign: 'left', minHeight: { xs: 64, sm: 176 }, p: { xs: space.text, sm: space.block },
  borderRadius: `${CARD.radius}px`, border: 1, borderColor: 'divider', bgcolor: 'background.paper', color: 'text.primary',
  transition: 'border-color .15s, box-shadow .15s, transform .15s',
  '&:hover': { borderColor: 'primary.main', transform: 'translateY(-2px)',
    boxShadow: theme => (theme.palette.mode === 'dark' ? '0 12px 32px rgb(0 0 0 / 40%)' : '0 12px 32px rgb(25 53 41 / 12%)') },
  '&.Mui-focusVisible, &:focus-visible': ring, ...still }
const iconBox = { flex: 'none', display: 'grid', placeItems: 'center', width: { xs: 40, sm: 48 }, height: { xs: 40, sm: 48 }, borderRadius: 3, bgcolor: 'action.hover', color: 'primary.main' }
const cardTitle = { display: 'block', fontWeight: 700, fontSize: { xs: 16, sm: 19 }, lineHeight: 1.25, letterSpacing: '-.01em' }
// a card across the page (the talk's, and the call's)
const rowCardSx = { ...cardSx, width: '100%', flexDirection: 'row', alignItems: 'center', minHeight: { xs: 64, sm: 112 } }
const cardLine = { display: 'block', color: 'text.secondary', fontSize: { xs: 14, sm: 15 }, lineHeight: 1.45, mt: { xs: .25, sm: space.hair } }

/**
 * What stood here when a card or a link was opened (the filter, the words), kept with this step of the browser's history alone:
 * Back brings it, a new slate starts afresh.
 */
const leftDoor = () => { try { return window.history.state?.door ?? null } catch { return null } }
const keepDoor = (door) => { try { window.history.replaceState({ ...window.history.state, door }, '') } catch { /* the page opens as it always does */ } }

/** The words typed into the served page's field (new-shell.mjs) before the app took over, so none are lost (nor when Try again started the page over, or on the way Back). */
const shellWords = () => { try { return String(document.querySelector('#sb-new input[name="say"]')?.value || keptShellWords() || leftDoor()?.text || '') } catch { return '' } }

/** The answer, kept in this browser: how they started, and what they made last ("What should we make?"). Never their words. */
function keepStart(answer, make = null) {
  try {
    const { made } = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...startRecord(answer), ...(made && { made }) }))
    // (the list of what can be made came with the start page it was picked on)
    if (make) import('../../api/common/make/made.mjs').then(({ keepMade }) => keepMade(localStorage, make, Date.now())).catch(() => {})
  } catch { /* Private browsing can block storage; the account remembers. */ }
}

/** This tab already had a launch-day welcome (sessionStorage), so the first run asks as usual. */
const welcomedHere = () => { try { return sessionStorage.getItem(WELCOMED_KEY) === '1' } catch { return false } }

/** The answer a deep link names: a job alone (step two, or straight to the board), or a job and its second answer. */
function linkedAnswer(params) {
  const job = params.get('job')
  if (!jobOf(job)) return null
  const withId = params.get('with')
  if (!asksStepTwo(job)) return { job }
  return withId && validWith(job, withId) ? { job, with: withId } : { job, ask: true }
}

/** The card on the next row down (dir 1) or up (dir -1), nearest across. */
function rowNeighbor(buttons, index, dir) {
  const me = buttons[index]
  if (!me) return index
  const place = buttons.map((button, i) => ({ i, top: button?.offsetTop ?? 0, left: button?.offsetLeft ?? 0 }))
  const beyond = place.filter(card => (dir > 0 ? card.top > me.offsetTop : card.top < me.offsetTop))
  if (!beyond.length) return index
  const top = dir > 0 ? Math.min(...beyond.map(card => card.top)) : Math.max(...beyond.map(card => card.top))
  return beyond.filter(card => card.top === top).reduce((best, card) => (Math.abs(card.left - me.offsetLeft) < Math.abs(best.left - me.offsetLeft) ? card : best)).i
}

/** Arrow keys move between the job cards as they are laid out (a grid of 4, 2 or 1 across). */
function roveCards(event, buttons, index, setActive) {
  const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End']
  if (!keys.includes(event.key)) return
  event.preventDefault()
  const last = buttons.length - 1
  const next = { ArrowRight: index + 1, ArrowLeft: index - 1, ArrowDown: rowNeighbor(buttons, index, 1), ArrowUp: rowNeighbor(buttons, index, -1), Home: 0, End: last }[event.key]
  const to = Math.min(last, Math.max(0, next))
  setActive(to)
  buttons[to]?.focus()
}

export default function FirstSlate() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [back] = useState(leftDoor)
  const setPrompt = useSetAtom(initialPrompt)
  const setAIContext = useSetAtom(createSlateWithAIContent)
  const setMake = useSetAtom(makeAtom)
  const linked = linkedAnswer(params)
  const stepJob = linked?.ask ? linked.job : null
  const talk = params.get('talk') === '1' && !linked
  // a member (not a guest), and whether a guest may talk here (only where the meter runs: the guest allowance)
  const member = useTracker(() => Meteor.user()?.isAnonymous === false, [])
  // a visitor or a guest, and nobody whose account is still on its way: our mark and Sign in are for them (StartTop.jsx)
  const signsIn = useTracker(() => ['none', 'guest'].includes(accountKind({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), user: Meteor.user() })), [])
  // a launch-day welcome (Show HN, Product Hunt): greeted by name, asked like everyone else
  // (first-slate-route.mjs launchWelcome)
  const [welcome] = useState(() => (linked || talk ? null : launchWelcome({ search: `?${params.toString()}`, referrer: document.referrer, member, welcomed: welcomedHere() })))
  const [importOpen, setImportOpen] = useState(false)
  const talkNeedsAccount = !member && Meteor.settings.public?.metered !== true
  // One text door (fun P2-1): where their own words already open a conversation (textTalk) and this visitor may talk
  // here, the field is the talk's door and the separate talk card goes; it keeps the talk's marker for focus and
  // first-load (data-start-talk). Elsewhere the card stays: it is the only way to talk it through.
  const oneDoor = Meteor.settings.public?.start?.textTalk === true && !talkNeedsAccount
  // a phone (the theme's xs), read at once so the first draw already has the phone's order (startOrder)
  const phone = useMediaQuery(theme => theme.breakpoints.down('sm'), { noSsr: true })
  // the talk opened from the card is an entry of its own in history: its Back goes back to it, not to a second /new
  const pushedTalk = useRef(false)
  // A link that says what they want (?say=, from an answer engine or an agent) fills in their own words, ready
  // for Make it: filled in only, never sent on load.
  const [said] = useState(() => linkedWords(params.toString()) || shellWords())
  // words from a link (?say=) are the page's own to put the cursor in; the served box's are taken over below
  const [fromLink] = useState(() => Boolean(linkedWords(params.toString())))
  // (sent on our own home page already: they start at once, for somebody who doesn't see the served page)
  const [own] = useState(() => ownWords({ search: `?${params.toString()}` }))
  const [text, setText] = useState(said)
  // the served page's question, taken over once the start page has drawn (shellHandover.mjs): its words as they are at
  // that moment, its cursor for someone who was in it, and an Enter pressed there sent once
  const box = useRef(null)
  // the next message, begun on the served page after the first one was sent, when that page had to go before a slate was here
  const next = useRef('')
  const [active, setActive] = useState(0)
  const [building, setBuilding] = useState(null)
  const [error, setError] = useState('')
  const cards = useRef([])
  const heading = useRef(null)
  const requests = useRef(new Map())
  const ran = useRef(false)
  const legendId = useId()
  const textId = useId(), long = tooLongLine(text)
  const moreId = useId()
  // The person's own tiles (start.tiles.list): a guest's too, once the guest exists.
  const [tiles, setTiles] = useState([])
  const [tileBusy, setTileBusy] = useState(null)
  const [tileError, setTileError] = useState('')
  const [tileErrorCode, setTileErrorCode] = useState(null)
  const loadTiles = useCallback(async () => {
    if (!Meteor.userId()) return
    try { setTiles((await Meteor.callAsync(T.list, {})).tiles) } catch { /* The page works without them. */ }
  }, [])
  useEffect(() => { loadTiles() }, [loadTiles])
  useEffect(forgetShellWords, [])
  useEffect(() => keepOnReload(() => text), [text])

  // Step two: focus moves to its question (the live region says "Step 2 of 2").
  useEffect(() => { if (stepJob && !building) heading.current?.focus() }, [stepJob, building])

  async function create(answer) {
    startPage.stands()
    const plan = answer.via === 'text' || answer.via === 'talk' || answer.via === 'fallback' || answer.starter ? null : firstSlatePlan(answer.via === 'skip' ? {} : answer)
    setError('')
    // eslint-disable-next-line no-nested-ternary
    const label = answer.via === 'talk' ? 'Opening…' : plan ? buildingLine(plan.title) : 'Building your board…'
    // a finished design is on the page already: it stays in sight, large, while its slate is made
    setBuilding(answer.picture ?? label)
    // The same answer, tried again, names the same request: the server makes its slate once.
    const key = JSON.stringify([answer.job, answer.with, answer.text, answer.via, answer.starter])
    // (sent on the served page: it keeps the name of the request, so Try again there, a new page, names the same one)
    const early = shellBox()?.shell
    const waits = early?.hasAttribute('data-sb-sent') ? early : null
    if (!requests.current.has(key)) requests.current.set(key, waits?.getAttribute('data-sb-ask') || Random.id())
    waits?.setAttribute('data-sb-ask', requests.current.get(key))
    try {
      // The guest is made on the click: a visitor who leaves before choosing leaves nothing behind.
      // (each wait has a limit, start-wait.mjs: past it the error says so, and Try again names the same guest and request)
      if (!Meteor.userId()) await createAnonymousUser()
      // their own words, talked through: an empty slate opens with them in the talk, and the agent asks before it builds
      const shareId = answer.via === 'talk'
        ? await startWait('talk', () => Meteor.callAsync(CONSTANTS.methods.firstSlate.open, { ...(answer.job ? { job: answer.job } : { text: answer.text }), requestId: requests.current.get(key) }))
        : await startWait('first', () => Meteor.callAsync(CONSTANTS.methods.firstSlate.create, {
          job: answer.job ?? null, with: answer.with ?? null, text: answer.text ?? null, via: answer.via, requestId: requests.current.get(key),
          ...(answer.make && { make: answer.make }), ...(answer.starter && { starter: answer.starter }),
        }))
      if (welcome) { try { sessionStorage.setItem(WELCOMED_KEY, '1') } catch { /* the route still asks once */ } }
      if (!shareId) throw new Error('Missing share ID')
      keepStart({ job: plan?.job, with: plan?.with, via: answer.via === 'talk' || answer.via === 'fallback' ? 'text' : answer.via }, answer.make)
      setPrompt('')
      setAIContext(null)
      // the next message, begun meanwhile, is written on in Ask Slatebox there (shellHandover.mjs handNext)
      const goesOn = words => keepAskDraft(shareId, words)
      // a diagram they pasted stands: the words beside it go to the agent now, about that drawing
      const beside = answer.via === 'text' ? pastedDiagram(answer.text)?.words : ''
      // (a kanban chart opens a board's own chat: there they stand in the box)
      if (beside && /^\s*(?:kanban|quadrantChart)\b/m.test(answer.text)) goesOn(beside)
      else if (beside) setMake({ make: null, text: beside, via: 'page', at: Date.now() })
      goesOn(nextWords()?.input.value || next.current)
      // made here: on a phone it opens editing (phoneView.mjs)
      openMadeSlateEditing(shareId)
      navigate('/canvas/' + shareId, { replace: true })
      leaveShell({ lost: goesOn })
    } catch (err) {
      // turned off since this page was opened: their words build a board, as on a server without the talk
      if (err?.error === 'turned-off' && answer.via === 'talk' && answer.text) { create({ ...answer, via: 'text' }); return }
      // the importer could not read what they pasted: the talk says where it stopped, and the agent tries
      if (err?.error === 'diagram-unread' && oneDoor && answer.via === 'text') { create({ ...answer, via: 'talk' }); return }
      setBuilding(null)
      // (this page says what went wrong and tries again: the served one goes, and what was begun after the message is kept)
      if (waits) { next.current = nextWords()?.input.value || next.current; const served = shellBox(); if (served) takeOver(served, null, readShell(served)) }
      setError(err?.reason || 'Could not open the board. Try again.')
      requests.current.lastAnswer = answer
    }
  }

  // A tile's slate: its first build (each board drafted), Make another (its kept boards, no model) or a fresh version.
  // From the talk (growth tick 61): talk { auto, talkMs }, whether it went ahead on its own and how long after the first answer.
  async function buildTile(tile, { fresh = false, talk: fromTalk = null } = {}) {
    setTileError('')
    setTileErrorCode(null)
    setTileBusy(tile.id)
    setBuilding(tileBuildWords(tile, { fresh, repeat: !fresh && Boolean(tile.built) }).progress)
    try {
      const made = await Meteor.callAsync(fresh ? T.rebuild : T.build, { tileId: tile.id, ...(!fresh && fromTalk && { auto: fromTalk.auto === true, talkMs: fromTalk.talkMs }) })
      setPrompt('')
      setAIContext(null)
      openMadeSlateEditing(made.shareId)
      navigate('/canvas/' + made.shareId)
    } catch (err) {
      setBuilding(null)
      setTileBusy(null)
      setTileError(reasonOf(err, 'That could not be built just now. Try again.'))
      setTileErrorCode(err?.error || null)
      // the talk's plan is kept under Yours: the page shows it there, with what went wrong
      if (talk) closeTalk()
      loadTiles()
    }
  }
  const renameTile = async (tile, title) => {
    const renamed = await Meteor.callAsync(T.rename, { tileId: tile.id, title })
    setTiles(all => all.map(item => (item.id === renamed.id ? renamed : item)))
  }
  const removeTile = async (tile) => {
    setTileError('')
    try {
      await Meteor.callAsync(T.remove, { tileId: tile.id })
      // (YourTiles moves focus to the next tile)
      setTiles(all => all.filter(item => item.id !== tile.id))
    } catch (err) {
      setTileError(reasonOf(err, 'That could not be changed. Try again.'))
    }
  }

  // A deep link runs its steps by itself, once. A launch-day welcome does not.
  useEffect(() => {
    if (ran.current) return
    if (!linked || linked.ask) return
    ran.current = true
    create({ ...linked, via: 'deeplink' })
  }, [])

  // Step two takes the place of step one in history (its Back button returns to step one): the board then
  // replaces that one entry, so the browser's Back from the board never lands on /new again, where a
  // visitor who has answered would get a new, empty slate.
  // A job card opens its working board at once (posture 12-11): the deterministic board (firstSlatePlan, no agent, nothing
  // metered), with the second question's first answer for a job that asks one. Ask Slatebox opens beside it and asks
  // "Want me to fit it to your team? Tell me about it" (first-slate-starters.mjs); its changes come as dashed previews to
  // Keep. A deep link (?job=) still asks step two.
  const pick = job => create({ ...cardAnswer(job.id), via: 'card' })
  // the talk opens in place, as an entry of its own: the browser's Back closes it, and so does its own Back
  const openTalk = () => {
    if (talkNeedsAccount) { navigate('/signup'); return }
    pushedTalk.current = true
    setParams({ talk: '1' })
  }
  function closeTalk() {
    if (pushedTalk.current) { pushedTalk.current = false; navigate(-1) }
    else setParams({}, { replace: true })
  }
  // the example board
  const skip = () => create({ via: 'skip' })
  // An empty slate, chosen: remembered in this browser, so the next "Create slate" doesn't ask again.
  const startEmpty = to => {
    keepStart({ via: 'empty' })
    navigate(to, { replace: true })
  }
  // what is done in Ask Slatebox, beside a new slate
  // (asks: sent before the page was here, so what is missing is asked for there, as for words from the card)
  const hand = ({ asks = false, ...pick }) => { setMake({ ...pick, asks, via: asks ? 'card' : 'page', at: Date.now() }); keepStart({ via: 'empty' }, pick.make); navigate('/new?empty=1', { replace: true }); leaveShell({ lost: words => keepAskDraft(/^\/canvas\/([^/?#]+)/.exec(window.location.pathname)?.[1], words) }) }
  // Their own words: anything structured (a launch, pipeline or budget brief, columns, steps, a list) builds at once;
  // anything else opens an empty slate and a conversation with the agent beside it, their words its first message.
  // A drawing's text from another tool (draw.io, Excalidraw) goes to its importer there.
  const sayWords = (words, make = undefined) => {
    const pasted = pastedDiagram(words)
    if (pasted?.kind === 'file' && !asksAbout(pasted.words)) hand({ make: null, text: words })
    else create({ text: words, make, via: oneDoor && textRoute(words) === 'talk' ? 'talk' : 'text' })
  }
  const submitText = event => {
    event?.preventDefault()
    const words = text.trim()
    if (!words || long) return
    sayWords(words)
  }

  // the page of jobs takes the served one over here; "What should we make?" does it itself, once it stands (DoorPage.jsx)
  const doors = designHere() && !linked && !talk
  useShell({ on: !fromLink && !doors, own: doors ? null : own, box, said, text, setText,
    send: words => (tooLongLine(words) ? null : () => sayWords(words)),
    then: read => { samePlace(read); const job = jobOf(read.make); return job ? () => pick(job) : null } })
  useEffect(() => { if (!doors) startPage.stands() }, [doors])
  // (a page of choices that does not come: its own line and Try again are under the served page, which then steps aside)
  const taken = useRef(!doors)
  useEffect(() => {
    if (taken.current) return undefined
    const timer = setTimeout(() => {
      const served = shellBox()
      if (taken.current || !served || served.shell.hasAttribute('data-sb-ask') || served.shell.hasAttribute('data-sb-taken')) return
      unsend(served)
      const read = readShell(served)
      setText(read.value)
      takeOver(served, null, { ...read, focused: false })
    }, CODE_MS)
    return () => clearTimeout(timer)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (React.isValidElement(building)) return building
  if (building) return <Box component="main"><SlateLoading label={building} /></Box>
  if (error) return <Box component="main" sx={{ minHeight: '100svh', bgcolor: 'background.default', color: 'text.primary', p: 3,
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, textAlign: 'center' }}>
    <Typography role="alert" sx={{ fontSize: 17 }}>{error}</Typography>
    <Button variant="contained" disableElevation sx={{ borderRadius: 6, px: 3, minHeight: 48 }}
      onClick={() => { const again = requests.current.lastAnswer; setError(''); if (again) create(again) }}>Try again</Button>
  </Box>

  const skipButton = <Button onClick={skip} sx={{ minHeight: 48, px: 2, borderRadius: 6, textTransform: 'none', fontWeight: 600, color: 'text.secondary', '&:focus-visible': ring }} data-start-example="">Show me an example board</Button>
  const mark = signsIn && <StartMark />, signIn = signsIn && <StartSignIn search={`?${params.toString()}`} words={() => text} />
  const page = { minHeight: '100svh', bgcolor: 'background.default', color: 'text.primary', boxSizing: 'border-box',
    px: { xs: space.group, sm: space.block, md: space.page }, py: { xs: space.block, md: space.page } }
  const column = { maxWidth: 1120, mx: 'auto' }

  if (talk) {
    return <Box component="main" sx={page}>
      <Box sx={{ ...column, maxWidth: 760 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: space.block }}>
          <Button startIcon={<ArrowBack />} onClick={closeTalk} sx={{ minHeight: 48, borderRadius: 6, textTransform: 'none', fontWeight: 600, '&:focus-visible': ring }}>Back</Button>
          {skipButton}
        </Box>
        {/* the talk's own visible title is this view's h1 (StartInterview's ConversationPanel) */}
        {/* onFallback: the agent could not answer, and a board is what they asked for: it opens with no card (no agent, no meter) */}
        <StartInterview onPlanned={loadTiles} onBuild={(tile, fromTalk) => buildTile(tile, { talk: fromTalk })} onClose={closeTalk} building={tileBusy}
          onDrawing={words => create({ text: words, via: oneDoor ? 'talk' : 'text' })}
          onFallback={words => create({ text: words, via: 'fallback' })} />
      </Box>
    </Box>
  }

  if (stepJob) {
    const job = jobOf(stepJob)
    const ask = STEP_TWO[stepJob]
    const Icon = icons[stepJob]
    return <Box component="main" sx={page}>
      <Box sx={column}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: space.section }}>
          <Button startIcon={<ArrowBack />} onClick={() => setParams({}, { replace: true })} sx={{ minHeight: 48, borderRadius: 6, textTransform: 'none', fontWeight: 600, '&:focus-visible': ring }}>Back</Button>
          {skipButton}
        </Box>
        <Typography role="status" aria-live="polite" variant="body2" sx={{ color: 'text.secondary', mb: space.tight }}>Step 2 of 2</Typography>
        <Box component="fieldset" sx={{ border: 0, p: 0, m: 0, minWidth: 0 }} aria-labelledby={legendId}>
          <Box component="legend" sx={{ p: 0, width: '100%' }}>
            <Typography id={legendId} ref={heading} tabIndex={-1} component="h2" variant="h3"
              sx={{ fontWeight: 800, letterSpacing: '-.03em', fontSize: { xs: 32, sm: 44 }, outline: 'none' }}>{ask.question}</Typography>
          </Box>
          <Typography sx={{ color: 'text.secondary', mt: space.tight, mb: space.section, display: 'flex', alignItems: 'center', gap: 1 }}>
            <Icon fontSize="small" aria-hidden="true" />{job.title}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: space.text }}>
            {ask.chips.map(chip => <Button key={chip.id} variant="outlined" data-first-chip={chip.id} onClick={() => create({ job: stepJob, with: chip.id, via: 'card' })}
              sx={{ minHeight: 56, px: 3, borderRadius: 7, textTransform: 'none', fontSize: 18, fontWeight: 600, borderWidth: 2, color: 'text.primary', borderColor: 'divider',
                transition: 'border-color .15s, transform .15s', '&:hover': { borderWidth: 2, borderColor: 'primary.main', transform: 'translateY(-1px)' }, '&:focus-visible': ring, ...still }}>{chip.label}</Button>)}
          </Box>
        </Box>
      </Box>
    </Box>
  }

  // Someone coming back (a member, or anyone who keeps tiles here) is asked about this slate, not a first one.
  const returning = member || tiles.length > 0
  const TalkIcon = icons.talk
  const talkLine = talkNeedsAccount ? TALK_SAVE_FIRST : TALK.line
  const extras = startExtras({ search: `?${params.toString()}` }).map(id => START_EXTRAS[id])
  const openExtra = extra => navigate(extra.to)
  // the blocks under their own words, in startOrder's order
  const jobsFirst = startOrder({ search: `?${params.toString()}`, phone })[1] === 'jobs'
  const extrasBlock = <>
    {/* the talk: its own card, only where their own words do not already open it (oneDoor); then Learn something and
        Make a presentation, the one a visitor came for first (fun P2-6) */}
    <Box sx={{ display: 'grid', gap: space.text, mb: space.section, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' } }}>
      {!oneDoor && <ButtonBase data-start-talk="" onClick={openTalk} aria-label={TALK.title + '. ' + talkLine} sx={{ ...rowCardSx, gridColumn: '1 / -1' }}>
        <Box aria-hidden="true" sx={iconBox}><TalkIcon /></Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography component="span" sx={cardTitle}>{TALK.title}</Typography>
          <Typography component="span" sx={cardLine}>{talkLine}</Typography>
        </Box>
      </ButtonBase>}
      {extras.map(extra => {
        const Icon = icons[extra.id]
        return <ButtonBase key={extra.id} data-start-extra={extra.id} onClick={() => openExtra(extra)} aria-label={extra.title + '. ' + extra.line} sx={rowCardSx}>
          <Box aria-hidden="true" sx={iconBox}><Icon /></Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography component="span" sx={cardTitle}>{extra.title}</Typography>
            <Typography component="span" sx={cardLine}>{extra.line}</Typography>
          </Box>
        </ButtonBase>
      })}
    </Box>
  </>
  const quickBlock = <>
    {/* three courses to play in about 10 minutes, under Learn something (courses everywhere, 2026-12-13); not for a
        visitor who came to make a presentation (?ref=presentations puts that tile first) */}
    {extras[0]?.id === 'learn' && <QuickRuns surface="start" />}
  </>
  const mineBlock = <>
    <YourTiles tiles={tiles} icons={icons} busy={Boolean(tileBusy)} error={tileError}
      onBuild={tile => buildTile(tile)} onRebuild={tile => buildTile(tile, { fresh: true })} onRename={renameTile} onRemove={removeTile} />
    {!tiles.length && tileError && <Typography role="alert" sx={{ color: 'error.main', mb: space.group }}>{tileError}</Typography>}
    {/* a guest's build refused (today's free build used, or the network's): the way on is saving their work as a free
        account. /signup turns this same guest into the account (their tiles and slates stay theirs) and, with to=start,
        comes back here once saved, where the tile builds from the signed-in allowance (login-return.mjs). The
        registration dialog is not mounted on /new (client/main.jsx renders it outside Main), so a link, not the dialog. */}
    {tileError && tileErrorCode === 'guest' && <Box sx={{ mb: space.group }}><Button size="small" variant="contained" disableElevation component={RouterLink} to="/signup?to=start" data-start-save-account="" sx={{ textTransform: 'none' }}>Save your work</Button></Box>}
    <ForYou variant="start" />
  </>
  if (designHere()) {
    const live = { onOpen: () => startEmpty('/new?empty=1'), sx: { card: rowCardSx, icon: iconBox, title: cardTitle, line: cardLine } }
    const act = {
      say: (words, make) => sayWords(words, make),
      both: oneDoor ? (words, make) => create({ text: words, make, via: 'talk' }) : null,
      board: row => create({ ...tileAnswer(row.id), via: 'card', make: row.id }),
      hand,
      // (what is typed next goes in the slate's own message box; on a phone that would only bring the keyboard up over it)
      empty: () => { if (!phone) setMake({ make: null, text: '', box: true, via: 'page', at: Date.now() }); startEmpty('/new?empty=1') },
      design: ({ name, make, text: words, picture }) => create({ starter: name, make, text: words.trim() || null, via: 'card', picture }),
    }
    const top = <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: space.tight, mb: { xs: space.tight, md: space.group }, height: 48, [PHONE_TAP]: { height: PHONE_TAP_MIN } }}>
      {/* (the row is as high as the served page has it, with a member's buttons and without: new-shell.mjs tapTop) */}
      {mark}{signIn}
      {member && <Button component={RouterLink} to="/" sx={{ minHeight: 48, px: 2, borderRadius: 6, fontWeight: 600, color: 'text.secondary', '&:focus-visible': ring }}>My slates</Button>}
      {member && <React.Suspense fallback={<Box aria-hidden="true" data-start-account-spot="" sx={accountSpot} />}><StartAccountMenu /></React.Suspense>}
    </Box>
    return <Box component="main" sx={page}>
      <Box sx={column}>
        <React.Suspense fallback={<Box sx={{ minHeight: '80svh' }} />}>
          <DoorPage search={`?${params.toString()}`} text={text} setText={setText} focusWords={text !== '' && !back} back={back} onLeave={keepDoor} shell={doors && !fromLink} own={doors ? own : null} said={said} onTaken={() => { taken.current = true }} returning={returning} member={member} welcome={welcome?.name ?? null}
            top={top} mine={mineBlock} act={act} onTalk={oneDoor ? null : openTalk} onImport={member ? () => setImportOpen(true) : null} live={live} />
        </React.Suspense>
        {importOpen && <React.Suspense fallback={null}><ImportDiagramDialog open onClose={() => setImportOpen(false)} /></React.Suspense>}
      </Box>
    </Box>
  }
  const jobsBlock = <>
    <Box component="section" aria-labelledby={legendId} data-start-jobs="" sx={{ mb: jobsFirst ? space.section : 0 }}>
      <Typography id={legendId} component="h2" sx={{ ...sectionHeading, mb: space.text }}>{tiles.length ? 'Or start from a job' : 'Start from a job'}</Typography>
      <Box role="group" aria-labelledby={legendId} sx={{ display: 'grid', gap: { xs: space.tight, sm: space.text },
        gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } }}>
        {JOBS.map((job, index) => {
          const Icon = icons[job.id]
          return <ButtonBase key={job.id} data-first-job={job.id} ref={node => { cards.current[index] = node }} tabIndex={index === active ? 0 : -1}
            onFocus={() => setActive(index)} onKeyDown={event => roveCards(event, cards.current, index, setActive)} onClick={() => pick(job)}
            aria-label={job.title + '. ' + job.line}
            sx={cardSx}>
            <Box aria-hidden="true" sx={iconBox}><Icon /></Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography component="span" sx={cardTitle}>{job.title}</Typography>
              <Typography component="span" sx={cardLine}>{job.line}</Typography>
            </Box>
          </ButtonBase>
        })}
      </Box>
    </Box>
  </>
  return <Box component="main" sx={page}>
    <Box sx={column}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: space.tight, mb: { xs: space.tight, md: space.group }, minHeight: 48, [PHONE_TAP]: { minHeight: PHONE_TAP_MIN } }}>
        {mark}
        {returning && <Button variant="text" onClick={() => startEmpty('/new?empty=1')} data-start-empty-top=""
          sx={{ minHeight: 48, px: 2, borderRadius: 6, textTransform: 'none', fontWeight: 600, color: 'text.secondary', '&:focus-visible': ring }}>Start with an empty slate</Button>}
        {/* (on a phone it stands with the other ways to start: the row has the mark and Sign in, as the served page's) */}
        {!(phone && signsIn) && skipButton}
        {signIn}
        {member && <React.Suspense fallback={<Box aria-hidden="true" data-start-account-spot="" sx={accountSpot} />}><StartAccountMenu /></React.Suspense>}
      </Box>
      <Typography component="h1" variant="h2"
        sx={{ fontWeight: 800, letterSpacing: '-.035em', lineHeight: 1.05, fontSize: { xs: 34, sm: 48, md: 60 } }}>{returning ? 'What should this slate do?' : 'What should your first slate do?'}</Typography>
      <Typography sx={{ color: 'text.secondary', fontSize: { xs: 17, sm: 20 }, mt: space.text, maxWidth: 640 }}>
        {returning ? 'Say what you need, or pick a job below.' : welcome ? welcomeLine(welcome.name) : 'Say what you need, or pick a job below. No account needed.'}
      </Typography>

      <Box component="form" onSubmit={submitText} sx={{ display: 'flex', gap: space.tight, alignItems: 'flex-end', mt: space.section, mb: space.block, flexWrap: { xs: 'wrap', sm: 'nowrap' } }}>
        <TextField id={textId} label="Tell Slatebox what you need" inputRef={box} value={text} autoFocus={fromLink} onChange={event => setText(event.target.value)} fullWidth multiline maxRows={4}
          placeholder="e.g. Plan a launch for day 20: Design 4 days, Build 8 days after Design, QA 3 days after Build"
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submitText(event) }}
          slotProps={{ htmlInput: { enterKeyHint: 'go', 'aria-invalid': long ? true : undefined, 'aria-describedby': long ? textId + '-long' : undefined, 'data-first-text': '', ...(oneDoor && { 'data-start-talk': '' }) } }}
          sx={{ '& .MuiInputBase-root': { minHeight: 56, borderRadius: 3 } }} />
        <Button type="submit" variant="contained" disableElevation disabled={!text.trim() || Boolean(long)}
          sx={{ minHeight: 56, px: 3, borderRadius: 7, textTransform: 'none', fontWeight: 700, fontSize: 16, flex: 'none', width: { xs: '100%', sm: 'auto' }, '&:focus-visible': ring }}>Make it</Button>
      </Box>
      <Box sx={{ mt: long ? -space.block : 0, mb: long ? space.block : 0 }}><TooLong id={textId + '-long'} line={long} /></Box>

      {/* phone: the jobs right under their own words, as the served page draws them (startOrder); else the two tiles first */}
      {jobsFirst ? <>{mineBlock}{jobsBlock}{extrasBlock}{quickBlock}</> : <>{extrasBlock}{quickBlock}{mineBlock}{jobsBlock}</>}

      {/* More ways to start: where Slatebox Live runs and can listen or offer its free try, "Turn a call into a slate"
          (enterprise code; nothing elsewhere), then the empty slate, all boards and an import (fun P2-1: Live folded here) */}
      <Typography id={moreId} component="h2" sx={{ ...sectionHeading, mt: space.section, mb: space.text }}>More ways to start</Typography>
      <EnterpriseSlot name="start.live" onOpen={() => startEmpty('/new?empty=1')} sx={{ card: rowCardSx, icon: iconBox, title: cardTitle, line: cardLine }} />
      <Box component="nav" aria-labelledby={moreId} sx={{ display: 'flex', flexWrap: 'wrap', gap: space.block, mt: space.text }}>
        <Button variant="text" onClick={() => startEmpty('/new?empty=1')} sx={{ minHeight: 48, textTransform: 'none', color: 'text.secondary', '&:focus-visible': ring }}>Start with an empty slate</Button>
        <Button variant="text" onClick={() => startEmpty('/new?empty=1&library=1')} sx={{ minHeight: 48, textTransform: 'none', color: 'text.secondary', '&:focus-visible': ring }}>Browse all boards</Button>
        {phone && signsIn && skipButton}
        {/* A diagram from draw.io, Visio, Lucidchart, Miro and more, as a new slate (an account's own: a guest saves first). */}
        {member && <Button variant="text" data-start-import="" onClick={() => setImportOpen(true)} sx={{ minHeight: 48, textTransform: 'none', color: 'text.secondary', '&:focus-visible': ring }}>Import a diagram</Button>}
      </Box>
      {importOpen && <React.Suspense fallback={null}><ImportDiagramDialog open onClose={() => setImportOpen(false)} /></React.Suspense>}
    </Box>
  </Box>
}

// Swap, on a drawing of a page: what was there before beside what it could be, at the same size, and on the page itself as soon as
// one is chosen. Ours are there at once, a photo of theirs, or three drawn by the agent for their words; nothing starts by
// itself, and nothing changes until "Use this one". The bar (ThingBar.jsx) puts it in a panel at the drawing, or in a sheet on
// a phone. What each press does is swapState.mjs. A chunk of its own, loaded with the first press.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import CloseIcon from '@mui/icons-material/Close'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import { SlateOperations } from 'slateboxjs'
import { paintedSvg } from 'slateboxjs/art'
import { sanitizeArtwork } from 'slateboxjs/operations'
import { useBottomTurn } from '../../../api/client/bottom-popups.mjs'
import executeSlateOperations from '../../../api/client/executeSlateOperations'
import { designDrawingOf } from '../../../api/common/design-art/brief.mjs'
import { placeArt } from '../../../api/common/design-art/plan.mjs'
import { afterOps } from '../../../api/common/design/shown.mjs'
import { SWAP_ABOUT, SWAP_SAYS, SWAP_TAKES, SWAP_WORDS, swapSaid, swapWaiting, thingLabel, titleOf } from '../../../api/common/design/swap.mjs'
import { isGuestRefusal } from '../../../api/common/guest-save.mjs'
import { isAgentLimitRefusal } from '../../../api/billing/next-step.mjs'
import { plainColor } from '../../../api/common/svg-values.mjs'
import { lazyQuiet as lazy } from '../../common/guarded'
import { roomBeside } from '../../common/besideView.mjs'
import { inPlace } from '../../common/inPlace.mjs'
import { drawingUrl } from '../shapes/DrawingImage'
import { askForPhotos } from '../photos/photoBus'
import { createSwap } from './swapState.mjs'
import { tellChat } from './tellChat.mjs'
import './swap.css'

const PayNotice = lazy(() => import('../PayNotice')), GuestSaveTurn = lazy(() => import('../GuestSaveTurn'))
PayNotice.what = 'Ways to go on'
GuestSaveTurn.what = 'Save your work'

// what was drawn for a drawing, while the page is open: closed without a choice, they are there when Swap is pressed again
const before = new Map()

const drawnOf = (options) => {
  const found = options && designDrawingOf(options)
  return found && { candidateId: 'now', title: titleOf(options), svg: found.svg, tokens: found.tokens, fit: options.artwork.fit, align: options.artwork.align, width: options.width, height: options.height }
}
const checked = (list) => (list ?? []).filter((one) => sanitizeArtwork(one.svg).ok)

/** An Undo draws the slate anew with nothing selected, and this panel goes with the selection: the drawing is selected again, and with `keys` the keyboard is at its Swap button. */
async function backAt(v2, id, keys) {
  await v2.undoRedo?.whenRestored?.()
  const node = v2.getNode?.(id)
  if (!node || v2.getSelectedNodes?.().length) return
  v2.selectNodes?.([node])
  for (let i = 0; keys && i < 30; i += 1) {
    await new Promise((resolve) => { requestAnimationFrame(resolve) })
    const button = document.querySelector('[data-thing-swap]'), at = document.activeElement
    if (at && at !== document.body) return
    if (button?.checkVisibility?.({ visibilityProperty: true }) ?? button) { button.focus({ preventScroll: true }); return }
  }
}

/** One drawing on the page's own color, as the page shows it. */
function Pic({ art, paper }) {
  const painted = React.useMemo(() => paintedSvg(art.svg, art.tokens) ?? art.svg, [art.svg, art.tokens])
  return <span className="sb-swap-pic" style={{ background: plainColor(paper, '#ffffff') }}><img src={drawingUrl(painted)} alt="" draggable={false} data-fit={art.fit === 'slice' ? 'slice' : 'meet'} /></span>
}

/**
 * slate; note: the drawing's own options; paper: its page's color; sheet: in a phone's sheet, which has the title and the X;
 * asked: { words, nonce } when it was asked for in words: then the three are started; canDraw: whether the agent is here.
 */
export default function SwapPanel({ slate, note, paper, sheet = false, asked = null, canDraw = true, onClose }) {
  const v2 = slate?.v2 ?? slate, id = note.id, shareId = slate?.shareId ?? slate?.options?.shareId
  const swap = React.useRef(null), root = React.useRef(null), use = React.useRef(null), within = React.useRef(false)
  const [state, setState] = React.useState(null)
  useBottomTurn('inHand')
  React.useEffect(() => {
    const over = inPlace(v2), notes = () => v2.getAllNodes().filter((node) => !String(node.options.id).startsWith('preview-')).map((node) => ({ options: node.options }))
    const here = () => v2.getNode?.(id)?.options
    const planOf = (art) => placeArt(notes(), art, { noteId: id, words: false }).plan
    let mark = null
    // (the same slate is the same words, whatever is only shown)
    const looks = () => JSON.stringify(notes())
    const machine = createSwap({
      old: () => drawnOf(here()),
      ours: async () => checked(await Meteor.callAsync('designSwap.ours', shareId, id)),
      start: (words) => Meteor.callAsync('designSwap.start', shareId, id, words),
      progress: async (run, seen) => Meteor.callAsync('designSwap.progress', run, seen),
      stop: (run) => Meteor.callAsync('designSwap.stop', run),
      show: (art) => over.show(art && here() ? afterOps(notes().filter(({ options }) => options.id === id || options.page), planOf(art).operations).find(({ options }) => options.id === id)?.options ?? null : null),
      async use(art, line) {
        if (!drawnOf(here())) throw new Meteor.Error('gone')
        const plan = { ...planOf(art), message: line }
        await SlateOperations.designReady?.(plan)
        await executeSlateOperations({ slate, plan, userMessage: line, as: 'own' })
        await new Promise((resolve) => { setTimeout(resolve, 250) })
        mark = looks()
        if (art.candidateId) Meteor.callAsync('designDrawings.keep', art.candidateId).catch(() => null)
      },
      undo() {
        if (mark !== looks()) return false
        const keys = within.current
        v2.undo?.()
        backAt(v2, id, keys)
        return true
      },
      tell: (line) => tellChat({ shareId, userId: Meteor.userId(), line }),
    }, { change: setState, kept: before.get(id) })
    swap.current = machine
    setState(machine.state())
    machine.open()
    return () => { before.set(id, machine.leave()); machine.close(); over.end() }
  }, [v2, id, shareId])
  // (the bar is drawn anew when anybody changes its note)
  const there = JSON.stringify(drawnOf(note) ?? null)
  React.useEffect(() => { swap.current?.changed() }, [there])
  // What had the keyboard may go with a press (Cancel, Undo, the line for the words): it stays in the panel, or the next Escape
  // would be the canvas's and take the selection.
  React.useEffect(() => {
    const stay = () => { const at = document.activeElement; if (within.current && (!at || at === document.body)) root.current?.querySelector('[data-swap-done], [data-swap-side][aria-checked="true"]:enabled')?.focus({ preventScroll: true }) }
    stay()
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(stay) }) // (a button switched off loses it only when the page is drawn next)
    return () => cancelAnimationFrame(frame)
  })
  // asked for in words: it was said, so it starts
  React.useEffect(() => { if (asked?.nonce && canDraw && swap.current) swap.current.draw(asked.words ?? '') }, [asked?.nonce])
  const picked = state?.picked, done = state?.done, ready = Boolean(state?.old)
  // once there is something to press: the keyboard comes in from the bar (a sheet has it at its X already), and the drawing out
  // from under the panel
  React.useLayoutEffect(() => {
    if (!ready || sheet) return undefined
    const at = document.activeElement
    if (!at || at === document.body || at.closest?.('.sb-style-bar')) root.current?.querySelector('[data-swap-side="now"]')?.focus({ preventScroll: true })
    return roomBeside(v2, v2.getNode?.(id)?.options, root.current?.closest('.sb-pop')?.offsetWidth)
  }, [ready, sheet, v2, id])
  // "Use this one" is what comes next, for the keyboard too
  React.useEffect(() => { if (done) use.current?.focus({ preventScroll: true }) }, [Boolean(done)]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!state?.old) return <p className="sb-page-words" ref={root} role="status">{state ? SWAP_SAYS.gone : 'Opening…'}</p>
  const { old, ours, drawn, run, words, looking, problem, note: line, busy } = state, me = swap.current
  const names = { now: thingLabel(old.title), new: picked ? thingLabel(picked.title) : null }
  const waiting = run && swapWaiting({ words: run.words, old: old.title, here: run.here })
  const side = (at, art, label, on, hint) => <button type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} className="sb-swap-side" data-swap-side={at} data-autofocus={at === 'now' ? '' : undefined} disabled={Boolean(busy || done)}
    onClick={() => me.look(at)}>
    <Pic art={art} paper={paper} />
    <span className="sb-swap-cap"><b>{label}</b><i>{on ? 'On the page' : hint}</i><span>{names[at]}</span></span>
  </button>
  const arrows = (event) => {
    const to = { ArrowLeft: 'now', ArrowUp: 'now', ArrowRight: 'new', ArrowDown: 'new' }[event.key]
    if (!to || !picked || done) return
    event.preventDefault(); event.stopPropagation(); me.look(to)
    root.current?.querySelector(`[data-swap-side="${to}"]`)?.focus({ preventScroll: true })
  }
  const row = (title, list, empty = 0) => (list.length + empty > 0) && <section aria-label={title}>
    <h3 className="sb-swap-h">{title}</h3>
    <div className="sb-swap-row">
      {list.map((art) => { const key = art.candidateId ?? art.id; return <button key={key} type="button" className="sb-swap-tile" aria-pressed={picked === art} aria-label={thingLabel(art.title)} title={thingLabel(art.title)} data-swap-choice={key} disabled={Boolean(busy)} onClick={() => me.choose(key)}><Pic art={art} paper={paper} /></button> })}
      {Array.from({ length: empty }, (_, i) => <span key={`wait-${i}`} className="sb-swap-tile sb-swap-empty" aria-hidden />)}
    </div>
  </section>
  const photo = () => {
    askForPhotos({ noteId: id, done: () => tellChat({ shareId, userId: Meteor.userId(), line: swapSaid(old.title, null, { photo: true }) }) })
    onClose()
  }
  const title = done ? done.line : 'Swap the drawing'
  return <div ref={root} className="sb-swap" data-swap-panel={done ? 'done' : run ? 'drawing' : picked ? 'choice' : 'open'} data-sheet={sheet ? '' : undefined}
    onFocus={() => { within.current = true }} onBlur={() => { within.current = false }}>
    {(!sheet || done) && <div className="sb-swap-head"><h2 data-swap-title="">{title}</h2>
      {!sheet && <button type="button" className="sb-swap-x" aria-label="Close" onClick={onClose}><CloseIcon aria-hidden /></button>}</div>}
    <div className="sb-swap-two" role="radiogroup" aria-label="What the page shows" onKeyDown={arrows}>
      {side('now', old, 'Before', !done && looking === 'now', done ? '' : 'Press to look back')}
      {picked ? side('new', picked, done ? 'Now' : 'New', Boolean(done) || looking === 'new', 'Press to see it')
        : <div className="sb-swap-side sb-swap-none"><span className="sb-swap-pic">{run ? 'It is being drawn.' : SWAP_SAYS.empty}</span><span className="sb-swap-cap"><b>New</b><span>Nothing chosen yet</span></span></div>}
    </div>
    <p className="sb-visually-hidden" role="status">{picked && !done ? `${looking === 'new' ? names.new : names.now} is on the page now.` : done ? done.line : ''}</p>
    {done ? <div className="sb-swap-foot"><button type="button" className="sb-swap-btn" data-swap-undo="" disabled={Boolean(busy)} onClick={() => me.undo()}>Undo</button>
      <button type="button" ref={use} className="sb-swap-btn sb-swap-go" data-swap-done="" onClick={onClose}>Done</button></div>
      : picked && <div className="sb-swap-foot"><button type="button" className="sb-swap-btn" data-swap-keep-old="" disabled={Boolean(busy)} onClick={onClose}>Keep the old one</button>
        <button type="button" className="sb-swap-btn sb-swap-go" data-swap-use="" disabled={Boolean(busy)} onClick={() => me.use()}>Use this one</button></div>}
    {problem && <div className="sb-swap-said" role="alert" data-swap-problem="" key={problem.at}>
      {/* a refusal somebody can do something about carries its own buttons, as in Ask Slatebox */}
      <React.Suspense fallback={<p>{problem.line}</p>}>{isGuestRefusal(problem) ? <GuestSaveTurn reason={problem.line} agentLimit={isAgentLimitRefusal(problem)} />
        : problem.error && problem.details ? <PayNotice refusal={{ error: problem.error, reason: problem.line, details: problem.details }} from="draft" retry={() => me.draw()} inline ownKey /> : <p>{problem.line}</p>}</React.Suspense></div>}
    {line && !problem && <p className="sb-page-words" role="status" data-swap-note="">{line}</p>}
    {!done && <>
      {run && <div className="sb-swap-wait" role="status" data-swap-wait="">
        <svg viewBox="0 0 100 100" aria-hidden="true"><path pathLength="1" d="M50 18 C74 18 82 42 68 58 S34 66 32 46 S44 18 50 18 M26 82 C40 74 60 90 76 80" /></svg>
        <p><b>{waiting.title}</b><span>{waiting.line}</span></p>
        <button type="button" className="sb-swap-btn" data-swap-cancel="" onClick={() => me.cancel()}>Cancel</button>
      </div>}
      {row('Drawn for you', drawn, run?.here ? SWAP_TAKES - run.here : 0)}
      {row('Ready now', ours ?? [])}
      {!run && canDraw && <form className="sb-swap-say" onSubmit={(event) => { event.preventDefault(); me.draw() }}>
        <label className="sb-swap-h" htmlFor="sb-swap-words">{ours?.length || drawn.length ? 'Or say what it should be' : 'Say what it should be'}</label>
        <div><input id="sb-swap-words" value={words} maxLength={SWAP_WORDS} placeholder="a double scoop cone" autoComplete="off" onChange={(event) => me.type(event.target.value)} data-swap-words="" />
          <button type="submit" className="sb-swap-btn" data-swap-draw="">Draw it</button></div>
        <p>The agent draws three. It takes {SWAP_ABOUT}, and you choose.</p>
      </form>}
      {!run && <button type="button" className="sb-swap-btn" data-swap-photo="" onClick={photo}><ImageOutlinedIcon aria-hidden />Use a photo of mine</button>}
    </>}
  </div>
}

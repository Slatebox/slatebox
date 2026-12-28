// The slate in 3D, over the canvas: the engine's view (slateboxjs/solid/view) and what stands beside it. Few controls:
// the size, "Ready to make?", and a card for what is chosen. Fit, the angle and the layers are in the zoom control
// (SolidButton), where 2D's zoom was. Without WebGL2 the slate is a picture the engine draws, with the same cards.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSetAtom } from 'jotai'
import { useTheme } from '@mui/material/styles'
import { mountSolidView } from 'slateboxjs/solid/view'
import { cardOf, layersApart, measured, real, sizeOf, sizeWords } from '../../../api/common/solids/page.mjs'
import { slateOutputOpen } from '../../jotai/atoms'
import { barColors } from '../stylebar/colors.mjs'
import { deleteNotes } from '../stylebar/deleteNotes.mjs'
import { Sheet } from '../stylebar/parts'
import '../stylebar/bar.css'
import './solid.css'
import { carryOut, solidEngine } from './here.mjs'
import { openSession } from './solidSession.mjs'
import { letSecondTapThrough, pressed } from './secondTap.mjs'
import { gridOn, keepGrid } from './gridKept.mjs'
import SolidCard from './SolidCard'
import SolidSize, { SizeSheet } from './SolidSize'
import SolidCheck from './SolidCheck'
import SolidViews from './SolidViews'
import SolidPicture from './SolidPicture'
import SolidSuggestions from './SolidSuggestions'
import SolidOffer from './SolidOffer'
import SolidNothing from './SolidNothing'

const PLAIN_PROBLEM = { slow: '', too_many: 'This is a large slate, so its edges are left out in 3D, and small words show as you come closer.' }

export default function SolidStage({ slate, frame, feed, editable, canExport, copyable, phone, leave, setTools, onReady, onClose, onOpenNote }) {
  const stage = useRef(null)
  const host = useRef(null)
  const session = useRef(null)
  const [known, setKnown] = useState(null)
  const [settled, setSettled] = useState(false)
  const [picture, setPicture] = useState(false)
  const [said, setSaid] = useState('')
  const [open, setOpen] = useState(null) // 'size' | 'check'
  const [angle, setAngle] = useState('corner')
  const [apart, setApart] = useState(false)
  const [grid, setGrid] = useState(gridOn)
  const [failed, setFailed] = useState(null)
  const [offer, setOffer] = useState(null) // what an agent suggests (SolidOffer)
  const setOutput = useSetAtom(slateOutputOpen)
  const v2 = slate.v2
  const theme = useTheme()
  const mode = useRef(theme.palette.mode)
  // Set where the style bar sets them, as a reader's page has no style bar and the switch is in the canvas.
  useEffect(() => {
    for (const [name, color] of Object.entries(barColors(theme))) document.documentElement.style.setProperty(name, color)
    // The canvas has taken the mode's colors by the next frame, and 3D takes them from it.
    if (mode.current === theme.palette.mode) return undefined
    mode.current = theme.palette.mode
    const timer = setTimeout(() => session.current?.changed(null), 60)
    return () => clearTimeout(timer)
  }, [theme.palette.mode]) // eslint-disable-line react-hooks/exhaustive-deps
  const calls = useRef({})
  calls.current = { onReady, onClose, onOpenNote }
  const decide = useRef(null)
  const suggest = useCallback((list) => session.current?.setSuggestions(list), [])
  const chosen = ['node', 'nodes'].includes(frame?.kind) ? frame.ids : []

  const close = useCallback(async ({ note = null, still = false } = {}) => {
    setSettled(false)
    await session.current?.leave({ still, note, write: calls.current.onOpenNote })
    calls.current.onClose()
  }, [])

  useEffect(() => {
    const engine = solidEngine()
    // The keyboard is often nowhere on the page (canvasKeys.js hands it back after a press). In 2D a key then is the
    // canvas's; in 3D it is the view's, which is given it before the canvas can act on it.
    const keyed = () => host.current?.querySelector('.sbv:not([style*=hidden])') ?? stage.current
    const nowhere = (event) => {
      const { target } = event
      // (the words of a note that is being opened are 2D's already, while 3D still glides to it)
      if (document.documentElement.dataset.sbSolid !== 'open' || target.closest?.('.sb-inline-editor') || stage.current?.contains(target) || !(target === document.body || (v2.element.contains(target) && !target.closest('.sb-solid-switch')))) return
      event.stopImmediatePropagation()
      if (!keyed()?.dispatchEvent(new KeyboardEvent('keydown', event))) event.preventDefault()
    }
    window.addEventListener('keydown', nowhere, true)
    const arrived = () => {
      setSettled(true)
      calls.current.onReady()
      // The arrows, Escape and Delete are 3D's from here, unless a person is somewhere else on the page.
      if (document.activeElement?.closest('.sb-solid-switch')) keyed()?.focus({ preventScroll: true })
    }
    const hear = {
      onSettled: arrived,
      onSelect: (ids) => { if (ids.length) letSecondTapThrough(stage.current) },
      onKnown: setKnown,
      onArtworkPreview: () => setSaid('Detailed illustrations stay flat on the pages in this 3D preview.'),
      onProblem: (code, error) => {
        if (code === 'no_webgl' || code === 'context_lost') { document.documentElement.dataset.sbSolid = 'open'; setPicture(true); setSaid('This browser shows 3D as a picture, without the words.'); arrived() }
        else if (code === 'load_failed') {
          const failure = { gone: error?.code === 'solid_files_gone', words: error?.code ? error.message : 'Something on this slate could not be worked out in 3D. Undo the last change, or try again.' }
          // Before it opened there is nothing to look at; after, what is there stays, and the change waits for the next one.
          if (document.documentElement.dataset.sbSolid) setSaid(failure.words)
          else { setFailed(failure); calls.current.onReady() }
        }
        else setSaid(PLAIN_PROBLEM[code] ?? '')
      },
      onOpenIn2D: (id) => close({ note: id }),
      onSuggestion: setOffer,
      onRefused: (error) => setSaid(error?.reason || error?.message || 'That could not be changed.'),
    }
    const made = openSession({ host: host.current, slate, mount: mountSolidView, engine, run: carryOut, editable, phone, grid, chosen, hear })
    session.current = made
    leave.current = () => close()
    if (feed) feed.current = { heard: made.heard, changed: made.changed, users: made.setUsers }
    slate.onRunDrawn = () => made.changed(null)
    made.setUsers(v2.collab?.getCollabUsers?.() ?? [])
    return () => { window.removeEventListener('keydown', nowhere, true); if (feed) feed.current = null; delete slate.onRunDrawn; leave.current = null; made.destroy(); session.current = null }
    // One view for the stay; what changes is told to it below.
  }, [slate, editable, phone]) // eslint-disable-line react-hooks/exhaustive-deps

  // A picture has no build of its own to learn from: it is asked for as the slate changes (SolidPicture).
  const key = chosen.join(',')
  useEffect(() => { session.current?.select(chosen) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!said) return undefined; const timer = setTimeout(() => setSaid(''), 7000); return () => clearTimeout(timer) }, [said])
  // A card opened for one thing closes as another takes the place.
  useEffect(() => { if (chosen.length && phone) setOpen(null) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const look = useCallback((name) => { setAngle(name); setApart(false); session.current?.view.view(name) }, [])
  // Offered only where the layers can be read once apart, and no further than that.
  const far = useMemo(() => layersApart(known), [known]), layers = far > 0
  const spread = useCallback((on) => { setApart(on); session.current?.view.setLayers({ spread: on ? far : 0 }) }, [far])
  const lines = useCallback((on) => { setGrid(on); keepGrid(on); session.current?.view.setGrid(on) }, [])
  useEffect(() => { if (apart) spread(layers) }, [far]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setTools(<SolidViews phone={phone} angle={angle} onAngle={look} layers={layers && !picture} apart={apart} onApart={spread} onFit={picture ? null : () => session.current?.view.fit()} grid={grid} onGrid={picture ? null : lines} />)
  }, [phone, angle, apart, layers, picture, grid, look, spread, lines, setTools])

  // Escape closes the card, then lets go of what is chosen, then goes back to 2D.
  const keys = (event) => {
    if (event.defaultPrevented || event.target.closest('input, select, textarea')) return
    if (event.key === 'Escape') { event.preventDefault(); if (open) setOpen(null); else if (chosen.length) { session.current?.choose([]); session.current?.select([]) } else close() }
    if ((event.key === 'Delete' || event.key === 'Backspace') && !event.target.closest('button') && editable && !phone && chosen.length) { event.preventDefault(); deleteNotes(slate, chosen.map((id) => v2.getNode(id)).filter(Boolean)) }
  }

  const notes = chosen.filter((id) => !session.current?.hides(id)).map((id) => v2.getNode(id)?.options).filter(Boolean)
  const card = cardOf(notes, known)
  // The size said is that of the slate on screen: a suggestion's while it is shown as it would be kept.
  const seen = offer?.shown && offer.size ? offer : null
  const size = seen?.size ?? sizeOf(known)
  const space = known?.space ?? { mmPerUnit: null, unit: 'mm' }
  const said3d = size && (real(seen?.space ?? space) ? sizeWords(size.x, size.y, size.z, seen?.space ?? space) : 'No real size yet')
  /** The size and the check are about the slate as it is, so a suggestion steps aside for them. */
  const openCard = (name) => { if (open !== name) session.current?.showSuggestion(false); setOpen(open === name ? null : name) }
  const stored = settled ? session.current?.slate() : null
  const about = settled && open === 'size' ? measured((v2.nodes?.allNodes ?? []).map((node) => node.options).filter(({ id }) => !session.current?.hides(id)), chosen, known) : null
  const edit = (plan) => session.current?.edit(plan)
  const showNotes = (ids) => { const here = ids.filter((id) => v2.getNode(id)); if (!here.length) return; session.current?.choose(here); session.current?.select(here); session.current?.view.fit(); if (phone) setOpen(null) }

  const group = (on) => {
    const nodes = chosen.map((id) => v2.getNode(id)).filter(Boolean)
    try { if (on) slate.groupNodes(nodes); else slate.ungroupNodes(nodes) } catch (error) { setSaid(error?.reason || error?.message || 'That could not be changed.') }
    session.current?.changed(null)
  }
  const answer = (what) => session.current?.answer(what, (id, list) => decide.current(id, what, list)).catch((error) => setSaid(error?.reason || 'That did not work. Try again.'))

  const cardView = card && settled && <SolidCard card={card} space={space} editable={editable && !card.locked} phone={phone} onPlan={edit}
    onHold={(ids, change) => session.current?.hold(ids, change)} onGroup={group} />
  const Size = phone ? SizeSheet : SolidSize
  const sizeView = open === 'size' && about && <Size key={about.id} note={about} space={space} slate={stored} onPlan={edit} onDone={() => setOpen(null)} onClose={() => setOpen(null)} />
  const checkView = open === 'check' && <SolidCheck engine={solidEngine()} slate={() => session.current?.slate()} known={known} editable={editable} canExport={canExport} copyable={copyable}
    onShow={showNotes} onPlan={edit} onSize={() => setOpen('size')} onDownload={() => { setOpen(null); setOutput('solids') }} />

  // On a phone the card lies over the foot of the slate: the chosen note comes up from under it, or what is chosen for
  // it on the card could not be seen. (Held sideways it takes most of the height, and there is no room above it to move to.)
  const footed = Boolean(settled && phone && !open && cardView)
  useEffect(() => {
    const view = session.current?.view, foot = footed && stage.current?.querySelector(':scope > .sb-solid-foot')
    if (!foot || !view?.setCover || typeof ResizeObserver === 'undefined') return undefined
    const tell = () => { const over = stage.current?.getBoundingClientRect(), at = foot.getBoundingClientRect(); view.setCover(over && at.top - over.top > over.height * 0.3 ? Math.round(over.bottom - at.top) : 0) }
    const seen = new ResizeObserver(tell)
    seen.observe(foot)
    return () => { seen.disconnect(); view.setCover(0) }
  }, [footed, key])

  return (
    <div className="sb-solid-stage" ref={stage} tabIndex={-1} data-settled={settled ? '' : undefined} data-phone={phone ? '' : undefined} data-card={settled && cardView && !open ? '' : undefined} onKeyDown={keys} onPointerDownCapture={(event) => pressed(event.currentTarget, event)}>
      <div ref={host} className="sb-solid-host" />
      {slate.shareId && settled && !picture && <SolidSuggestions shareId={slate.shareId} onList={suggest} decide={decide} />}
      {picture && <SolidPicture engine={solidEngine()} slate={() => session.current?.slate()} shown={() => session.current?.onScreen()} view={angle} known={known} onKnown={setKnown} chosen={chosen}
        onChoose={(ids) => session.current?.choose(ids)} tick={known} session={session} />}
      {settled && !failed && (
        <div className="sb-solid-top" role="toolbar" aria-label="Size and making">
          {size && <button type="button" className="sb-solid-chip" data-unset={real(seen?.space ?? space) ? undefined : ''} aria-expanded={open === 'size'} disabled={!editable}
            onClick={() => openCard('size')}>{said3d}</button>}
          {size && <button type="button" className="sb-solid-chip sb-solid-make" aria-expanded={open === 'check'} onClick={() => openCard('check')}>Ready to make?</button>}
        </div>
      )}
      {settled && !phone && (sizeView || checkView) && <div className="sb-solid-pop" role="dialog" aria-label={open === 'size' ? 'Real size' : 'Ready to make?'}>{sizeView || checkView}</div>}
      {settled && !phone && cardView && <div className="sb-solid-side-card">{cardView}</div>}
      {settled && phone && (sizeView || (checkView && <Sheet title="Ready to make?" onClose={() => setOpen(null)}>{checkView}</Sheet>))}
      {settled && phone && !open && cardView && <div className="sb-solid-foot">{cardView}</div>}
      {settled && !failed && offer && !(phone && (open || cardView)) && <SolidOffer offer={offer} editable={editable} onAnswer={answer} onShow={(on) => { setOpen(null); session.current?.showSuggestion(on) }} />}
      {settled && known && !offer && !failed && <SolidNothing slate={slate} known={known} aside={Boolean(said || cardView || open)} over={picture} onLeave={() => close()} />}
      {failed && (
        <div className="sb-solid-empty" role="alert">
          <h2>3D did not open</h2>
          <p>{failed.words}</p>
          <div className="sb-solid-row"><button type="button" className="sb-quiet" onClick={() => close({ still: true })}>Stay in 2D</button>{failed.gone && <button type="button" className="sb-primary" onClick={() => window.location.reload()}>Reload</button>}</div>
        </div>
      )}
      {said && <div className="sb-solid-note" data-over={picture ? '' : undefined} role="status">{said}</div>}
    </div>
  )
}

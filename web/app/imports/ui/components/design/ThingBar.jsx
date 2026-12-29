// The bar over one photo or one drawing on a page: Crop, Cut out (where it is set up, design/parts.mjs) and Swap, or Colors and Swap, then More and Ask. Each press is a row of
// the design table (api/common/design/table.mjs), done by the same call a sentence ends in, one step to undo. "All the tools"
// in More is the note's own bar (fallback), which every other note has.
import React from 'react'
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import ContentCutIcon from '@mui/icons-material/ContentCut'
import CropIcon from '@mui/icons-material/Crop'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined'
import SwapHorizIcon from '@mui/icons-material/SwapHoriz'
import { BarButton, Pop, Sheet, useRoving } from '../stylebar/parts'
import { drawingsHere } from '../../../api/common/design/parts.mjs'
import { lazyQuiet as lazy } from '../../common/guarded'
import { act, colorWord } from '../../../api/common/design/act.mjs'
import { escapeTakesBack, shapeTakenBack, shapedFrom, shapeOn, theirsKept } from '../../../api/common/design/photo-shapes.mjs'
import { plainColor } from '../../../api/common/svg-values.mjs'
import { colorsOf } from '../../../api/common/design/palettes.mjs'
import { designDrawingOf } from '../../../api/common/design-art/brief.mjs'
import { boxOf, readPages, readSelected } from '../../../api/common/design/pages.mjs'
import executeSlateOperations from '../../../api/client/executeSlateOperations'
import { nextStep, standing } from '../../../api/client/photoSteps.mjs'
import { notesNow, tryOn } from '../../../api/client/tryOn.mjs'
import ColorInput from '../../common/ColorInput'
import { useReleaseHold } from '../../../api/client/release-hold.mjs'
import { askForPhotos } from '../photos/photoBus'
import { canCutOut } from '../../../api/common/design/cutout.mjs'
import { cutOutHere } from '../../../api/common/design/parts.mjs'
import { plainError } from '../../../api/common/plain-error.mjs'
import { openCutOut } from './cutout/cutoutBus.mjs'
import { deleteNotes } from '../stylebar/deleteNotes.mjs'
import { SWAP_EVENT, swapAsked } from './swapBus'
import './page-bar.css'

const SwapPanel = lazy(() => import('./SwapPanel'))
SwapPanel.what = 'Swap'
const cropParts = () => import('./PhotoShapes')
const CropBar = lazy(cropParts)
const ShapeRow = lazy(() => cropParts().then(({ ShapeRow: row }) => ({ default: row })))
CropBar.what = ShapeRow.what = 'Crop'

// What was before a slate's crop, kept beside the bar: while a phone's view moves the bar is taken down, and comes back to a crop
// that is still open. was: the photo as it was when its crop was opened; changing: another shape is being put on, so the crop
// closes and opens again; last: what the last shape was made from (photo-shapes.mjs shapedFrom); gave: the photo right after the last
// shape put on in this crop, null while none was (what Cancel and Escape may take back: photo-shapes.mjs shapeTakenBack).
const crops = new WeakMap()
const cropOf = (v2) => { if (!crops.has(v2)) crops.set(v2, { was: null, gave: null, changing: false, last: null }); return crops.get(v2) }

const reason = (error) => plainError(error, 'That did not work. Try again.')

export default function ThingBar({ slate, nodes, mode, layer, barRef, noteRect, phoneSheet, setPhoneSheet, onAsk, canAsk, onReady, fallback = null }) {
  const v2 = slate?.v2 ?? slate
  const [open, setOpen] = React.useState(null)
  const [all, setAll] = React.useState(null) // the note whose own bar was asked for
  const [said, setSaid] = React.useState('')
  const [problem, setProblem] = React.useState('')
  const [crop, setCrop] = React.useState(null) // the engine's crop, while one is open
  const [look, setLook] = React.useState(null) // how close, how far turned, mirrored: shown until the crop is over
  const anchors = React.useRef({})
  const [asked, setAsked] = React.useState(null) // what the drawing should be, said in Ask Slatebox
  const stored = (v2?.getAllNodes?.() ?? []).map((node) => ({ options: standing(node) }))
  const pages = readPages(stored), picked = readSelected(stored, nodes.map((node) => node.options?.id ?? node.id), pages)
  const id = picked?.notes?.[0]?.id, phone = mode === 'phone'
  const fits = picked?.page && ['photo', 'drawing'].includes(picked.kind) && picked.notes.length === 1 && !picked.notes[0].isLocked && all !== id
  React.useLayoutEffect(() => { onReady?.() }, [fits, Boolean(look)]) // eslint-disable-line react-hooks/exhaustive-deps
  useRoving(barRef, [mode, id, fits, Boolean(look)])
  React.useEffect(() => { setOpen(null); setSaid(''); setProblem('') }, [id])
  useReleaseHold(crop) // (it is the slate's only at Done)
  // the engine says when a crop opens and ends, by a double-click as much as by this bar
  React.useEffect(() => {
    const events = v2?.options?.events
    if (!events) return undefined
    const was = events.onPictureCrop, held = cropOf(v2)
    let stop = null, gone = false, told = false
    const follow = (session) => {
      stop?.(); stop = null
      if (session) {
        // (whatever ends the crop, Done, Enter or a press beside it, what it keeps is a step of its own)
        nextStep(v2)
        const see = () => setLook({ zoom: session.zoom(), turn: session.crop().rotate ?? 0, mirrored: Boolean(session.crop().flipX) })
        stop = session.onChange(see); see()
        if (held.was?.id !== session.id) { held.was = JSON.parse(JSON.stringify(standing(v2.getNode(session.id)) ?? null)); held.gave = null }
        held.changing = false
      } else if (!held.changing) { setLook(null); held.was = null; held.gave = null }
      setCrop(session)
    }
    events.onPictureCrop = (session) => { was?.(session); told = true; if (!held.changing) { held.was = null; held.gave = null } follow(session) }
    // one that was open before this bar was here
    import('slateboxjs/design/content').then(({ cropSession }) => { if (!gone && !told) follow(cropSession(v2)) }, () => {})
    return () => { gone = true; stop?.(); events.onPictureCrop = was }
  }, [v2])
  const swappable = fits && picked.kind === 'drawing'
  React.useEffect(() => {
    if (!swappable) return undefined
    const heard = () => { const one = swapAsked(id); if (one) { setAsked(one); if (phone) setTimeout(() => setPhoneSheet?.('swap')); else setOpen('swap') } } // (after the bar has closed the last selection's sheet)
    heard()
    window.addEventListener(SWAP_EVENT, heard)
    return () => window.removeEventListener(SWAP_EVENT, heard)
  }, [swappable, id, phone]) // eslint-disable-line react-hooks/exhaustive-deps
  // Escape in the crop is Cancel: the engine puts the crop back, and a shape chosen meanwhile goes back with it
  // (from the bar's first moment, ahead of the engine's own listener; a crop opened before the bar came is put back by the engine alone)
  const putBackNow = React.useRef(null)
  React.useEffect(() => {
    if (!v2) return undefined
    const held = cropOf(v2)
    return escapeTakesBack(window, { held: () => held, closed: () => !held.was, putBack: (was, gave) => putBackNow.current?.(was, gave) })
  }, [v2])
  if (!fits) return fallback
  const { kind, page } = picked
  const cuts = kind === 'photo' && cutOutHere() && canCutOut(picked.notes[0])
  const cutOut = () => { if (!openCutOut(id)) setProblem('Choose Edit first, then press Cut out again.') }

  const run = (what, input = {}) => carry(act(what, input, { slate: { nodes: stored }, target: { page: page.id, ids: [id] }, pages }))
  async function carry(out, before) {
    setSaid(out?.say ?? ''); setProblem('')
    if (!out?.ops?.length) { before?.(); return }
    nextStep(slate)
    try { await executeSlateOperations({ slate, plan: { message: out.say, operations: out.ops }, userMessage: out.say, as: 'own', before }); nextStep(slate); onReady?.() } catch (error) { setProblem(reason(error)) }
  }
  // A color of one's own, shown on the drawing while it is picked: always worked out from the drawing as it was, or its
  // shades would be lost on the way through black.
  const pickColor = () => {
    const held = notesNow(slate), sheets = readPages(held), look = tryOn(slate)
    const make = (color) => act('recolorDrawing', { color, said: color }, { slate: { nodes: held }, target: { page: page.id, ids: [id] }, pages: sheets })
    return { ...look, show: (color) => look.plan(make(color)?.ops, held), keep: (color) => (look.open([id]) ? carry(make(color), look.back) : look.leave()) }
  }
  async function startCrop() {
    setOpen(null)
    try {
      const { openCrop } = await import('slateboxjs/design/content')
      if (!openCrop(v2.getNode(id))) { setLook(null); setProblem('That picture cannot be cropped here.') }
    } catch (error) { setLook(null); setProblem(reason(error)) }
  }
  // Each shape is as large as the photo was before the first one, in the crop's bar and in a phone's sheet alike.
  function shaped(what, input, nodes) {
    const held = cropOf(v2), from = shapedFrom(held.last, id, boxOf(picked.notes[0]))
    const out = act(what, { ...input, from }, { slate: { nodes }, target: { page: page.id, ids: [id] }, pages }), now = out?.ops?.[0]?.changes
    if (now) held.last = { id, from, now: boxOf(now) }
    return out
  }
  // A shape is on the slate at once, with the crop as far as it has come, one step to undo; then the crop goes on.
  async function pickShape(what, input) {
    const held = cropOf(v2), part = crop?.crop()
    // (a teammate's move meanwhile is theirs: Cancel will not take it back)
    if (held.was) held.was = theirsKept(held.was, held.gave ?? held.was, standing(v2.getNode(id)))
    const nodes = stored.map((node) => (node.options.id === id && part ? { options: { ...node.options, imageCrop: part } } : node))
    const out = shaped(what, input, nodes)
    if (!crop || !out?.ops?.length) { carry(out); return }
    held.changing = true
    crop.cancel()
    await carry(out)
    if (held.was) held.gave = JSON.parse(JSON.stringify(standing(v2.getNode(id)) ?? null))
    await startCrop()
    // (somebody may have taken the photo away or locked it meanwhile: then no crop opens again)
    setTimeout(() => { if (held.changing) { held.changing = false; held.was = null; setLook(null) } }, 1500)
  }
  /** Cancel puts back what the shapes chosen in this crop changed, and nothing anybody else changed meanwhile (photo-shapes.mjs shapeTakenBack). */
  function cancelCrop() {
    const { was, gave } = cropOf(v2)
    crop.cancel()
    putBack(was, gave)
  }
  putBackNow.current = putBack
  function putBack(was, gave) {
    const changes = shapeTakenBack(was, gave, standing(v2.getNode(id)))
    if (changes) carry({ say: 'The photo is as it was.', ops: [{ kind: 'update_nodes', target: { ids: [id] }, changes }] })
  }
  const close = (refocus) => { const was = open; setOpen(null); if (refocus && was) anchors.current[was]?.focus() }
  const toggle = (key) => (phone ? setPhoneSheet?.(phoneSheet === key ? null : key) : setOpen((was) => (was === key ? null : key)))
  const shut = () => { close(true); setPhoneSheet?.(null) }
  const row = (key, label, press, danger = false) => <button key={key} type="button" className={`sb-row${danger ? ' sb-danger' : ''}`} data-thing-row={key} onClick={() => { shut(); press() }}><span>{label}</span></button>
  const { paper, ink, others } = colorsOf(page)
  const { main, ...tokens } = designDrawingOf(picked.notes[0])?.tokens ?? {}
  const hexes = [...new Set([ink, ...others, paper].filter(Boolean))].slice(0, 8)
  const faint = Number(picked.notes[0].opacity ?? 1) < 1
  const panel = {
    crop: () => <>
      <React.Suspense fallback={<p className="sb-page-words" role="status">Opening…</p>}><ShapeRow named now={shapeOn(picked.notes[0])} onPick={(what, input) => { shut(); carry(shaped(what, input, stored)) }} /></React.Suspense>
      <div className="sb-menu sb-plain-rows" role="group" aria-label="Crop">{[
        row('by-hand', 'Move, straighten or mirror', startCrop), row('closer', 'Closer', () => run('crop', {})), row('wider', 'Wider', () => run('crop', { by: 'wider' })),
      ]}</div>
    </>,
    colors: () => <div className="sb-page-panel sb-thing-colors" data-thing-panel="colors">
      <div className="sb-thing-chips" role="group" aria-label="The page's colors">{hexes.map((hex) => <button key={hex} type="button" className="sb-thing-chip" style={{ background: plainColor(hex) }} aria-label={`Make it ${colorWord(hex)}`} title={hex} onClick={() => run('recolorDrawing', { color: hex, said: colorWord(hex).toLowerCase() })} />)}</div>
      <label className="sb-page-color">Another color<ColorInput key={id} value={main ?? Object.values(tokens)[0] ?? ink} begin={pickColor} data-thing-color="" /></label>
    </div>,
    more: () => <div className="sb-menu sb-plain-rows" role="group" aria-label="More">{[
      ...(cuts && phone ? [row('cut-out', 'Cut out the background', cutOut)] : []),
      ...(kind === 'photo' ? [row('fill', 'Fill the page', () => run('fillPage'))] : []),
      row('copy', 'Duplicate', () => run('copyThing')), row('front', 'Bring to front', () => run('order', { to: 'front' })), row('back', 'Send to back', () => run('order', { to: 'back' })),
      row('fade', faint ? 'Solid' : 'See-through', () => run('fade', faint ? { to: 1 } : {})), row('lock', 'Lock', () => run('lock')),
      ...(canAsk && phone ? [row('ask', 'Ask Slatebox', () => onAsk(nodes))] : []), row('all', 'All the tools', () => setAll(id)),
      ...(phone ? [] : [row('delete', 'Delete', () => deleteNotes(slate, nodes), true)]),
    ]}</div>,
  }
  const TITLES = { crop: 'Crop', colors: 'Colors', more: 'More', swap: 'Swap the drawing' }
  // it opens something and starts nothing: the photos to pick from, or the drawing beside what it could be
  const swap = () => { if (kind === 'photo') askForPhotos({ noteId: id }); else { setAsked(null); toggle('swap') } }
  const swapPanel = (shutIt) => <React.Suspense fallback={<p className="sb-page-words" role="status">Opening…</p>}>
    <SwapPanel slate={slate} note={picked.notes[0]} paper={paper} sheet={phone} asked={asked} canDraw={drawingsHere()} onClose={() => { setAsked(null); shutIt() }} />
  </React.Suspense>
  const lines = <>
    <p className="sb-visually-hidden" role="status" data-thing-said="">{said}</p>
    {problem && <p className="sb-error" role="alert">{problem}</p>}
  </>
  const what = kind === 'photo' ? 'photo' : 'drawing'
  if (look) {
    return <React.Suspense fallback={null}><CropBar crop={crop} look={look} now={shapeOn(picked.notes[0])} mode={mode} barRef={barRef} phoneSheet={phoneSheet} setPhoneSheet={setPhoneSheet} onPick={pickShape} onCancel={cancelCrop} onReady={onReady}>{lines}</CropBar></React.Suspense>
  }
  if (phone) {
    const key = (name, label, icon, press) => <BarButton key={name} label={label} tip={false} className="sb-phone-btn" expanded={phoneSheet === name} onClick={press ?? (() => toggle(name))}>{icon}{label}</BarButton>
    return <>
      <div ref={barRef} className="sb-style-bar" data-mode="phone" role="toolbar" aria-label={`This ${what}`} data-thing-bar={kind}>
        {kind === 'photo' ? key('crop', 'Crop', <CropIcon aria-hidden />) : key('colors', 'Colors', <PaletteOutlinedIcon aria-hidden />)}
        {key('swap', 'Swap', <SwapHorizIcon aria-hidden />, swap)}
        <BarButton label="Delete" tip={false} className="sb-phone-btn sb-danger" onClick={() => deleteNotes(slate, nodes)}><DeleteOutlineIcon aria-hidden />Delete</BarButton>
        {key('more', 'More', <MoreHorizIcon aria-hidden />)}
      </div>
      {lines}
      {panel[phoneSheet] && <Sheet title={TITLES[phoneSheet]} onClose={() => setPhoneSheet?.(null)} id={`sb-sheet-${phoneSheet}`}>{panel[phoneSheet]()}</Sheet>}
      {phoneSheet === 'swap' && kind === 'drawing' && <Sheet title={TITLES.swap} onClose={() => setPhoneSheet?.(null)} id="sb-sheet-swap" style={{ maxHeight: '58vh' }}>{swapPanel(() => setPhoneSheet?.(null))}</Sheet>}
    </>
  }
  const wide = mode === 'full'
  const button = (name, label, content, more = {}) => <BarButton ref={(el) => { anchors.current[name] = el }} label={label} tip={!wide} caret expanded={open === name} controls={`sb-pop-${name}`} onClick={() => toggle(name)} {...more}>{content}</BarButton>
  return <>
    <div ref={barRef} className="sb-style-bar" data-mode={mode} role="toolbar" aria-label={`This ${what}`} data-thing-bar={kind}>
      {kind === 'photo' ? <BarButton label="Crop the photo" tip={!wide} onClick={startCrop} data-thing-crop=""><CropIcon aria-hidden />{wide && 'Crop'}</BarButton>
        : button('colors', 'Colors of the drawing', <><PaletteOutlinedIcon aria-hidden />{wide && 'Colors'}</>)}
      {cuts && <BarButton label="Cut out the photo's background" tip={!wide} onClick={cutOut} data-thing-cut-out=""><ContentCutIcon aria-hidden />{wide && 'Cut out'}</BarButton>}
      {kind === 'photo' ? <BarButton label="Swap the photo for another" tip={!wide} onClick={swap} data-thing-swap=""><SwapHorizIcon aria-hidden />{wide && 'Swap'}</BarButton>
        : button('swap', 'Swap the drawing for another', <><SwapHorizIcon aria-hidden />{wide && 'Swap'}</>, { caret: false, onClick: swap, 'data-thing-swap': '' })}
      {button('more', 'More', <MoreHorizIcon aria-hidden />, { tip: true, caret: false })}
      {canAsk && <><span className="sb-sep" aria-hidden /><BarButton className="sb-ask" tip={!wide} label={`Ask Slatebox about this ${what}`} onClick={() => onAsk(nodes)}><AutoAwesomeIcon aria-hidden style={{ width: 16, height: 16 }} />Ask</BarButton></>}
    </div>
    {lines}
    {['colors', 'more'].map((name) => <Pop key={name} id={`sb-pop-${name}`} open={open === name} onClose={close} anchor={anchors.current[name] ?? anchors.current.more} layer={layer} note={noteRect} label={TITLES[name]}>{open === name && panel[name]()}</Pop>)}
    <Pop id="sb-pop-swap" className="sb-pop-swap" side stay follow room={64} open={open === 'swap' && kind === 'drawing'} onClose={close} anchor={anchors.current.swap} layer={layer} note={noteRect} label={TITLES.swap}>{swapPanel(() => close(true))}</Pop>
  </>
}

import React from 'react'
import { forExport, missingPicturesWords, slatePictures, slatePng } from '../../common/slatePicture.mjs'
import { withoutOriginals } from '../../../api/common/design/cutout-address.mjs'
import { Meteor } from 'meteor/meteor'
import { infographicsHere } from '../../../api/common/infographics/flag.mjs'
import { designHere } from '../../../api/common/design/flag.mjs'
import { drawingsHere } from '../../../api/common/design/parts.mjs'
import held from '../../../api/common/design/held.mjs'
import { Slatebox } from 'slateboxjs'
import { useAtom, useSetAtom } from 'jotai'
import EnterpriseSlot from '../../common/EnterpriseSlot'
import usePlaceItems from '../../common/usePlaceItems'
import FormatAlignLeftIcon from '@mui/icons-material/FormatAlignLeft'
import FormatAlignCenterIcon from '@mui/icons-material/FormatAlignCenter'
import FormatAlignRightIcon from '@mui/icons-material/FormatAlignRight'
import VerticalAlignTopIcon from '@mui/icons-material/VerticalAlignTop'
import VerticalAlignCenterIcon from '@mui/icons-material/VerticalAlignCenter'
import VerticalAlignBottomIcon from '@mui/icons-material/VerticalAlignBottom'
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined'
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined'
import CropSquareIcon from '@mui/icons-material/CropSquare'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import AlignHorizontalLeftIcon from '@mui/icons-material/AlignHorizontalLeft'
import AlignHorizontalCenterIcon from '@mui/icons-material/AlignHorizontalCenter'
import AlignHorizontalRightIcon from '@mui/icons-material/AlignHorizontalRight'
import AlignVerticalTopIcon from '@mui/icons-material/AlignVerticalTop'
import AlignVerticalCenterIcon from '@mui/icons-material/AlignVerticalCenter'
import AlignVerticalBottomIcon from '@mui/icons-material/AlignVerticalBottom'
import ViewWeekOutlinedIcon from '@mui/icons-material/ViewWeekOutlined'
import TableRowsOutlinedIcon from '@mui/icons-material/TableRowsOutlined'
import TextFieldsIcon from '@mui/icons-material/TextFields'
import EditNoteOutlinedIcon from '@mui/icons-material/EditNoteOutlined'
import { PHONE_MORE_TOOLS } from '../../common/phoneView.mjs'
import { PHONE_CONNECT_COPY } from '../../common/phoneConnect.mjs'
// A line from a note (the hollow circle its end handle carries) to a free end (the diamond).
const LineIcon = () => <svg viewBox="0 0 24 24" aria-hidden className="sb-line-icon"><circle cx="6" cy="17" r="3" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M8.5 15 L 15.5 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="3 2.5" /><path d="M18 3.5 L 21.5 7 L 18 10.5 L 14.5 7 Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
const LINE_TIP = 'Draw a line from this note: click a note to connect to it, or anywhere on the canvas to leave the end free. Esc cancels.'
import CONSTANTS from '../../../api/common/constants'
import defaultShapes from '../node/defaultShapes'
import noteOutline from '../node/noteOutline.mjs'
import {
  SIZES, sizeChoice, sizePackage, selectionStyle, barControls, moreRows, panelsStillShown, fillPackages,
  borderChange, borderWidthsFor, textColourPackage, alignPackage, shapePackage, stickyShapePackages, customShapePackage, iconPaint, shapedLook, fontPackage, boldPackage, effectPackage, animationPackage,
  picturePackages, linkPackage, lockPackage, orderPackage, copyStyleOf, pasteStylePackages, recentColoursAfter,
  MIN_SIZE, MAX_SIZE, DEFAULT_SWATCHES,
} from '../../../api/common/note-style.mjs'
import { CREDIT_IN_FILE_LINE, pictureCreditOf, roomForCredit } from '../../../api/common/picture-credit.mjs'
import { askForPhotos } from '../photos/photoBus'
import { waitsForPhoto } from '../../../api/common/design/empty-place.mjs'
import { askNotesClipboard } from '../clipboard/clipboardBus'
import { recentColoursBySlate, copiedNoteStyle, globalMessage, registrationDetails, agentStarterRun, conversationOpen } from '../../jotai/atoms'
import { BarButton, Pop, Sheet, Choices, useRoving, focusInto } from './parts'
import { ColourPanel, CustomColour } from './ColourPanel'
import { MoreRows, Back, FontPanel, EffectsPanel, LinkPanel, OrderPanel } from './MoreMenu'
import { solidsHere } from '../../../api/common/solids/flag.mjs'
import { artOffer } from '../../../api/common/design-art/flag.mjs'
import ShapeMaker, { ShapePreview } from '../shapes/ShapeMaker'
import useOutsideSearch, { slateHere } from './useOutsideSearch'
import { prepareShape } from 'slateboxjs/shapes'
import { SHAPE_PACKS, searchPackShapes } from '../../../api/common/shape-packs.mjs'
import { VENDOR_PACK_INFO } from '../../../api/common/vendor-icons/info.mjs'
import { noteIconCredit } from './iconCredits'
import { deleteNotes } from './deleteNotes.mjs'
import PhoneTextSheet from './PhoneTextSheet'
import { plainColor } from '../../../api/common/svg-values.mjs'
import { lazyInside as lazy } from '../../common/guarded'

// 3D's card (thickness, hole, flat): fetched when its row in More is opened.
const SolidNotePanel = lazy(() => import('../solid/SolidNotePanel'))
SolidNotePanel.what = 'Thickness and holes'
// The picture row: fetched when More opens, so it is there when the row is pressed.
const loadPictures = () => import('./PicturePanel')
const PicturePanel = lazy(loadPictures)
PicturePanel.what = 'Pictures'
// Security properties: fetched when they are opened.
const SecurityPanel = lazy(() => import('./SecurityPanel'))
SecurityPanel.what = 'The security properties'

const ALIGN_X = [
  { key: 'left', name: 'Left', icon: <FormatAlignLeftIcon /> },
  { key: 'middle', name: 'Center', icon: <FormatAlignCenterIcon /> },
  { key: 'right', name: 'Right', icon: <FormatAlignRightIcon /> },
]
const ALIGN_Y = [
  { key: 'top', name: 'Top', icon: <VerticalAlignTopIcon /> },
  { key: 'middle', name: 'Middle', icon: <VerticalAlignCenterIcon /> },
  { key: 'bottom', name: 'Bottom', icon: <VerticalAlignBottomIcon /> },
]

function ShapeIcon({ path }) {
  return <svg viewBox="0 0 24 24" aria-hidden><path d={path} fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.4" /></svg>
}

function useRecent(slateId) {
  const [all, setAll] = useAtom(recentColoursBySlate)
  const key = `sb-recent-colours:${slateId}`
  const list = all[slateId] ?? (() => { try { return JSON.parse(localStorage.getItem(key) || '[]') } catch { return [] } })()
  const add = (colour) => {
    const next = recentColoursAfter(list, colour)
    setAll((prev) => ({ ...prev, [slateId]: next }))
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* private window */ }
  }
  return [Array.isArray(list) ? list : [], add]
}

/** Your most recent custom shapes (the shape library), for one tap. */
function RecentShapes({ onCustom }) {
  const [shapes, setShapes] = React.useState([])
  React.useEffect(() => {
    if (!Meteor.userId() || Meteor.user()?.isAnonymous) return
    Meteor.callAsync('shapes.list', { scope: 'all', limit: 8 }).then((r) => setShapes(r?.shapes ?? []), () => setShapes([]))
  }, [])
  if (!shapes.length) return null
  return (
    <>
      <div className="sb-label" style={{ marginTop: 10 }}>Your shapes</div>
      <div className="sb-shapes" role="group" aria-label="Your shapes">
        {shapes.map((s) => (
          <BarButton key={s.id} label={s.name} onClick={() => onCustom(s)}><ShapePreview shape={s} fill="currentColor" stroke="currentColor" size={24} /></BarButton>
        ))}
      </div>
    </>
  )
}

// A pack shape as a note stores it: checked and normalised by slateboxjs/shapes, once each.
const preparedPacks = new Map()
function packPrepared(entry) {
  if (!preparedPacks.has(entry.id)) {
    const r = prepareShape({ name: entry.name, d: entry.d, fillRule: entry.fillRule })
    preparedPacks.set(entry.id, r.ok ? { ...r.shape, rows: Boolean(entry.rows) } : null)
  }
  return preparedPacks.get(entry.id)
}

// The vendor icon list (AWS, Azure, Google Cloud, Kubernetes) is loaded only when someone opens a vendor set or
// searches: it is not part of the page's first download.
const loadVendorIcons = () => import('../../../api/common/vendor-icons/index.mjs')
const VENDOR_SHOWN = 60

/**
 * The technical shape packs (cloud, Kubernetes, UML, ERD, BPMN, sequence) and the vendor icons
 * (AWS, Azure, Google Cloud, Kubernetes: the official art, put on the note as its picture, unchanged): pick a pack,
 * or find a shape in all of them by name or by a cloud service's name ("lambda", "s3"). Free.
 */
function PackShapes({ onPack, onPicture }) {
  const [pack, setPack] = React.useState(SHAPE_PACKS[0].id)
  const [find, setFind] = React.useState('')
  const [vendor, setVendor] = React.useState(null)
  const words = find.trim()
  const vendorPack = VENDOR_PACK_INFO.some((p) => p.id === pack)
  const wantVendor = Boolean(onPicture) && (vendorPack || Boolean(words))
  React.useEffect(() => {
    if (!wantVendor || vendor) return undefined
    let live = true
    loadVendorIcons().then((m) => { if (live) setVendor(m) }).catch(() => {})
    return () => { live = false }
  }, [wantVendor, vendor])
  const outlines = vendorPack && !words ? [] : (words ? searchPackShapes(words, { limit: 30 }) : searchPackShapes('', { pack })).map((e) => ({ e, s: packPrepared(e) })).filter(({ s }) => s)
  const pictures = !onPicture || !vendor || (!words && !vendorPack) ? [] : vendor.searchVendorIcons(words, { pack: words ? undefined : pack, limit: VENDOR_SHOWN })
  const packName = [...SHAPE_PACKS, ...VENDOR_PACK_INFO].find((p) => p.id === pack)?.name ?? ''
  return (
    <>
      <div className="sb-label" style={{ marginTop: 10 }}>Technical shapes</div>
      <div className="sb-packs" role="group" aria-label="Shape packs">
        {[...SHAPE_PACKS, ...(onPicture ? VENDOR_PACK_INFO : [])].map((p) => (
          <button key={p.id} type="button" className="sb-pack" aria-pressed={!words && pack === p.id} title={p.describe}
            onClick={() => { setFind(''); setPack(p.id) }}>{p.name}</button>
        ))}
      </div>
      <div className="sb-field" style={{ marginTop: 6 }}>
        <input type="search" aria-label="Find a technical shape" placeholder="Find a shape, such as lambda or lifeline" value={find} onChange={(e) => setFind(e.target.value)} />
      </div>
      {words && !outlines.length && !pictures.length && (!wantVendor || vendor) && <p role="status" style={{ fontSize: 12, margin: "6px 0" }}>No technical shape is called that. Try other words.</p>}
      {vendorPack && !words && !vendor && <p role="status" style={{ fontSize: 12, margin: "6px 0" }}>Loading icons…</p>}
      <div className="sb-shapes sb-pack-shapes" role="group" aria-label={words ? 'Technical shapes found' : `${packName} shapes`}>
        {pictures.map((e) => (
          <BarButton key={e.id} label={`${e.name} (${e.credit.text})`} data-pack-shape={e.id} onClick={() => onPicture(e)}>
            <img src={e.src} alt="" width={26} height={26} loading="lazy" style={{ objectFit: 'contain' }} />
          </BarButton>
        ))}
        {outlines.map(({ e, s }) => (
          <BarButton key={e.id} label={e.credit ? `${s.name} (${e.credit.text})` : s.name} data-pack-shape={e.id} onClick={() => onPack(s)}>
            <ShapePreview shape={s} fill={e.kind === 'icon' ? 'currentColor' : 'transparent'} stroke="currentColor" size={26} />
          </BarButton>
        ))}
      </div>
      {vendorPack && !words && vendor && <p style={{ fontSize: 12, margin: '6px 0 0' }}>Type a service name to find more {packName}.</p>}
      {(vendorPack || pictures.length > 0) && <p style={{ fontSize: 12, margin: '6px 0 0' }}><a href="/credits" target="_blank" rel="noopener">Icon credits and licenses</a></p>}
    </>
  )
}

/** Shapes: every built-in shape, named, your custom shapes, the technical shape packs, a shape from words, and the icon search. */
function ShapePanel({ onShape, onRegister, onCustom, onDescribe, onPack, onPicture }) {
  const [query, setQuery] = React.useState('')
  const [found, setFound] = React.useState([])
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState('')
  const searchOffered = useOutsideSearch()
  async function search(e) {
    e.preventDefault()
    if (!query.trim() || busy) return
    if (Meteor.user()?.isAnonymous) { onRegister?.('Want to search icons? It takes a second to register.'); return }
    setBusy(true)
    setProblem('')
    try {
      const res = await Meteor.callAsync(CONSTANTS.methods.nounProject.get, { limit: 15, query: query.trim(), page: 1, shareId: slateHere() })
      setFound(res?.data ?? [])
      if (!res?.data?.length) setProblem('No icons found. Try other words.')
    } catch (err) { setProblem(err.reason || 'Icons could not be searched just now.') }
    finally { setBusy(false) }
  }
  return (
    <div style={{ width: 268 }}>
      <div className="sb-label">Shape</div>
      <div className="sb-shapes" role="group" aria-label="Shapes">
        {defaultShapes.map((s, i) => (
          <BarButton key={s.key} label={s.name} data-autofocus={i === 0 ? '' : undefined}
            onClick={() => onShape({ path: noteOutline(s), hint: s.key })}><ShapeIcon path={s.path} /></BarButton>
        ))}
      </div>
      {onCustom && <RecentShapes onCustom={onCustom} />}
      {onPack && <PackShapes onPack={onPack} onPicture={onPicture} />}
      {onDescribe && (
        <button type="button" className="sb-primary" style={{ marginTop: 10, width: '100%' }} onClick={onDescribe}>Describe a shape…</button>
      )}
      {searchOffered && <form className="sb-field" style={{ display: 'flex', gap: 6, marginTop: 10 }} onSubmit={search}>
        <input type="search" aria-label="Search icons" placeholder="Search icons…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="submit" className="sb-primary" disabled={busy || !query.trim()}>{busy ? '…' : 'Search'}</button>
      </form>}
      {problem && <p className="sb-error" role="alert">{problem}</p>}
      {found.length > 0 && (
        <div className="sb-results" role="group" aria-label="Icons found">
          {found.map((icon) => (
            <button key={icon.id} type="button" aria-label={`Use icon: ${icon.title || 'icon'}`}
              onClick={() => onShape({ path: icon.path, hint: 'custom', width: icon.width, height: icon.height })}>
              <svg viewBox={`0 0 ${icon.width || 100} ${icon.height || 100}`} aria-hidden><path d={icon.path} fill="currentColor" /></svg>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * The bar for one note or several. Every change goes to `send`, which the canvas page passes
 * through updateNode (packageUp, collab.invoke, collab.send): saved, shared and undoable.
 */
export default function NoteBar({
  slate, nodes, mode, simple = false, send, onAsk, canAsk, layer, barRef, noteRect, onDone, phoneSheet, setPhoneSheet,
  onConnect = null, connectable = null,
}) {
  const [open, setOpen] = React.useState(null)
  const [colourTab, setColourTab] = React.useState('fill')
  const [custom, setCustom] = React.useState(null)
  const [moreView, setMoreView] = React.useState(null)
  const [sizeDraft, setSizeDraft] = React.useState('')
  const [copied, setCopied] = useAtom(copiedNoteStyle)
  const setMessage = useSetAtom(globalMessage)
  const setRegistration = useSetAtom(registrationDetails)
  const anchors = React.useRef({})
  const slateId = slate?.options?.id
  // The studio's own part of this bar (ui/studioParts.js), only where it is on.
  const studio = designHere() ? held.bar : null
  const [recent, addRecent] = useRecent(slateId)
  const slateColours = DEFAULT_SWATCHES
  const v2 = slate?.v2
  const several = nodes.length > 1
  const options = nodes.map((n) => n.options)
  const style = selectionStyle(options)
  const show = barControls(options)
  const locked = options.some((o) => o.isLocked)
  // The line tool: a line from this note to another note, or to anywhere, without making a note.
  const engine = slate?.v2 ?? slate
  const [drawing, setDrawing] = React.useState(false)
  const canLine = !several && !locked && engine?.capabilitiesOf?.(nodes[0])?.canConnect !== false && typeof engine?.startLineFrom === 'function'
  const drawLine = () => {
    if (drawing) { engine.cancelLineTool?.(); return }
    setDrawing(true)
    Promise.resolve(engine.startLineFrom(nodes[0])).finally(() => setDrawing(false))
  }
  const template = Boolean(slate?.options?.basedOnTemplate)
  // Security properties are read and saved as the signed-in person (security.get and .set).
  const security = Boolean(Meteor.userId()) && !Meteor.user()?.isAnonymous && Boolean(slate?.shareId)
  // Make an infographic (More): Ask Slatebox opens and is asked, with these notes selected (prompts/exec.mjs sends them
  // to infographics.create as noteIds), so the person sees the preview and keeps it or not.
  const setStarterRun = useSetAtom(agentStarterRun)
  const setConversationOpen = useSetAtom(conversationOpen)
  // only where infographics are turned on (SLATEBOX_INFOGRAPHICS, infographics/flag.mjs)
  const infographic = infographicsHere() && Boolean(slate?.shareId) && Boolean(Meteor.userId())
  // Agent places on the selected notes (enterprise; nothing where its code does not run): Make infographic / picture's
  // rows from a connected tool in More (make.picture), and the note menu's small buttons on this bar (note.menu). Each
  // entry's card opens with these notes as the selection. Not on a phone (as the Present menu's rows), nor for a guest.
  const selection = nodes.map((n) => n.id)
  const placesHere = security && mode !== 'phone'
  const picturePlaces = usePlaceItems('make.picture', { enabled: placesHere && !locked, shareId: slate?.shareId, selection })
  // Thickness and holes, where 3D is turned on; on a phone they are in 3D itself, with a slider.
  const solid = solidsHere() && mode !== 'phone' && !template
  // Cut out a photo's background, where this server has the files for it (design/parts.mjs).
  const cutOut = several || template ? null : studio?.cutOut(options[0])
  const rows = moreRows(options, { copiedStyle: copied, template, phone: mode === 'phone', animations: slate?.filters?.availableAnimations ?? {}, security, infographic, solid, cutOut })
    .filter((r) => !locked || ['locked', 'copy-notes', 'copy-picture', 'selection-svg', 'order'].includes(r.key))
    .filter((r) => r.key !== 'line' || canLine)
    .concat(picturePlaces.items.map((item, i) => ({ key: item.key, label: item.label, value: item.hint, icon: item.icon, divider: i === 0, place: item })))
  const register = (message) => setRegistration({ type: 'registration', registrationOpen: true, registrationMessage: message || 'Want to search pictures? It just takes a second to register.' })

  useRoving(barRef, [mode, nodes.length, locked])
  const moreShown = open === 'more' || phoneSheet === 'more'
  React.useEffect(() => { if (moreShown) loadPictures().catch(() => {}) }, [moreShown])
  React.useEffect(() => { setOpen(null); setCustom(null); setMoreView(null) }, [nodes.map((n) => n.id).join(',')])
  // A control hidden (by chat, exec or another person) or a lock arriving while its panel is
  // open closes that panel with its button: it cannot keep restyling the note.
  const allRowKeys = moreRows(options, { template, phone: mode === 'phone', animations: slate?.filters?.availableAnimations ?? {}, security, solid, cutOut }).map((r) => r.key)
  const shownKey = JSON.stringify([show, allRowKeys, locked])
  React.useEffect(() => {
    const still = panelsStillShown({ open, colourTab, moreView, phoneSheet: mode === 'phone' ? (phoneSheet ?? null) : undefined }, show, allRowKeys, locked)
    if (still.open !== open) { setOpen(still.open); setCustom(null) }
    if (still.moreView !== moreView) setMoreView(still.moreView)
    if (mode === 'phone' && still.phoneSheet !== (phoneSheet ?? null)) { setPhoneSheet?.(still.phoneSheet); setCustom(null) }
  }, [shownKey]) // eslint-disable-line react-hooks/exhaustive-deps
  // A row of More opened (or Back) by mouse or keys: the keyboard follows into what opened.
  const moreOpened = React.useRef(false)
  React.useEffect(() => {
    if (!moreOpened.current) return
    focusInto(document.querySelector(mode === 'phone' ? '.sb-sheet' : '#sb-pop-more'))
  }, [moreView]) // eslint-disable-line react-hooks/exhaustive-deps

  const close = (refocus) => {
    const was = open
    setOpen(null)
    setCustom(null)
    setMoreView(null)
    if (refocus && was) anchors.current[was]?.focus()
  }
  const toggle = (key) => { setCustom(null); setMoreView(null); setOpen((cur) => (cur === key ? null : key)) }
  const anchorOf = (key) => (el) => { anchors.current[key] = el }

  // Each note gets its own packages (a fill with Auto text depends on the note).
  const forEach = (make) => send((node) => [].concat(make(node.options) || []).filter(Boolean))
  const fill = (colour, opacity = 1) => { addRecent(colour); forEach((o) => fillPackages(o, colour, opacity)) }
  // Read from each note: one that shows no border gets a visible one from any of its choices (note-style borderChange).
  const border = (change) => { if (change.colour) addRecent(change.colour); forEach((o) => borderChange(o, change)) }
  const effect = (target, id) => send([effectPackage(target, id)])
  const text = (colour, opacity) => { if (colour !== 'auto') addRecent(colour); forEach((o) => textColourPackage(colour, o, opacity)) }
  const size = (n) => { const pkg = sizePackage(n); if (pkg) send([pkg]) }

  // A custom shape on every selected note, each sized from its own width: one change, one undo.
  const [makerOpen, setMakerOpen] = React.useState(false)
  const customShape = (s) => { forEach((o) => customShapePackage(s, o)); Meteor.callAsync('shapes.used', { id: s.id, count: nodes.length }).catch(() => {}) }
  // A pack shape: the same outline on every selected note; a class, an entity or a table also
  // puts its words at the top left, one row a line. Kept by its name, never in the library.
  const packShape = (s) => {
    const { name, d, fillRule, aspect, textBox } = s
    forEach((o) => [...customShapePackage({ name, d, fillRule, aspect, textBox }, o), ...(s.rows ? [alignPackage({ x: 'left', y: 'top' })] : [])])
  }
  // A vendor icon (AWS, Azure, Google Cloud, Kubernetes): the official file as each selected note's picture, kept in
  // its own proportions (never cropped or stretched), the art unchanged.
  // The slate's icon credit legend comes with it (iconCredits.js): made once, kept up to date.
  const packPicture = (e) => {
    forEach((o) => picturePackages({ link: e.src, image: { width: Math.round(e.width * 10), height: Math.round(e.height * 10) } }, o))
    noteIconCredit(slate, e.pack).catch(() => {})
  }
  const describeShape = () => {
    if (Meteor.user()?.isAnonymous || !Meteor.userId()) { register('Want the agent to draw a shape? It takes a second to register.'); return }
    close(false)
    setMakerOpen(true)
  }

  async function shape({ path, hint, width, height }) {
    const node = nodes[0]
    const o = node.options
    // The sticky note is drawn by its name, never as a path that would stretch.
    if (hint === 'stickyNote') { send(stickyShapePackages(o)); return }
    const box = width ? { width, height } : Slatebox.utils.getBBox({ path })
    const rootWidth = o.hasResized ? o.width : 175
    const rootHeight = o.hasResized ? o.height : 100
    const ratio = Math.min(10, Math.max(rootWidth / box.width, rootHeight / box.height))
    try {
      const scaled = await Meteor.callAsync(CONSTANTS.methods.slates.scale, { path, width: ratio, height: ratio })
      send(shapePackage({ path: scaled, hint, width: box.width * ratio, height: box.height * ratio }, o))
    } catch (err) {
      setMessage({ visible: true, text: `The shape could not be changed: ${err.reason || err.message}`, severity: 'error', autoHide: 8000 })
    }
  }

  function copyPicture(kind) {
    const ids = nodes.map((n) => n.id)
    const done = (what, line2) => setMessage({ visible: true, text: `${several ? 'These notes' : 'This note'} ${what} copied to the clipboard.`, line2, severity: 'info', autoHide: 6000 })
    const failed = (err) => setMessage({ visible: true, text: `Could not copy to the clipboard: ${err?.message ?? err}`, severity: 'error', autoHide: 8000 })
    if (kind === 'png') {
      // The picture holds the note's own colours, not the ink lifted for the dark canvas, in its own
      // faces and without the live overlays (slatePicture.mjs).
      // The clipboard is asked inside the click and given the picture when it is drawn: photos take a moment to read,
      // and Safari refuses a write that starts later.
      const pictures = slatePictures()
      const drawn = slatePng(v2, { nodes: ids, noBackground: true, asBinary: true }, null, { pictures, picked: ids }).then((blob) => {
        if (!blob?.size) throw new Error('The picture could not be drawn.')
        return blob
      })
      drawn.catch(() => {})
      try {
        navigator.clipboard.write([new ClipboardItem({ 'image/png': drawn })]).then(() => done('as a picture was', missingPicturesWords(pictures.missing)), failed)
      } catch (err) { failed(err) }
    } else {
      // Written to the clipboard inside the click (no wait for the faces): a browser may refuse a later write.
      forExport(() => v2.svg({ nodes: ids, noBackground: true }, (res) => {
        navigator.clipboard.writeText(withoutOriginals(typeof res === 'string' ? res : res?.svg)).then(() => done('as SVG was'), failed)
      }), { slate: v2, picked: ids, nodes: ids })
    }
  }

  function onRow(key) {
    // A connected tool's Make a picture row: its card opens beside More, with these notes selected.
    const placeRow = rows.find((r) => r.key === key && r.place)
    if (placeRow) { const at = anchors.current.more; close(false); placeRow.place.run(at); return }
    switch (key) {
      case 'locked': send([lockPackage(!style.locked.value)]); break
      // On a phone the line tool is in More: the sheet closes, then a tap on a note or the canvas ends the line.
      case 'line': setPhoneSheet?.(null); close(false); drawLine(); break
      case 'duplicate': slate.duplicateSelection?.(); close(false); break
      // (inside the press, as a browser asks of whoever uses the clipboard)
      case 'copy-notes': case 'paste-notes': askNotesClipboard(key === 'copy-notes' ? 'copy' : 'paste'); setPhoneSheet?.(null); close(false); break
      case 'copy-style': setCopied(copyStyleOf(options[0])); setMessage({ visible: true, text: 'Style copied. Select notes and choose Paste style in More.', severity: 'info', autoHide: 5000 }); close(false); break
      case 'paste-style': send((node) => pasteStylePackages(copied, node.options)); close(false); break
      case 'copy-picture': copyPicture('png'); close(false); break
      case 'selection-svg': copyPicture('svg'); close(false); break
      case 'cut-out': setPhoneSheet?.(null); close(false); studio.openCutOut(nodes[0].id); break
      case 'infographic': setConversationOpen(true); setStarterRun({ shareId: slate.shareId, text: several ? 'Make an infographic from the selected notes.' : 'Make an infographic from this note.', nonce: Date.now() }); close(false); break
      default: moreOpened.current = true; setMoreView((cur) => (cur === key ? null : key))
    }
  }

  const effects = slate?.filters?.availableFilters ?? {}
  const animations = slate?.filters?.availableAnimations ?? {}
  const moreDetail = moreView && (
    <div>
      <Back onBack={() => { moreOpened.current = true; setMoreView(null) }} title={rows.find((r) => r.key === moreView)?.label ?? ''} />
      {moreView === 'font' && <FontPanel style={style} shelf={studio ? <studio.Fonts options={options} send={send} /> : null} onFont={(k) => send([fontPackage(k)])} onBold={(on) => send([boldPackage(on)])} />}
      {moreView === 'picture' && <React.Suspense fallback={<p className="sb-value">Loading…</p>}><PicturePanel hasPicture={Boolean(options[0].image)} canAsk={Boolean(canAsk && show.ask)} credit={several ? null : pictureCreditOf(options[0])} onRegister={() => register()}
        onPick={(item) => { forEach((o) => picturePackages(item, o))
          if (item.credit && options.some((o) => !roomForCredit(o.cite))) setMessage({ visible: true, text: CREDIT_IN_FILE_LINE, severity: 'info', autoHide: 8000 })
          close(false)
        }} onRemove={() => forEach((o) => picturePackages(null, o))}
        onOwn={studio && !several ? () => { close(false); askForPhotos({ noteId: nodes[0].id }) } : null}
        words={studio && !several ? studio.altOf(options[0]) : ''} onWords={studio && !several && typeof (nodes[0]?.v2 ?? nodes[0])?.label === 'function' ? (words) => send([studio.altPackage(options[0], words)]) : null} /></React.Suspense>}
      {moreView === 'effects' && <EffectsPanel available={effects} animations={animations}
        current={{ vect: style.effect.mixed ? null : style.effect.value, text: several ? null : options[0].filters?.text, animVect: several ? null : options[0].animations?.vect, animText: several ? null : options[0].animations?.text }}
        onEffect={effect} onAnimation={(target, id) => send([animationPackage(target, id)])} />}
      {moreView === 'link' && <LinkPanel link={options[0].link}
        onSave={(url) => { const res = linkPackage(url); if (res.pkg) { send([res.pkg]); close(false) } return res }}
        onRemove={() => { send([linkPackage(null, { remove: true }).pkg]); close(false) }} />}
      {moreView === 'order' && <OrderPanel onOrder={(where) => { send([orderPackage(where)]); close(false) }} />}
      {moreView === 'border' && <ColourPanel tab="border" onTab={() => {}} style={style} recent={recent} slateColours={slateColours}
        show={{ border: true }} widths={borderWidthsFor(options)} onFill={fill} onBorder={border} onText={text} onEffect={show.effect ? effect : null} onCustom={() => setCustom('border')} />}
      {moreView === 'alignment' && <AlignPanel style={style} onAlign={(a) => forEach((o) => alignPackage(a, o))} />}
      {moreView === 'solid' && <React.Suspense fallback={<p className="sb-value">Loading…</p>}><SolidNotePanel slate={slate} nodes={nodes} /></React.Suspense>}
      {moreView === 'security' && <React.Suspense fallback={<p className="sb-value" role="status">Reading security properties…</p>}><SecurityPanel slate={slate} kind="note" id={nodes[0].id} /></React.Suspense>}
    </div>
  )

  const colourPanel = (
    <ColourPanel tab={colourTab} onTab={setColourTab} style={style} recent={recent} slateColours={slateColours}
      show={{ fill: show.fill, border: show.border, text: show.textColour }} widths={borderWidthsFor(options)}
      onFill={fill} onBorder={border} onText={text} onEffect={show.effect ? effect : null} onCustom={() => setCustom(colourTab)} />
  )
  const customPanel = custom && (
    <CustomColour slate={slate}
      packages={(hex, opacity) => nodes.filter((n) => !n.options.isLocked).flatMap(({ id, options: o }) => [].concat(custom === 'fill' ? fillPackages(o, hex, opacity) : custom === 'border' ? borderChange(o, { colour: hex, opacity }) : textColourPackage(hex, o, opacity))
        .map((pkg) => ({ ...pkg, data: { ...pkg.data, id: o.id ?? id } })))}
      colour={custom === 'fill' ? style.fill.value : custom === 'border' ? style.border.value ?? '#1b1f1d' : style.textColour.value === 'auto' ? '#1b1f1d' : style.textColour.value}
      opacity={custom === 'fill' ? options[0].opacity ?? 1 : custom === 'border' ? options[0].borderOpacity || 1 : options[0].textOpacity ?? 1}
      onCancel={() => setCustom(null)}
      onUse={(hex, opacity) => {
        if (custom === 'fill') fill(hex, opacity)
        else if (custom === 'border') border({ colour: hex, opacity })
        else text(hex, opacity)
      }} />
  )
  const choice = sizeChoice(style.size.mixed ? undefined : style.size.value)
  // The custom size field follows the note's size (a preset, or someone else's change).
  React.useEffect(() => { if (!style.size.mixed && style.size.value) setSizeDraft(String(style.size.value)) }, [style.size.value, style.size.mixed])
  const sizeLabel = style.size.mixed ? 'Mixed' : choice.key === 'custom' ? String(choice.size) : choice.key ?? 'M'

  const sizeGroup = (
    <div className="sb-sizes" role="radiogroup" aria-label="Text size">
      {SIZES.map((s) => (
        <BarButton key={s.key} role="radio" checked={!style.size.mixed && choice.key === s.key} label={s.name} tip={false}
          aria-label={`${s.name} text`} onClick={() => size(s.size)}>{s.key}</BarButton>
      ))}
      <BarButton ref={anchorOf('size')} role="radio" checked={!style.size.mixed && choice.key === 'custom'} tip={false}
        label={choice.key === 'custom' ? `Custom size, ${choice.size}` : 'Custom size'} expanded={open === 'size'} controls="sb-pop-size"
        onClick={() => { setSizeDraft(String(choice.size ?? style.size.value ?? 18)); toggle('size') }}>
        {choice.key === 'custom' ? `✓ ${choice.size}` : 'Custom'}
      </BarButton>
    </div>
  )
  const sizePop = (
    <Pop id="sb-pop-size" open={open === 'size'} onClose={close} anchor={anchors.current.size} layer={layer} note={noteRect} label="Text size" takeFocus={mode !== 'compact'}>
      {mode === 'compact' && (
        <div className="sb-sizes" role="radiogroup" aria-label="Text size" style={{ marginBottom: 8 }}>
          {SIZES.map((s) => (
            <BarButton key={s.key} role="radio" checked={!style.size.mixed && choice.key === s.key} label={`${s.name} text`} tip={false}
              data-autofocus={choice.key === s.key ? '' : undefined} onClick={() => size(s.size)}>{s.key}</BarButton>
          ))}
        </div>
      )}
      <form className="sb-field" style={{ display: 'flex', gap: 6, alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); size(Number(sizeDraft)); close(true) }}>
        <label style={{ display: 'grid', gap: 4 }}>
          <span className="sb-label" style={{ margin: 0 }}>Custom size</span>
          <input type="number" min={MIN_SIZE} max={MAX_SIZE} value={sizeDraft} style={{ width: 90 }} data-autofocus={mode === 'compact' ? undefined : ''}
            onChange={(e) => setSizeDraft(e.target.value)} />
        </label>
        <button type="submit" className="sb-primary" disabled={!sizePackage(Number(sizeDraft))}>Apply</button>
      </form>
    </Pop>
  )

  const fillDot = <span className={`sb-dot ${style.fill.mixed ? 'sb-mixed' : ''}`} style={{ background: plainColor(style.fill.value, '#ffffff') }} aria-hidden />
  const textMark = (
    <span className="sb-textmark" aria-hidden>A<i style={{ background: style.textColour.mixed ? 'linear-gradient(90deg,#1b1f1d 50%,#fff 50%)' : style.textColour.value === 'auto' ? 'linear-gradient(90deg,#1b1f1d 50%,#fff 50%)' : plainColor(style.textColour.value, '#1b1f1d') }} /></span>
  )
  const isGroup = several && (() => { const g = options.map((o) => o.groupId || null); return g[0] && g.every((x) => x === g[0]) })()

  // A described drawing (slateboxjs/draw): one note whose picture can be changed in words or recolored. An infographic's
  // pieces carry color tokens of their own and are changed with their page.
  // One that wears its design's colors too, and a picture slot that waits (flag.mjs artOffer). Nothing where drawings are off.
  const offer = several ? null : artOffer(options[0])
  const heldDrawing = drawingsHere() && !several && !locked && Boolean(offer || (options[0]?.svgContent && options[0]?.artwork && !Object.keys(options[0].artwork.tokens ?? {}).length))
  const shapeMaker = (
    <ShapeMaker slate={slate} drawingNote={heldDrawing ? nodes[0] : null} open={makerOpen} onClose={() => setMakerOpen(false)} target={nodes.length}
      {...iconPaint(shapedLook(options[0]))} onApply={customShape} />
  )

  // `simple`: a touch phone (phoneView.mjs, 2026-12-03). Its bar is Text, Color, Style, Ask, Connect and Delete: the words
  // open in a sheet sized for the phone's keyboard, Style keeps the four plain shapes, Connect makes one plain line to the
  // note tapped next (2026-12-12), and More (drawn lines, links, order,
  // pictures and the rest) waits for a larger screen, as the Style sheet says once.
  const canAddPhoto = Boolean(studio) && !several && !locked && waitsForPhoto(options[0]) && studio.takesPicture(options[0])
  const canText = simple && !several && !locked && !canAddPhoto && (typeof nodes[0]?.canEditTextInline === 'function' ? nodes[0].canEditTextInline() : !options[0]?.isComment)
  // Connect to… (phoneConnect.mjs): one plain line to the note tapped next. The canvas page starts it and says what to do.
  const canConnectTo = simple && !several && !locked && typeof onConnect === 'function' && (typeof connectable !== 'function' || connectable(nodes[0]))
  // A phone's Replace: another photo in the same frame (the photo layer opens the phone's own picker).
  const canReplace = simple && studio && !several && !locked && !canAddPhoto && studio.takesPicture(options[0])
  // Copy, for any slate (Paste is under + Add). A bar holds seven buttons on a narrow phone: with seven already, it is in Style.
  const canCopy = simple && !options.some((o) => o?.isComment)
  const copyInBar = canCopy && [canAddPhoto, canText, !locked && (show.fill || show.border || show.textColour), !locked && (show.sizes || show.shape), canReplace, canAsk && show.ask, canConnectTo, !locked].filter(Boolean).length < 7
  const copyLabel = several ? `Copy ${nodes.length} notes` : 'Copy this note'
  const copyNotes = () => { askNotesClipboard('copy'); setPhoneSheet?.(null) }
  // A design's place that waits for a photo: what it is there for comes first, on every screen.
  const addPhoto = canAddPhoto && (
    <BarButton className={mode === 'phone' ? 'sb-phone-btn' : 'sb-ask'} tip={false} label="Add photo" data-add-photo="" onClick={() => { setPhoneSheet?.(null); setOpen(null); askForPhotos({ noteId: nodes[0].id }) }}>
      <ImageOutlinedIcon aria-hidden /><span>Add photo</span>
    </BarButton>
  )
  // Words on a page of a design: what is asked for first is their font, their size and their own color, not a box behind them.
  const pageWords = Boolean(studio?.wordsOnPage(options))
  const fontRow = studio && (
    <>
      <div className="sb-label" style={{ marginTop: 12 }}>Font</div>
      {open === 'font' ? <studio.Fonts options={options} send={send} />
        : <button type="button" className="sb-row" style={{ width: '100%' }} onClick={() => setOpen('font')}><TextFieldsIcon aria-hidden /><span>Choose a font</span><span className="sb-value">{rows.find((r) => r.key === 'font')?.value}</span><span /></button>}
    </>
  )
  const saveText = (words) => send([{ type: 'onNodeTextChanged', data: { text: words } }])
  // (a note somebody took away while its sheet was open takes no words)
  const keepText = (words) => { if (!engine?.getNode || engine.getNode(nodes[0].id)) saveText(words) }

  if (mode === 'phone') {
    return (
      <>
        {shapeMaker}
        <div ref={barRef} className="sb-style-bar" data-mode="phone" data-simple={simple ? 'true' : undefined} role="toolbar" aria-label={several ? `${nodes.length} notes` : 'Note'}>
          {addPhoto}
          {canText && (
            <BarButton className="sb-phone-btn" tip={false} label="Edit text" expanded={phoneSheet === 'text'} onClick={() => setPhoneSheet('text')}>
              <EditNoteOutlinedIcon aria-hidden /><span>Text</span>
            </BarButton>
          )}
          {!locked && (show.fill || show.border || show.textColour) && (
            <BarButton className="sb-phone-btn" tip={false} label="Color" expanded={phoneSheet === 'colour'} onClick={() => { if (pageWords && show.textColour) setColourTab('text'); setPhoneSheet('colour') }}>
              {pageWords ? textMark : fillDot}<span>Color</span>
            </BarButton>
          )}
          {!locked && (show.sizes || show.shape) && (
            <BarButton className="sb-phone-btn" tip={false} label="Style" expanded={phoneSheet === 'style'} onClick={() => setPhoneSheet('style')}>
              <PaletteOutlinedIcon aria-hidden /><span>Style</span>
            </BarButton>
          )}
          {canReplace && (
            <BarButton className="sb-phone-btn" tip={false} label="Replace this picture" onClick={() => { setPhoneSheet(null); askForPhotos({ noteId: nodes[0].id }) }}>
              <ImageOutlinedIcon aria-hidden /><span>Replace</span>
            </BarButton>
          )}
          {canAsk && show.ask && (
            <BarButton className="sb-phone-btn" tip={false} label={several ? `Ask Slatebox about these ${nodes.length} notes` : 'Ask Slatebox about this note'} onClick={() => onAsk(nodes)}>
              <AutoAwesomeIcon aria-hidden /><span>Ask</span>
            </BarButton>
          )}
          {canConnectTo && (
            <BarButton className="sb-phone-btn" tip={false} label={PHONE_CONNECT_COPY.label} onClick={() => { setPhoneSheet(null); onConnect(nodes[0]) }}>
              <LineIcon /><span>{PHONE_CONNECT_COPY.button}</span>
            </BarButton>
          )}
          {copyInBar && (
            <BarButton className="sb-phone-btn" tip={false} label={copyLabel} onClick={copyNotes}>
              <ContentCopyIcon aria-hidden /><span>Copy</span>
            </BarButton>
          )}
          {!simple && <BarButton className="sb-phone-btn" tip={false} label="More" expanded={phoneSheet === 'more'} onClick={() => setPhoneSheet('more')}>
            <MoreHorizIcon aria-hidden /><span>More</span>
          </BarButton>}
          {!locked && (
            <BarButton className="sb-phone-btn sb-danger" tip={false} label="Delete" onClick={() => deleteNotes(slate, nodes)}>
              <DeleteOutlineIcon aria-hidden /><span>Delete</span>
            </BarButton>
          )}
        </div>
        {phoneSheet === 'text' && canText && (
          <PhoneTextSheet text={options[0]?.text ?? ''} noteId={nodes[0].id} onSave={keepText} onClose={() => setPhoneSheet(null)} />
        )}
        {phoneSheet === 'colour' && (
          <Sheet title="Color" onClose={() => setPhoneSheet(null)}>
            {custom ? customPanel : colourPanel}
          </Sheet>
        )}
        {phoneSheet === 'style' && (
          <Sheet title="Style" onClose={() => setPhoneSheet(null)}>
            {custom ? customPanel : (
              <>
                {pageWords && show.sizes && fontRow}
                {show.fill && !pageWords && (
                  <>
                    <div className="sb-label">Fill color</div>
                    <div className="sb-swatches" role="radiogroup" aria-label="Fill color">
                      {slateColours.map((s) => (
                        <button key={s.colour} type="button" className="sb-swatch" role="radio" aria-label={s.name}
                          aria-checked={!style.fill.mixed && style.fill.value === s.colour} style={{ background: s.colour }} onClick={() => fill(s.colour)} />
                      ))}
                      <button type="button" className="sb-swatch sb-plus" aria-label="Custom fill color…" onClick={() => setCustom('fill')}>+</button>
                    </div>
                  </>
                )}
                {show.textColour && !pageWords && (
                  <>
                    <div className="sb-label" style={{ marginTop: 12 }}>Text color</div>
                    <Choices label="Text color" value={style.textColour.mixed ? null : style.textColour.value === 'auto' ? 'auto' : style.textColour.value}
                      options={[
                        { key: 'auto', name: 'Auto', text: 'Auto' },
                        { key: '#1b1f1d', name: 'Dark', icon: <span className="sb-dot" style={{ background: '#1b1f1d', width: 22, height: 22 }} /> },
                        { key: '#ffffff', name: 'White', icon: <span className="sb-dot" style={{ background: '#fff', width: 22, height: 22 }} /> },
                      ]}
                      onPick={(k) => text(k)} />
                    <button type="button" className="sb-quiet" onClick={() => setCustom('text')}>Other text color…</button>
                  </>
                )}
                {show.sizes && (
                  <>
                    <div className="sb-label" style={{ marginTop: 12 }}>Text size</div>
                    <div className="sb-sizes" role="radiogroup" aria-label="Text size">
                      {SIZES.map((s) => (
                        <BarButton key={s.key} role="radio" tip={false} checked={!style.size.mixed && choice.key === s.key} label={`${s.name} text`} onClick={() => size(s.size)}>{s.key}</BarButton>
                      ))}
                    </div>
                    <form className="sb-field" style={{ display: 'flex', gap: 6, marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); size(Number(sizeDraft)) }}>
                      <input type="number" aria-label="Custom size" min={MIN_SIZE} max={MAX_SIZE} placeholder={`Custom (${sizeLabel})`} value={sizeDraft} onChange={(e) => setSizeDraft(e.target.value)} />
                      <button type="submit" className="sb-primary" disabled={!sizePackage(Number(sizeDraft))}>Apply</button>
                    </form>
                  </>
                )}
                {!pageWords && show.sizes && fontRow}
                {show.shape && (
                  <>
                    <div className="sb-label" style={{ marginTop: 12 }}>Shape</div>
                    {open === 'shape' ? <ShapePanel onShape={shape} onRegister={register} onCustom={customShape} onDescribe={describeShape} onPack={packShape} onPicture={packPicture} /> : (
                      <div className="sb-choices" role="group" aria-label="Shape">
                        {['stickyNote', 'roundedRect', 'circle', 'rhombus', 'triangle'].map((k) => {
                          const s = defaultShapes.find((d) => d.key === k)
                          return s && <BarButton key={k} label={s.name} onClick={() => shape({ path: s.path, hint: s.key })}><ShapeIcon path={s.path} /></BarButton>
                        })}
                        {!simple && <BarButton label="All shapes" tip={false} onClick={() => setOpen('shape')}>All</BarButton>}
                      </div>
                    )}
                  </>
                )}
                {simple && !locked && cutOut && <button type="button" className="sb-quiet" data-cut-out-ask="" onClick={() => { setPhoneSheet(null); studio.openCutOut(nodes[0].id) }}>Cut out the background</button>}
                {canCopy && !copyInBar && <button type="button" className="sb-quiet" onClick={copyNotes}>{copyLabel}</button>}
                {simple && <p className="sb-hint">{PHONE_MORE_TOOLS}</p>}
              </>
            )}
          </Sheet>
        )}
        {phoneSheet === 'more' && !simple && (
          <Sheet title={several ? `${nodes.length} notes` : (options[0].text || 'Note').slice(0, 40)} onClose={() => setPhoneSheet(null)}>
            {custom ? customPanel : moreDetail || <MoreRows rows={rows} open={moreView} onRow={onRow} />}
          </Sheet>
        )}
      </>
    )
  }

  const compact = mode === 'compact'
  return (
    <>
      {shapeMaker}
      <div ref={barRef} className="sb-style-bar" data-mode={mode} role="toolbar" aria-label={several ? `${nodes.length} notes` : 'Note'}>
        {several && <span className="sb-count">{nodes.length} notes</span>}
        {addPhoto}{addPhoto && <span className="sb-sep" aria-hidden />}
        {!locked && show.fill && (
          <BarButton ref={anchorOf('colour-fill')} label="Fill color" caret expanded={open === 'colour' && colourTab === 'fill'} controls="sb-pop-colour"
            onClick={() => { setColourTab('fill'); setOpen((c) => (c === 'colour' && colourTab === 'fill' ? null : 'colour')); setCustom(null); anchors.current.colour = anchors.current['colour-fill'] }}>
            {fillDot}
          </BarButton>
        )}
        {!locked && show.border && (
          <BarButton ref={anchorOf('colour-border')} label={show.effect ? 'Border and shadow' : 'Border'} caret expanded={open === 'colour' && colourTab === 'border'} controls="sb-pop-colour"
            onClick={() => { setColourTab('border'); setOpen((c) => (c === 'colour' && colourTab === 'border' ? null : 'colour')); setCustom(null); anchors.current.colour = anchors.current['colour-border'] }}>
            <CropSquareIcon aria-hidden style={style.borderWidth.value === 'none' && !style.borderWidth.mixed ? { opacity: 0.35 } : { color: style.border.mixed ? undefined : style.border.value || undefined }} />
          </BarButton>
        )}
        {!locked && show.textColour && (
          <BarButton ref={anchorOf('colour-text')} label="Text color" caret expanded={open === 'colour' && colourTab === 'text'} controls="sb-pop-colour"
            onClick={() => { setColourTab('text'); setOpen((c) => (c === 'colour' && colourTab === 'text' ? null : 'colour')); setCustom(null); anchors.current.colour = anchors.current['colour-text'] }}>
            {textMark}
          </BarButton>
        )}
        {!locked && show.sizes && <span className="sb-sep" aria-hidden />}
        {!locked && show.sizes && (compact
          ? <BarButton ref={anchorOf('size')} label={`Text size: ${sizeLabel}`} tip={false} caret expanded={open === 'size'} controls="sb-pop-size"
              onClick={() => { setSizeDraft(String(choice.size ?? style.size.value ?? 18)); toggle('size') }}>Size: {sizeLabel}</BarButton>
          : sizeGroup)}
        {!locked && show.align && (
          <BarButton ref={anchorOf('align')} label="Alignment" caret expanded={open === 'align'} controls="sb-pop-align" onClick={() => toggle('align')}>
            {(ALIGN_X.find((a) => a.key === (style.alignX.value || 'middle')) ?? ALIGN_X[1]).icon}
          </BarButton>
        )}
        {!locked && (show.shape || several) && <span className="sb-sep" aria-hidden />}
        {!locked && show.shape && (
          <BarButton ref={anchorOf('shape')} label="Shape" caret expanded={open === 'shape'} controls="sb-pop-shape" onClick={() => toggle('shape')}>
            <CategoryOutlinedIcon aria-hidden />
          </BarButton>
        )}
        {heldDrawing && <BarButton label={offer === 'draw' ? 'Draw a picture' : 'Change drawing'} tip={false} onClick={describeShape}>{offer === 'draw' ? 'Draw a picture' : 'Change drawing'}</BarButton>}
        {canLine && (
          <BarButton label={LINE_TIP} aria-label="Line" pressed={drawing} onClick={drawLine}>
            <LineIcon />{!compact && 'Line'}
          </BarButton>
        )}
        {!locked && several && (
          <>
            <BarButton ref={anchorOf('arrange')} label="Arrange" caret expanded={open === 'arrange'} controls="sb-pop-arrange" onClick={() => toggle('arrange')}>
              <AlignHorizontalLeftIcon aria-hidden />
            </BarButton>
            <BarButton label={isGroup ? 'Ungroup' : 'Group'} tip={false} onClick={() => (isGroup ? slate.ungroupNodes(nodes) : slate.groupNodes(nodes))}>
              {isGroup ? 'Ungroup' : 'Group'}
            </BarButton>
          </>
        )}
        <span className="sb-sep" aria-hidden />
        {canAsk && show.ask && (
          <BarButton className="sb-ask" tip={compact || several}
            label={several ? `Ask Slatebox about these ${nodes.length} notes` : 'Ask Slatebox about this note'} onClick={() => onAsk(nodes)}>
            <AutoAwesomeIcon aria-hidden style={{ width: 16, height: 16 }} />{compact ? 'Ask' : 'Ask Slatebox'}
          </BarButton>
        )}
        {placesHere && <EnterpriseSlot name="place.note.menu" variant="bar" shareId={slate?.shareId} selection={selection} />}
        <BarButton ref={anchorOf('more')} label="More" tip={false} caret expanded={open === 'more'} controls="sb-pop-more" onClick={() => toggle('more')}>More</BarButton>
        {!locked && (
          <BarButton className="sb-danger" label={several ? `Delete ${nodes.length} notes` : 'Delete'} onClick={() => deleteNotes(slate, nodes)}>
            <DeleteOutlineIcon aria-hidden />
          </BarButton>
        )}
      </div>
      <Pop id="sb-pop-colour" open={open === 'colour'} onClose={close} anchor={anchors.current.colour} layer={layer} note={noteRect} label="Color">
        {colourPanel}
      </Pop>
      <Pop id="sb-pop-custom" open={open === 'colour' && Boolean(custom)} onClose={() => setCustom(null)} anchor={anchors.current.colour} layer={layer} note={noteRect} label="Custom color" side>
        {customPanel}
      </Pop>
      {sizePop}
      <Pop id="sb-pop-align" open={open === 'align'} onClose={close} anchor={anchors.current.align} layer={layer} note={noteRect} label="Alignment">
        <AlignPanel style={style} onAlign={(a) => forEach((o) => alignPackage(a, o))} />
      </Pop>
      <Pop id="sb-pop-shape" open={open === 'shape'} onClose={close} anchor={anchors.current.shape} layer={layer} note={noteRect} label="Shape">
        <ShapePanel onShape={shape} onRegister={register} onCustom={customShape} onDescribe={describeShape} onPack={packShape} onPicture={packPicture} />
      </Pop>
      <Pop id="sb-pop-arrange" open={open === 'arrange'} onClose={close} anchor={anchors.current.arrange} layer={layer} note={noteRect} label="Arrange">
        <ArrangePanel count={nodes.length} onAlign={(m) => slate.alignNodes(m, nodes)} onDistribute={(axis) => slate.distributeNodes(axis, nodes)} />
      </Pop>
      <Pop id="sb-pop-more" open={open === 'more'} onClose={close} anchor={anchors.current.more} layer={layer} note={noteRect} label="More" side>
        {moreDetail || <MoreRows rows={rows} open={moreView} onRow={onRow} />}
      </Pop>
      {picturePlaces.view}
      <Pop id="sb-pop-more-custom" open={open === 'more' && Boolean(custom)} onClose={() => setCustom(null)} anchor={anchors.current.more} layer={layer} note={noteRect} label="Custom color" side>
        {customPanel}
      </Pop>
    </>
  )
}

function AlignPanel({ style, onAlign }) {
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <Choices label="Across" value={style.alignX.mixed ? null : style.alignX.value || 'middle'} options={ALIGN_X} onPick={(x) => onAlign({ x })} />
      <Choices label="Up and down" value={style.alignY.mixed ? null : style.alignY.value || 'middle'} options={ALIGN_Y} onPick={(y) => onAlign({ y })} />
    </div>
  )
}

function ArrangePanel({ count, onAlign, onDistribute }) {
  const item = (label, icon, act, disabled = false) => (
    <BarButton label={label} onClick={act} disabled={disabled}>{icon}</BarButton>
  )
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="sb-label">Line up</div>
      <div className="sb-choices" role="group" aria-label="Line up">
        {item('Line up left edges', <AlignHorizontalLeftIcon />, () => onAlign('left'))}
        {item('Line up centers across', <AlignHorizontalCenterIcon />, () => onAlign('centerH'))}
        {item('Line up right edges', <AlignHorizontalRightIcon />, () => onAlign('right'))}
        {item('Line up top edges', <AlignVerticalTopIcon />, () => onAlign('top'))}
        {item('Line up middles', <AlignVerticalCenterIcon />, () => onAlign('middle'))}
        {item('Line up bottom edges', <AlignVerticalBottomIcon />, () => onAlign('bottom'))}
      </div>
      {count >= 3 && (
        <>
          <div className="sb-label">Space evenly</div>
          <div className="sb-choices" role="group" aria-label="Space evenly">
            {item('Space evenly across', <ViewWeekOutlinedIcon />, () => onDistribute('horizontal'))}
            {item('Space evenly up and down', <TableRowsOutlinedIcon />, () => onDistribute('vertical'))}
          </div>
        </>
      )}
    </div>
  )
}

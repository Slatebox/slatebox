// Photos onto the canvas: pasted, dropped, or picked with a button (photoBus.js), on a desktop and on a phone. All of them
// go through one helper (imports/api/client/uploadPhoto.js), land as one edit, laid out tidily, and say how far they are.
// One photo dropped on a note that shows a picture, or picked with Replace, takes that picture's place and keeps its
// frame. When photos land, one small card asks once what they show; it takes no focus and leaves for good when closed.
// A chunk of its own, mounted only for someone who can edit, where the studio is on (photos/flag.mjs).
import React from 'react'
import { useAtomValue } from 'jotai'
import Paper from '@mui/material/Paper'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import InputBase from '@mui/material/InputBase'
import CircularProgress from '@mui/material/CircularProgress'
import CloseIcon from '@mui/icons-material/Close'
import executeSlateOperations from '../../../api/client/executeSlateOperations'
import { useBottomTurn } from '../../../api/client/bottom-popups.mjs'
import { holdRelease } from '../../../api/client/release-hold.mjs'
import { uploadPhotos } from '../../../api/client/uploadPhoto'
import { designHere } from '../../../api/common/design/flag.mjs'
import { altOf, altPackage } from '../../../api/common/photos/photo-note.mjs'
import { doneLine, filesIn, PHOTO_ACCEPT, PHOTO_RULES, PHOTO_WORDS, photoSpot, photosPlan, pictureNoteAt, placePhotos, progressLine, replacePackages, sortFiles } from '../../../api/common/photos/photos.mjs'
import { conversationOpen } from '../../jotai/atoms'
import SizesCard from '../design/SizesCard'
import { PHOTO_CARD_MOVED, PHOTO_WORDS_LATER, PHOTOS_EVENT } from './photoBus'
import { createPasteOrder } from './pasteOrder.mjs'

const holdsFiles = (event) => Array.from(event.dataTransfer?.types ?? []).includes('Files')
const NO_ALT = 'slatebox-photo-words-later'
const askedNotTo = () => { try { return sessionStorage.getItem(NO_ALT) === '1' } catch { return false } }

export default function PhotoLayer({ slate, body, phone = false, updateNode, onAdded, upload }) {
  const engine = slate?.v2
  const input = React.useRef(null)
  const wanted = React.useRef({})
  const line = React.useRef(Promise.resolve())
  const stop = React.useRef(null)
  const [over, setOver] = React.useState(null)
  const [work, setWork] = React.useState(null)
  const [said, setSaid] = React.useState(null) // { words: [], bad }
  const [asking, setAsking] = React.useState(null) // { ids: [], at, alike? }
  const typed = React.useRef({}) // what is written for a photo and not saved yet: the card may wait for a crop or a sheet, and come back

  // Where new photos go when nobody pointed: the middle of what is on screen.
  const middle = () => {
    const box = body.current?.getBoundingClientRect() ?? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
    const from = engine.clientToWorld({ x: box.left, y: box.top }), to = engine.clientToWorld({ x: box.left + box.width, y: box.top + box.height })
    return photoSpot(engine.nodes.allNodes.map((node) => node.options), { ...from, width: to.x - from.x, height: to.y - from.y }, (engine.getSelectedNodes?.() ?? []).map((node) => node.options))
  }
  // A logo goes on its page and on the other sizes of it, where each has room and never over words (room.mjs logosOn).
  const logoSpots = async (id, photo) => {
    const [{ logosOn }, { readPages }, { besidePage }] = await Promise.all([import('../../../api/common/design/room.mjs'), import('../../../api/common/design/pages.mjs'), import('../../../api/common/design/act.mjs')])
    return logosOn(readPages(engine.nodes.allNodes), id, photo, (box, page) => besidePage(engine.nodes.allNodes, page, box))
  }
  const byId = (id) => engine.nodes.allNodes.find((node) => (node.id ?? node.options?.id) === id)

  async function add(files, { at = null, noteId = null, logoOn = null, onDone = null } = {}) {
    const { photos, refused, over: extra } = sortFiles(files)
    const words = refused.map((one) => one.why)
    if (extra) words.push(PHOTO_WORDS.tooMany)
    const note = noteId ? byId(noteId) : null
    if (note?.options?.isLocked) { setSaid({ words: [PHOTO_WORDS.locked], bad: true }); return }
    if (!photos.length) { if (words.length) setSaid({ words: [...new Set(words)], bad: true }); return }
    setSaid(null)
    setAsking(null)
    typed.current = {}
    const chosen = noteId ? photos.slice(0, 1) : photos
    const control = new AbortController()
    stop.current = control
    // A logo for a design is cut to what is painted, and put on a plate where the page has its colors (logoFile.js). A picture somebody puts in
    // the place of another, or drops or pastes, stays as it is.
    const forLogo = logoOn || (note?.options?.slot === 'logo' && !note.options.image)
    const logoFiles = forLogo ? await import('../../../api/client/logoFile').then(({ logoToSend }) => logoToSend(chosen[0], engine.nodes.allNodes, { logoOn, noteId })).catch(() => null) : null
    if (logoFiles?.nothing) {
      if (stop.current === control) stop.current = null
      setWork(null)
      setSaid({ words: ['There is nothing to see in that file: it is see-through all over. Choose another one.'], bad: true })
      return
    }
    const { sent: gone, refused: failed } = await uploadPhotos(logoFiles?.files ?? chosen, { signal: control.signal, onProgress: logoFiles ? ({ done: n, total }) => setWork({ done: n === total ? 1 : 0, total: 1 }) : setWork, ...(upload && { upload }) })
    const sent = logoFiles && gone.length ? [logoFiles.photo(gone)] : gone
    if (stop.current === control) stop.current = null
    setWork(null)
    // Canceled, or the page went: nothing lands. What was already sent is named by nothing, so the store sweeps it.
    if (control.signal.aborted) return
    const problems = [...new Set([...words, ...failed])]
    if (!sent.length) { setSaid({ words: problems, bad: true }); return }
    let landed, logo = null
    // The note may have been deleted while the photo was on its way; the photo then lands as a new note.
    const still = noteId ? byId(noteId) : null
    if (still) {
      updateNode((node) => replacePackages(sent[0], node.options), [still])
      landed = [noteId]
      onDone?.()
    } else {
      logo = logoOn ? await logoSpots(logoOn, sent[0]) : null
      const places = logo?.places[0] ?? placePhotos(sent, at ?? middle(), engine.nodes.allNodes.map((node) => node.options), { pointed: Boolean(at) }), plan = photosPlan(logo ? [places.photo] : sent, places)
      if (logo) for (const more of logo.places.slice(1)) plan.operations.push(...photosPlan([more.photo], more).operations)
      const result = await executeSlateOperations({ slate, plan, userMessage: '', as: 'own' })
      landed = [...places.into, ...(result?.report?.created ?? [])]
      const nodes = (logo ? landed.slice(0, 1) : landed).map(byId).filter(Boolean)
      try { engine.selectNodes?.(nodes, false) } catch { /* selection is a nicety */ }
      bringIntoView(places.boxes)
      onAdded?.(landed)
    }
    const done = still ? 'Picture replaced.' : logo?.say ?? doneLine(sent.length)
    setSaid({ words: [done, ...problems], bad: problems.length > 0 || Boolean(logo?.bad) })
    // an engine that keeps a photo's words says them to a screen reader too (Node.label)
    if (typeof byId(landed[0])?.label === 'function' && !askedNotTo()) setAsking(logo ? { ids: landed.slice(0, 1), at: 0, alike: landed } : { ids: landed, at: 0 })
  }
  // One after another: a second drop waits for the first, so two groups never take the same place.
  // A newer release waits from here until they are on the slate, not only until they are sent: the page is their only holder.
  const run = (files, options) => {
    const letGo = holdRelease()
    line.current = line.current.then(() => add(files, options)).catch((error) => {
      // eslint-disable-next-line no-console
      console.error('Unable to add photos', error)
      setWork(null)
      setSaid({ words: ['The photos could not be added. Try again.'], bad: true })
    }).finally(letGo)
    return line.current
  }

  function bringIntoView(boxes) {
    const view = engine.canvas?.viewbox?.()
    if (!view || !boxes.length) return
    const left = Math.min(...boxes.map((b) => b.x)), top = Math.min(...boxes.map((b) => b.y))
    const right = Math.max(...boxes.map((b) => b.x + b.width)), bottom = Math.max(...boxes.map((b) => b.y + b.height))
    if (left >= view.x && top >= view.y && right <= view.x + view.width && bottom <= view.y + view.height) return
    engine.panBy({ x: (left + right) / 2 - (view.x + view.width / 2), y: (top + bottom) / 2 - (view.y + view.height / 2) })
  }

  const live = React.useRef(null)
  live.current = { run, byId, middle }

  // The buttons (photoBus.js). The picker opens inside the press, as a phone's browser requires.
  React.useEffect(() => {
    const ask = (event) => {
      const detail = event.detail ?? {}
      wanted.current = detail
      if (detail.noteId && live.current.byId(detail.noteId)?.options?.isLocked) { setSaid({ words: [PHOTO_WORDS.locked], bad: true }); return }
      input.current.multiple = !detail.noteId && !detail.one
      input.current.click()
    }
    window.addEventListener(PHOTOS_EVENT, ask)
    return () => window.removeEventListener(PHOTOS_EVENT, ask)
  }, [])

  React.useEffect(() => () => stop.current?.abort(), [])

  // Gone on to something else (another note selected, something said in Ask Slatebox): the question does not stay over it.
  React.useEffect(() => {
    if (!asking || !designHere()) return undefined
    const later = () => setAsking(null)
    const look = setInterval(() => {
      const on = engine.getSelectedNodes?.() ?? []
      if (on.length && !on.some((node) => asking.ids.includes(node.id ?? node.options?.id))) later()
    }, 400)
    window.addEventListener(PHOTO_WORDS_LATER, later)
    return () => { clearInterval(look); window.removeEventListener(PHOTO_WORDS_LATER, later) }
  }, [asking, engine])

  // Paste. A photo on the clipboard is the canvas's own when nobody is typing (pasteOrder.mjs says which came last, the
  // photo or notes copied here).
  React.useEffect(() => {
    const order = createPasteOrder({ target: document, slate: engine })
    const paste = (event) => {
      if (event.defaultPrevented || !order.ours(event.target)) return
      const files = filesIn(event.clipboardData).filter((file) => /^image\//.test(file.type) && !/svg/.test(file.type))
      if (!files.length || !order.photoWins(files)) { order.pasteNotes(event); return }
      event.preventDefault()
      event.stopImmediatePropagation()
      live.current.run(files)
    }
    document.addEventListener('paste', paste, true)
    return () => { document.removeEventListener('paste', paste, true); order.stop() }
  }, [engine])

  // Drop. Files never leave the page here: without this the browser opens the photo in the canvas's place.
  React.useEffect(() => {
    const area = body.current
    if (!area) return undefined
    const noteUnder = (event) => {
      try { return pictureNoteAt(engine.nodes.allNodes, engine.clientToWorld({ x: event.clientX, y: event.clientY })) } catch { return null }
    }
    let shown = ''
    const move = (event) => {
      if (!holdsFiles(event)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      // how many files is readable while they are dragged; what they are, only on drop
      const one = Array.from(event.dataTransfer.items ?? []).filter((item) => item.kind === 'file').length <= 1
      const note = one ? noteUnder(event) : null
      const key = note ? String(note.id ?? note.options.id) : 'canvas'
      if (key === shown) return
      shown = key
      const frame = area.getBoundingClientRect()
      const box = note?.svgGroup?.node?.getBoundingClientRect?.()
      setOver(box ? { left: box.left - frame.left, top: box.top - frame.top, width: box.width, height: box.height } : {})
    }
    const clear = () => { shown = ''; setOver(null) }
    const leave = (event) => { if (!area.contains(event.relatedTarget)) clear() }
    const drop = (event) => {
      if (!holdsFiles(event)) return
      event.preventDefault()
      event.stopPropagation()
      clear()
      const files = filesIn(event.dataTransfer)
      const note = files.length === 1 ? noteUnder(event) : null
      live.current.run(files, note ? { noteId: note.id ?? note.options.id } : { at: engine.clientToWorld({ x: event.clientX, y: event.clientY }) })
    }
    area.addEventListener('dragenter', move, true)
    area.addEventListener('dragover', move, true)
    area.addEventListener('dragleave', leave, true)
    area.addEventListener('drop', drop, true)
    window.addEventListener('dragend', clear)
    return () => {
      area.removeEventListener('dragenter', move, true)
      area.removeEventListener('dragover', move, true)
      area.removeEventListener('dragleave', leave, true)
      area.removeEventListener('drop', drop, true)
      window.removeEventListener('dragend', clear)
    }
  }, [engine, body])

  // Good news leaves by itself; a problem stays until it is closed.
  React.useEffect(() => {
    if (!said || said.bad) return undefined
    const timer = setTimeout(() => setSaid(null), 4000)
    return () => clearTimeout(timer)
  }, [said])

  const pick = (event) => {
    const files = [...event.target.files]
    event.target.value = '' // eslint-disable-line no-param-reassign
    if (files.length) run(files, { noteId: wanted.current.noteId ?? null, logoOn: wanted.current.logoOn ?? null, onDone: wanted.current.done ?? null })
  }
  const next = () => { typed.current = {}; setAsking((held) => (held && held.at + 1 < held.ids.length ? { ...held, at: held.at + 1 } : null)) }
  const describe = (id, words) => {
    // (one logo on every size of a design is described once)
    const notes = (asking.alike ?? [id]).map(byId).filter((note) => note && !note.options.isLocked)
    if (notes.length && words.trim()) updateNode((node) => [altPackage(node.options, words)], notes)
    next()
  }
  const later = () => {
    typed.current = {}
    try { sessionStorage.setItem(NO_ALT, '1') } catch { /* asked again next time */ }
    setAsking(null)
  }

  // One small card at a time, in one place: how far, then what went wrong, then the words. On a computer it stands above the
  // canvas's own row (Undo, agents, zoom and +), on a phone under the header.
  const place = { position: 'absolute', left: '50%', transform: 'translateX(-50%)', zIndex: 5, width: 'max-content', maxWidth: 'calc(100% - 24px)', ...(phone ? { top: 12 } : { bottom: 76 }) }
  // (on a phone, Ask Slatebox leaves a short strip of the canvas: the question about the words waits until that is closed)
  const talking = useAtomValue(conversationOpen) && phone && designHere()
  const asked = asking && !talking && byId(asking.ids[asking.at])
  // The foot of the screen has one owner (bottom-popups.mjs): while this card is up, a suggestion's card waits for it.
  const up = Boolean(work || said?.bad || asked)
  const turn = useBottomTurn('photos', up)
  // The note bar steps out of its way (StyleBar.jsx): the photos just added are selected, so both come at once.
  React.useLayoutEffect(() => { window.dispatchEvent(new Event(PHOTO_CARD_MOVED)) }, [up, turn, Boolean(work), said, asking])
  return (
    <>
      {designHere() && <SizesCard slate={slate} place={place} />}
      <input ref={input} type="file" accept={PHOTO_ACCEPT} hidden onChange={pick} data-photo-input="" aria-hidden="true" tabIndex={-1} />
      {over && (
        <div data-photo-drop={over.width ? 'replace' : 'add'} aria-hidden="true" style={{ position: 'absolute', inset: 0, zIndex: 5, pointerEvents: 'none' }}>
          <div style={{ position: 'absolute', border: '2px dashed #0b57d0', borderRadius: 10, background: 'rgba(11, 87, 208, 0.08)', ...(over.width ? { left: over.left - 4, top: over.top - 4, width: over.width + 8, height: over.height + 8 } : { inset: 10 }) }} />
          <Paper elevation={3} sx={{ ...place, px: 2, py: 1, borderRadius: 5, fontSize: 14 }}>{over.width ? 'Drop to replace this picture' : 'Drop photos to add them'}</Paper>
        </div>
      )}
      {!over && turn && work && (
        <Paper elevation={3} data-photo-card={'top' in place ? 'top' : 'foot'} data-photo-progress="" sx={{ ...place, display: 'flex', alignItems: 'center', gap: 1.5, pl: 2, pr: 1, py: 0.75, borderRadius: 2, fontSize: 14 }}>
          <CircularProgress size={20} variant={work.total > 1 && work.done ? 'determinate' : 'indeterminate'} value={(work.done / work.total) * 100} aria-hidden="true" />
          <span role="status">{progressLine(work)}</span>
          <Button size="small" sx={{ minHeight: 44 }} onClick={() => { stop.current?.abort(); setWork(null) }}>Cancel</Button>
        </Paper>
      )}
      {!over && turn && !work && said?.bad && (
        <Paper elevation={3} data-photo-card={'top' in place ? 'top' : 'foot'} data-photo-problem="" role="alert" sx={{ ...place, width: 'min(440px, calc(100% - 24px))', display: 'flex', alignItems: 'flex-start', gap: 1, pl: 2, pr: 0.5, py: 0.5, borderRadius: 2, fontSize: 14 }}>
          <div style={{ flex: 1, minWidth: 0, padding: '12px 0', maxHeight: 200, overflowY: 'auto', overflowWrap: 'anywhere' }}>{said.words.map((words) => <p key={words} style={{ margin: 0 }}>{words}</p>)}</div>
          <IconButton aria-label="Close" sx={{ width: 44, height: 44 }} onClick={() => setSaid(null)}><CloseIcon fontSize="small" /></IconButton>
        </Paper>
      )}
      <span role="status" data-photo-said="" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }}>{said && !said.bad ? said.words.join(' ') : ''}</span>
      {!over && turn && !work && !said?.bad && asked && <WordsCard key={asking.ids[asking.at]} place={place} picture={asked.options.image} held={typed.current[asking.ids[asking.at]] ?? altOf(asked.options)} onType={(words) => { typed.current[asking.ids[asking.at]] = words }} at={asking.at} of={asking.ids.length} onSave={(words) => describe(asking.ids[asking.at], words)} onClose={later} />}
    </>
  )
}

/** held: the words it opens with; onType(words): what is written so far. */
export function WordsCard({ place, picture, held, at, of, onSave, onClose, onType }) {
  const [words, setWords] = React.useState(held)
  const id = React.useId()
  return (
    <Paper component="form" elevation={3} data-photo-card={'top' in place ? 'top' : 'foot'} data-photo-words="" aria-label="Describe the photo" sx={{ ...place, width: 'min(460px, calc(100% - 24px))', p: 1, borderRadius: 2, display: 'grid', gridTemplateColumns: '44px minmax(0, 1fr) auto 44px', alignItems: 'center', gap: 1,
      // the smallest phones: room for the whole hint
      '@media (max-width:359.95px)': { columnGap: 0.5, pr: 0.5, '& [type=submit]': { minWidth: 44, px: 0.5 } } }}
      onSubmit={(event) => { event.preventDefault(); onSave(words) }}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}>
      <img src={picture} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 6, display: 'block' }} />
      <div style={{ minWidth: 0 }}>
        <label htmlFor={id} style={{ display: 'block', fontSize: 12, lineHeight: 1.4 }}>What does it show?{of > 1 ? ` (${at + 1} of ${of})` : ''}</label>
        <InputBase id={id} value={words} onChange={(event) => { setWords(event.target.value); onType?.(event.target.value) }} placeholder="For screen readers" fullWidth inputProps={{ maxLength: PHOTO_RULES.altLength, style: { padding: '2px 0', fontSize: 16 } }} />
      </div>
      <Button type="submit" size="small" sx={{ minHeight: 44 }}>{words.trim() ? 'Save' : 'Skip'}</Button>
      <IconButton aria-label="Not now" sx={{ width: 44, height: 44 }} onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
    </Paper>
  )
}

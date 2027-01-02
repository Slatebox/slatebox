import React from 'react'
import AddIcon from '@mui/icons-material/Add'
import CropSquareIcon from '@mui/icons-material/CropSquare'
import TitleIcon from '@mui/icons-material/Title'
import HorizontalRuleIcon from '@mui/icons-material/HorizontalRule'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline'
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import DrawIcon from '@mui/icons-material/Draw'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import ContentPasteIcon from '@mui/icons-material/ContentPaste'
import ShapeMaker from '../shapes/ShapeMaker'
import { noteBase, plainNoteIsSticky } from '../node/addNote'
import defaultShapes from '../node/defaultShapes'
import addNote from '../node/addNote'
import { Sheet } from './parts'
import { loadBoardsRows } from '../library/libraryBus'
import { PHONE_MORE_TOOLS } from '../../common/phoneView.mjs'
import { lazyInside as lazy } from '../../common/guarded'
import { designHere } from '../../../api/common/photos/flag.mjs'
import { iconPaint, newIconLook, shapedLook } from '../../../api/common/note-style.mjs'
import { askForPhotos } from '../photos/photoBus'
import { askNotesClipboard, notesWereCopied } from '../clipboard/clipboardBus'

// The sheet's Boards and starters row: its own chunk, fetched when the sheet opens.
const BoardsRow = lazy(() => loadBoardsRows().then((m) => ({ default: m.BoardsRow })))
BoardsRow.what = 'Boards and starters'

// The sticky note's outline, as the other tools' icons are drawn (a line, the text's own color).
const StickyIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden><path d={defaultShapes.find((s) => s.key === 'stickyNote').path} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
)

/**
 * "+ Add" on a phone: the tool dock folded into the bottom bar. A tap opens a sheet of what
 * can be added; the new note is selected, so its own bar is there to style it.
 * `simple`: a touch phone (phoneView.mjs, 2026-12-03) adds notes, text, comments and the plain shapes; lines, the
 * pen, custom shapes and boards wait for a larger screen, and the sheet says so once.
 * `holding`: a visitor has just joined a board and this screen's write access to the room is on its way: "+ Add"
 * waits (busy), and a tap already in the open sheet adds its note the moment the access lands, so nothing is made
 * while the room would not take it (launch check 2026-12-05: a phone's first note after Join to edit never went live).
 * `onComment`: Comment, which asks for an account first where there is none (useCommentStart.js).
 * `commentOnly`: someone who may comment and not edit gets the Comment button itself, not a sheet with one tool in it.
 */
export default function AddTools({ slate, onAdded, onComment, commentOnly = false, canComment = false, selectedNotes, onShapeNotes, onDraw, simple = false, holding = false }) {
  const [open, setOpen] = React.useState(false)
  const [maker, setMaker] = React.useState(false)
  const [targets, setTargets] = React.useState([])
  const [waiting, setWaiting] = React.useState(null)
  const button = React.useRef(null)
  const add = (shape) => {
    setOpen(false)
    // someone who may only comment: the server puts the bubble on the slate once it is written (comments.start)
    if (shape.key === 'comment' && commentOnly) {
      onComment?.()
      return
    }
    if (holding) {
      setWaiting(shape)
      return
    }
    if (shape.key === 'comment') {
      onComment?.()
      return
    }
    const node = addNote(slate, shape)
    onAdded?.(node, shape)
  }
  React.useEffect(() => {
    if (holding || !waiting) return
    setWaiting(null)
    onAdded?.(addNote(slate, waiting), waiting)
  }, [holding, waiting])
  const shape = (key) => ({ ...defaultShapes.find((s) => s.key === key), key })
  if (commentOnly) {
    return <button type="button" className="sb-add" data-view-comment="" title="Comment" onClick={() => add({ key: 'comment' })}><ChatBubbleOutlineIcon aria-hidden /><span className="sb-add-word">Comment</span></button>
  }
  const ownNotes = (slate?.nodes?.allNodes ?? []).filter((n) => !slate.v2?.governanceOf?.(n.v2))
  const sticky = plainNoteIsSticky(ownNotes, slate?.noteStyle)
  const tools = [
    { key: 'note', name: 'Note', icon: sticky ? <StickyIcon /> : <CropSquareIcon />, shape: sticky ? { ...shape('stickyNote'), key: 'note' } : shape('roundedRect') },
    { key: 'text', name: 'Text', icon: <TitleIcon />, shape: { key: 'addText' } },
    // A page of a design, at its own size (common/addPage.mjs, fetched here).
    ...(designHere() ? [{ key: 'page', name: 'Page', icon: <DescriptionOutlinedIcon />, run: () => import('../../common/addPage.mjs').then((m) => m.default(slate)).catch((err) => console.error('That page could not be added', err)) }] : []),
    // Photos from the phone's library or its camera (the photo layer opens the phone's own picker).
    ...(designHere() ? [{ key: 'photos', name: 'Photos', icon: <ImageOutlinedIcon />, run: askForPhotos }] : []),
    // Notes copied on another slate (or this one), once some were: a slate with nothing on it has no note's menu to paste from.
    ...(open && notesWereCopied() ? [{ key: 'paste', name: 'Paste', icon: <ContentPasteIcon />, run: () => askNotesClipboard('paste') }] : []),
    ...(simple ? [] : [{ key: 'line', name: 'Line', icon: <HorizontalRuleIcon />, shape: shape('line') }]),
    // The Pen: draw freehand with a finger or a stylus (its bar opens at the foot of the canvas).
    ...(onDraw ? [{ key: 'draw', name: 'Draw', icon: <DrawIcon />, draw: true }] : []),
    ...(canComment ? [{ key: 'comment', name: 'Comment', icon: <ChatBubbleOutlineIcon />, shape: { key: 'comment' } }] : []),
    ...(simple ? [] : [{ key: 'custom', name: 'Custom shape', icon: <AutoAwesomeIcon />, maker: true }]),
  ]
  const base = noteBase(ownNotes, slate?.noteStyle)
  return (
    <>
      <ShapeMaker slate={slate} open={maker} onClose={() => setMaker(false)} target={targets.length || 'new'} {...iconPaint(targets.length ? shapedLook(targets[0].options) : newIconLook(base))}
        onApply={(s) => (targets.length && onShapeNotes ? onShapeNotes(targets, s) : add({ key: 'customShape', path: s.d, ...s }))} />
      <button ref={button} type="button" className="sb-add" aria-expanded={open} aria-controls="sb-add-sheet" disabled={holding && !open}
        aria-busy={holding || Boolean(waiting)} title={holding ? 'Joining… one moment' : undefined} onClick={() => setOpen((o) => !o)}>
        <AddIcon aria-hidden />Add
      </button>
      {open && (
        <Sheet id="sb-add-sheet" title="Add to the slate" onClose={() => { setOpen(false); button.current?.focus() }}>
          {!simple && <React.Suspense fallback={null}><BoardsRow onDone={() => setOpen(false)} /></React.Suspense>}
          <div className="sb-add-grid" role="group" aria-label="Add">
            {tools.map((t) => (
              <button key={t.key} type="button" className="sb-btn" disabled={Boolean(t.run && holding)} onClick={() => (t.run ? (setOpen(false), t.run()) : t.draw ? (setOpen(false), onDraw()) : t.maker ? (setTargets(selectedNotes?.() ?? []), setOpen(false), setMaker(true)) : add(t.shape))}>{t.icon}<span>{t.name}</span></button>
            ))}
          </div>
          <div className="sb-label" style={{ marginTop: 14 }}>Shapes</div>
          <div className="sb-shapes" role="group" aria-label="Shapes" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
            {defaultShapes.filter((s) => s.key !== 'line').map((s) => (
              <button key={s.key} type="button" className="sb-btn" aria-label={s.name} title={s.name} onClick={() => add(shape(s.key))}>
                <svg viewBox="0 0 24 24" aria-hidden>{s.iconFill
                  ? <path d={s.path} fill={s.iconFill} stroke="#8a7a2a" strokeWidth="1" style={{ filter: 'drop-shadow(0 1px 1px rgba(0,0,0,.35))' }} />
                  : <path d={s.path} fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.4" />}</svg>
              </button>
            ))}
          </div>
          {simple && <p className="sb-hint">{PHONE_MORE_TOOLS}</p>}
        </Sheet>
      )}
    </>
  )
}

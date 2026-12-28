import React, { Suspense, useLayoutEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import AttachFileIcon from '@mui/icons-material/AttachFile'
import CloseIcon from '@mui/icons-material/Close'
import { fitName } from '../common/fitName.mjs'
import { shownPaste } from '../../api/common/pasted.mjs'
import { lazy } from '../common/guarded'

const PastedText = lazy(() => import('./PastedText'))
PastedText.what = 'The pasted text'

const sized = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${Math.round(bytes / 1024 / 1024 * 10) / 10} MB`)
const ENDING = /\.([a-z0-9]{1,8})$/i
const letters = (name) => (ENDING.exec(name)?.[1] ?? 'file').toUpperCase().slice(0, 5)
const hidden = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }

/** A name cut in its middle, so that its ending is always there to read (common/fitName.mjs). Its place is as wide as the whole name wants, or as there is. */
function Name({ children }) {
  const name = String(children), place = useRef(null), [shown, setShown] = useState(name)
  useLayoutEffect(() => {
    const el = place.current, ink = typeof window.ResizeObserver === 'function' ? document.createElement('canvas').getContext?.('2d') : null
    if (!ink) return setShown(name)
    const fit = () => {
      const { fontWeight, fontSize, fontFamily } = window.getComputedStyle(el)
      ink.font = `${fontWeight} ${fontSize} ${fontFamily}`
      setShown(fitName(name, el.getBoundingClientRect().width, (text) => ink.measureText(text).width - .5))
    }
    const watch = new window.ResizeObserver(fit)
    fit(); watch.observe(el)
    return () => watch.disconnect()
  }, [name])
  return <Box component="span" ref={place} title={name} data-name={name} sx={{ minWidth: 0, overflow: 'hidden', whiteSpace: 'pre', textDecoration: 'inherit', '&::before': { content: 'attr(data-name)', display: 'block', height: 0, overflow: 'hidden', visibility: 'hidden' } }}>{shown}</Box>
}

/** One file: its picture or its kind in letters, its name, and what is beside it. In the talk it has no ×. onRead: a long paste, whose name opens it. */
export function FileChip({ name, picture = null, share = null, onRead = null, children = null }) {
  const shown = <Name>{shownPaste(name)}</Name>
  return <Box data-file-chip={name} sx={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: .75, maxWidth: '100%', minHeight: 36, pl: .5, pr: children ? .25 : 1.25, boxSizing: 'border-box', borderRadius: 2.5, overflow: 'hidden',
    bgcolor: 'shell.selected', color: 'shell.selectedInk', fontSize: 13, fontWeight: 600, lineHeight: 1.2 }}>
    <Box aria-hidden="true" sx={{ flex: 'none', width: '2.15rem', height: '1.75rem', borderRadius: 1.75, overflow: 'hidden', display: 'grid', placeItems: 'center', bgcolor: 'background.paper', color: 'primary.main', fontSize: '.5625rem', fontWeight: 800 }}>
      {picture ? <Box component="img" src={picture} alt="" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : letters(name)}
    </Box>
    {onRead ? <Box component="button" type="button" aria-label={`Read ${shownPaste(name)}`} onClick={onRead} data-read-paste="" sx={{ all: 'unset', minWidth: 0, minHeight: 32, display: 'inline-flex', alignItems: 'center', cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: '3px', '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', borderRadius: 1 } }}>{shown}</Box> : shown}
    {children}
    {share !== null && <Box aria-hidden="true" sx={{ position: 'absolute', left: 0, bottom: 0, height: 3, width: `${Math.round(share * 100)}%`, bgcolor: 'primary.main' }} />}
  </Box>
}

/** Over the box, or the talk, while a file is held over it. */
export const DropHere = ({ sx }) => <Box aria-hidden="true" data-drop-here="" sx={{ position: 'absolute', zIndex: 9, display: 'grid', placeItems: 'center', textAlign: 'center', border: 2, borderStyle: 'dashed', borderColor: 'primary.main', bgcolor: 'background.paper', opacity: .96, fontWeight: 700, pointerEvents: 'none', ...sx }}>Drop it here to send it with your message</Box>

/** The paperclip: the person's own files, any of the kinds taken, several at once. */
export function Paperclip({ files, sx }) {
  const pick = useRef(null)
  return <>
    <Tooltip title="Attach a file"><IconButton aria-label="Attach a file" data-attach="" onClick={() => { files.onOpen?.(); pick.current?.click() }} sx={sx}><AttachFileIcon sx={{ fontSize: 20 }} /></IconButton></Tooltip>
    <input ref={pick} type="file" multiple hidden accept={files.accept} data-attach-input="" onChange={(event) => { const picked = [...event.target.files]; event.target.value = ''; if (picked.length) files.add(picked) }} />
  </>
}

/** The files that go with the next message, in the box over the words (useChatFiles). onWords(text): a paste goes into the box as words instead. */
export default function MessageFiles({ files, inputRef, onWords = null }) {
  const list = useRef({}), [told, setTold] = useState(''), [reads, setReads] = useState(null)
  const remove = (item, index) => {
    const next = files.items[index + 1] ?? files.items[index - 1]
    files.remove(item.key)
    setTold(`${shownPaste(item.name)} removed.`)
    requestAnimationFrame(() => (next ? list.current[next.key] : inputRef.current)?.focus())
  }
  const newest = files.items.at(-1)
  return <>
    {files.items.map((item, index) => <Box role="listitem" key={item.key} data-attached={item.state} sx={{ minWidth: 0, maxWidth: '100%' }}>
      <FileChip name={item.name} picture={item.picture} share={item.state === 'going' ? item.share : null} onRead={item.pasted ? () => setReads(item) : null}>
        {item.state === 'failed' ? <Button size="small" onClick={() => files.retry(item.key)} sx={{ flex: 'none', px: .75, minWidth: 0, color: 'inherit', textDecoration: 'underline' }}>Try again</Button>
          : <Box component="small" sx={{ flex: 'none', fontWeight: 500, fontSize: 12 }}>{item.state === 'going' ? `${Math.round(item.share * 100)}%` : sized(item.size)}</Box>}
        <IconButton ref={(el) => { list.current[item.key] = el }} size="small" aria-label={`Remove ${shownPaste(item.name)}`} onClick={() => remove(item, index)} sx={{ color: 'inherit', width: 32, height: 32, flex: 'none', '@media (max-width:999.98px)': { width: 44, height: 44 } }}><CloseIcon sx={{ fontSize: 16 }} /></IconButton>
      </FileChip>
    </Box>)}
    <Box role="presentation" sx={hidden}><span role="status">{newest?.state === 'ready' ? `${shownPaste(newest.name)} attached.` : told}</span></Box>
    {reads && <Suspense fallback={null}><PastedText name={reads.name} text={reads.pasted} onClose={() => setReads(null)}
      onWords={onWords && (() => { setReads(null); files.remove(reads.key); onWords(reads.pasted.trim()); requestAnimationFrame(() => inputRef.current?.focus()) })} /></Suspense>}
  </>
}

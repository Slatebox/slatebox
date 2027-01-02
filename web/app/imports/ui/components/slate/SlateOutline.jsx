import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { calmMotion, focusNote } from '../../common/note-focus.mjs'
import { onReadingChange, seenReading } from '../../common/seenReading.mjs'

const unseen = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }
const list = { listStyle: 'none', m: 0, p: 0 }

/** The items as a tree: each with what stands inside it. */
function nested(items) {
  const top = [], open = []
  for (const item of items) {
    const one = { ...item, inside: [] }
    open.length = item.depth
    const around = open.at(-1)
    ;(around?.inside ?? top).push(one)
    open.push(one)
  }
  return top
}

/**
 * The whole slate as a list, in reading order (common/seenReading.mjs), beside the canvas: it reads and shows, and changes nothing.
 * The list is one stop of the Tab key; the arrows, Home and End go through it, Enter or a click shows the note on the canvas.
 * The keyboard is on a note, not on a line: whatever others change, it stays on that note.
 */
export default function SlateOutline({ slate }) {
  const engine = slate?.v2 ?? slate
  const [read, setRead] = useState(() => seenReading(slate)), [at, setAt] = useState(null), [chosen, setChosen] = useState([]), [told, setTold] = useState('')
  const box = useRef(null), now = useRef({ read, at })
  const current = read.items.some(({ id }) => id === at) ? at : read.items[0]?.id ?? null
  now.current = { read, at: current }
  const buttonOf = (id) => [...(box.current?.querySelectorAll('[data-outline-note]') ?? [])].find((one) => one.dataset.outlineNote === id)

  const look = useCallback(() => {
    const before = now.current, next = seenReading(slate)
    if (JSON.stringify(next) === JSON.stringify(before.read)) return
    const inList = Boolean(box.current?.querySelector('ul')?.contains(document.activeElement)), ids = new Set(next.items.map(({ id }) => id))
    let to = before.at
    if (!ids.has(to)) {
      const from = before.read.items.findIndex(({ id }) => id === to), rest = before.read.items
      to = [...rest.slice(from + 1), ...rest.slice(0, Math.max(from, 0)).reverse()].find(({ id }) => ids.has(id))?.id ?? next.items[0]?.id ?? null
      // (never its words: it may be one that a board hides again)
      if (inList) setTold('The note you were on is gone.')
    } else setTold('')
    flushSync(() => { setRead(next); setAt(to) })
    if (inList && document.activeElement !== buttonOf(to)) (buttonOf(to) ?? box.current)?.focus({ preventScroll: true })
  }, [slate])

  useEffect(() => {
    const stop = onReadingChange(slate, look, 300, 1000)
    look()
    return stop
  }, [slate, look])

  // the note selected on the canvas is marked here, and the list begins at it; the keyboard stays where it is
  useEffect(() => {
    const mark = (notes) => {
      const ids = (notes ?? []).map((note) => String(note.options?.id ?? note.id))
      setChosen(ids)
      if (ids.length && !box.current?.querySelector('ul')?.contains(document.activeElement)) setAt(ids[0])
    }
    mark(engine?.getSelectedNodes?.())
    return engine?.onSelectionChange?.(mark)
  }, [engine])

  // opened: the keyboard goes into the list, unless it has been moved on by then
  useEffect(() => {
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => {
      const panel = box.current?.closest('aside')
      if (document.activeElement === panel || document.activeElement === document.body) buttonOf(now.current.at)?.focus()
    }))
    return () => cancelAnimationFrame(frame)
  }, [])

  const show = (id) => {
    // (a board is no note: its first lane is shown)
    const there = read.items.slice(read.items.findIndex((one) => one.id === id)).find((one) => engine.nodes.one(one.id))
    const go = () => focusNote(engine, there?.id, { reduced: calmMotion() })
    setAt(id)
    // (the list has just said its name)
    if (engine.withoutAnnouncements) engine.withoutAnnouncements(go); else go()
  }
  const onKeyDown = (event) => {
    const { items } = read, from = items.findIndex(({ id }) => id === current)
    const to = { ArrowDown: from + 1, ArrowUp: from - 1, Home: 0, End: items.length - 1 }[event.key]
    if (to === undefined || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    event.stopPropagation()
    const id = items[Math.max(0, Math.min(items.length - 1, to))]?.id
    setAt(id)
    buttonOf(id)?.focus()
  }

  const tree = useMemo(() => nested(read.items), [read])
  const line = (item) => {
    const { id, words, says, depth, heading, inside } = item, selected = chosen.includes(id), tail = says.slice(words.length + 2)
    const button = (
      <Box component="button" type="button" data-outline-note={id} tabIndex={id === current ? 0 : -1} aria-current={selected || undefined}
        onFocus={() => setAt(id)} onClick={() => show(id)}
        sx={{ display: 'block', width: '100%', minHeight: { xs: 44, sm: 32 }, px: 1, py: 0.75, border: 0, borderRadius: 1, bgcolor: selected ? 'action.selected' : 'transparent', color: 'text.primary', font: 'inherit',
          fontWeight: heading ? 600 : 400, textAlign: 'start', overflowWrap: 'anywhere', cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' }, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: '-2px' } }}>
        {words}{tail && <><Box component="span" sx={unseen}>, </Box><Box component="span" sx={{ display: 'block', fontSize: 13, fontWeight: 400, color: 'text.secondary' }}>{tail}</Box></>}
      </Box>
    )
    return (
      <li key={id}>
        {heading ? <Box component={`h${Math.min(6, depth + 3)}`} sx={{ m: 0, font: 'inherit' }}>{button}</Box> : button}
        {inside.length > 0 && <Box component="ul" role="list" sx={{ ...list, ml: 1, pl: 1, borderInlineStart: 1, borderColor: 'divider' }}>{inside.map(line)}</Box>}
      </li>
    )
  }

  return (
    <Box ref={box} data-slate-outline="" sx={{ px: 1, pb: 2, fontSize: 15, lineHeight: 1.4 }}>
      <Typography variant="body2" color="text.secondary" sx={{ px: 1, pb: 1, overflowWrap: 'anywhere' }}>{read.title}: {read.count}</Typography>
      <Box component="ul" role="list" aria-label={read.title} onKeyDown={onKeyDown} sx={list}>{tree.map(line)}</Box>
      <Box role="status" sx={unseen}>{told}</Box>
    </Box>
  )
}

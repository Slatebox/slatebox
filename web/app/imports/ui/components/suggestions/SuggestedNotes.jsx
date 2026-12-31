// The changes that are shown on their notes (suggestedNote.mjs): the one somebody points at, and where a note has only one, that one
// without pointing (note-suggestions.mjs onItsNote). A note in motion, or one this person has in hand or writes in, is shown as it is.
import React, { useEffect, useRef, useState } from 'react'
import { agentColor } from '../agentPresenceAtoms.mjs'
import { onItsNote } from '../../../api/common/note-suggestions.mjs'
import { previewOf, showSuggested, withoutOutline, writesIn } from '../../common/suggestedNote.mjs'

const TICK = 200

function OnItsNote({ engine, row, about }) {
  const change = JSON.stringify([row.item.kind, row.item.changes])
  useEffect(() => showSuggested(engine, row.item, agentColor(row.colorIndex)), [engine, row.itemId, change, about]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/** groups: noteRows; pointed: the id of the item somebody points at, or null; onChange(): a note changed. */
export default function SuggestedNotes({ engine, groups, pointed = null, onChange }) {
  const [now, setNow] = useState({}) // each note: how it is, and whether it stands still and in nobody's hand
  const tell = useRef(onChange)
  tell.current = onChange
  const ids = groups.map(({ nodeId }) => nodeId).join()
  useEffect(() => {
    let last = {}
    const read = () => {
      const held = new Set((engine?.getSelectedNodes?.() ?? []).map(({ id }) => id)), next = {}
      for (const id of ids.split(',')) {
        const o = engine?.getNode?.(id)?.options
        if (!o) continue
        const about = JSON.stringify([o.x, o.y, o.width, o.height, o.rotate, o.text, o.backgroundColor, o.fontColor, o.borderColor, o.shape])
        next[id] = { about, still: !last[id] || last[id].about === about, held: held.has(id), writes: writesIn(engine, id), asked: Boolean(previewOf(engine, id)) }
      }
      const same = JSON.stringify(next) === JSON.stringify(last)
      last = next
      if (!same) { setNow(next); tell.current?.() }
    }
    read()
    const timer = setInterval(read, TICK)
    return () => clearInterval(timer)
  }, [engine, ids])
  // One outline round a note: that of the row pointed at, else of its first row (they lie on each other, and the last one's color won).
  const others = groups.flatMap(({ rows }) => { const own = rows.find(({ itemId }) => itemId === pointed) ?? rows[0]; return rows.filter((one) => one !== own).map(({ itemId }) => itemId) })
  useEffect(() => withoutOutline(others), [others.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  return groups.map((group) => {
    const row = onItsNote(group, pointed, (id) => Boolean(now[id]?.held), (id) => writesIn(engine, id)), its = now[group.nodeId]
    // (what this person asked for waits on the note, conversation-preview.mjs: it is what they look at, unless they point at a row)
    return row && its?.still && (!its.asked || row.itemId === pointed) ? <OnItsNote key={group.nodeId} engine={engine} row={row} about={its.about} /> : null
  })
}

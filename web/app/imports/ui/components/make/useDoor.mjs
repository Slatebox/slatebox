import { useEffect, useMemo, useState } from 'react'
import { DOOR, firstMakes, makeOf, makesHere, makesIn } from '../../../api/common/make/list.mjs'
import { readMake } from '../../../api/common/make/read.mjs'
import { madeHere, readMade } from '../../../api/common/make/made.mjs'
import { designHere } from '../../../api/common/design/flag.mjs'
import { infographicsHere } from '../../../api/common/infographics/flag.mjs'
import { infographicStartChipHere } from '../../../api/common/start-goals.mjs'

const stored = () => { try { return window.localStorage } catch { return null } }
/** What this server has, for the list's `when`. */
export const doorHas = () => ({ designs: designHere(), infographics: infographicsHere() && infographicStartChipHere() })
/** What this person made last, newest first: their account's and this browser's, one of each kind. */
export const madeLast = (user) => {
  const all = [...readMade(user?.profile?.made), ...madeHere(stored())].sort((a, b) => b.at - a.at)
  return all.filter((one, i) => all.findIndex(({ id }) => id === one.id) === i).slice(0, 8)
}

/**
 * The state of "What should we make?", the same on the page, on the card and in the pane: which filter, what is picked (tag),
 * what the words say, and the choices in their order. The words that name a thing bring it, and what goes with it, to the
 * first row; the rest stay where they are and the grid keeps its size. across: how many stand in a row; count: how many show.
 */
export default function useDoor({ text = '', member = false, user = null, count = 8, across = 4, group: opened = 'all', tag: picked = null, everything = false }) {
  const on = useMemo(doorHas, [])
  const [group, setGroup] = useState(opened)
  const [all, setAll] = useState(everything)
  useEffect(() => { if (everything) setAll(true) }, [everything])
  const [tag, setTag] = useState(picked)
  const made = useMemo(() => madeLast(user), [user?.profile?.made])
  // read a moment after the last key
  const [said, setSaid] = useState(text)
  useEffect(() => { if (text === said) return undefined; const timer = setTimeout(() => setSaid(text), 200); return () => clearTimeout(timer) }, [text, said])
  const read = useMemo(() => readMake(said, { tag }), [said, tag])
  const kinds = read.kinds.filter((id) => makesHere(on).includes(makeOf(id)))
  const base = group === 'all' ? (all ? makesIn('all', on) : firstMakes({ made, on, member, count })) : makesIn(group, on)
  const first = makeOf(kinds[0])
  let rows = base
  if (first && !tag && group === 'all') {
    const fits = [...new Set([...kinds, ...first.also])].map(makeOf).filter((row) => row && makesHere(on).includes(row)).slice(0, Math.max(kinds.length, across))
    rows = [...fits, ...base.filter((row) => !fits.includes(row))].slice(0, Math.max(base.length, fits.length))
  }
  const last = member || made.length ? made.slice(0, 2).map(({ id }) => id) : []
  const enter = kinds[0] ?? (member && !said.trim() && !tag && group === 'all' ? 'empty' : null)
  return {
    on, group, all, tag, read, rows, kinds, enter, last,
    setGroup: (id) => { setGroup(id); setAll(false) }, seeAll: () => { setGroup('all'); setAll(true) }, setTag,
    has: (id) => id === 'all' || makesIn(id, on).length > 0,
    line: tag ? null : read.line, words: DOOR,
  }
}

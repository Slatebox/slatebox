// A length in a card: typed as people write it ("3", "3 mm", "1/8 in"), in the slate's unit. Enter or leaving it keeps
// it; the arrows step it by 1 mm (5 units with no real size), ten times that with Shift.
import React, { useEffect, useState } from 'react'
import { parseLength } from 'slateboxjs/solid'
import { lengthText, real, unitWord } from '../../../api/common/solids/page.mjs'

/** → slate units, null when it is not a length. `any`: 0 and below too (a place). */
export function readLength(text, space, any = false) {
  const said = String(text).trim(), minus = any && said.startsWith('-'), plain = minus ? said.slice(1).trim() : said
  if (any && /^0+(\.0*)?\s*[a-z]*$/i.test(plain)) return 0
  if (real(space)) { const found = parseLength(plain, space.unit ?? 'mm'); return found ? (found.mm / space.mmPerUnit) * (minus ? -1 : 1) : null }
  const value = Number(plain.replace(/\s*units?$/i, ''))
  return plain && Number.isFinite(value) && value > 0 ? value * (minus ? -1 : 1) : null
}
export const stepOf = (space) => (real(space) ? 1 / space.mmPerUnit : 5)
const inches = (space) => real(space) && /^(in|ft)$/.test(space.unit)
/** A slider's step: half a millimeter, or 1/32 inch on a slate in inches or feet. What lies between is typed. */
export const slideOf = (space) => (real(space) ? (inches(space) ? 25.4 / 32 : 0.5) / space.mmPerUnit : 5)
/** The keyboard a phone shows for a length: numbers, or all of it where people type fractions ("1 1/8"). */
export const keysOf = (unit) => (/^(in|ft)$/.test(unit) ? 'text' : 'decimal')

export default function LengthBox({ label, value, space, onValue, disabled = false, any = false, placeholder = '', min = 0.01, max = 5000, words = null, hint }) {
  const shown = value === null ? '' : lengthText(value, space)
  const [text, setText] = useState(shown)
  const [bad, setBad] = useState(false)
  useEffect(() => { setText(shown); setBad(false) }, [shown])
  const keep = () => {
    if (text.trim() === shown) { setBad(false); return }
    if (words && (!text.trim() || words.test(text.trim()))) { onValue(null); return }
    const next = readLength(text, space, any)
    if (next === null || next > max || (!any && next < min)) { setBad(true); return }
    setBad(false)
    onValue(next)
  }
  const keys = (event) => {
    if (event.key === 'Enter') { event.preventDefault(); keep() }
    if (event.key === 'Escape' && text !== shown) { event.preventDefault(); event.stopPropagation(); setText(shown); setBad(false) }
    const way = { ArrowUp: 1, ArrowDown: -1 }[event.key]
    if (way && value !== null) { event.preventDefault(); const next = value + way * stepOf(space) * (event.shiftKey ? 10 : 1); if (any || next >= min) onValue(Math.min(max, next)) }
  }
  return (
    <span className="sb-length" data-bad={bad ? '' : undefined}>
      <input type="text" inputMode={keysOf(real(space) ? space.unit : '')} aria-label={label} aria-invalid={bad || undefined} aria-describedby={hint} value={text} placeholder={placeholder} disabled={disabled}
        onChange={(event) => setText(event.target.value)} onKeyDown={keys} onBlur={keep} onFocus={(event) => event.target.select()} enterKeyHint="done" />
      <i aria-hidden>{unitWord(space)}</i>
      {bad && <em role="alert">{real(space) ? 'Type a length, such as 3 mm' : 'Type a number'}</em>}
    </span>
  )
}

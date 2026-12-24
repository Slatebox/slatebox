// The one question about real size: how wide one note is in real life. Every other size follows from it. When the slate
// already has thicknesses, a new size asks once whether they stay as they measure or grow with the drawing.
import React, { useId, useLayoutEffect, useRef, useState } from 'react'
import { hasRealSize, isUnit, mmPerUnitFor, parseLength, UNITS } from 'slateboxjs/solid'
import { keptThickness, lengthText, real } from '../../../api/common/solids/page.mjs'
import { sizePlans } from './sizePlans.mjs'
import { Sheet } from '../stylebar/parts'
import { keysOf } from './LengthBox'

const UNIT_NAMES = { mm: 'mm', cm: 'cm', m: 'meters', in: 'inches', ft: 'feet' }
const FOR_EXAMPLE = { mm: '120', cm: '12', m: '1.2', in: '4 1/2', ft: '2' }
const LAST = 'slatebox:solid-unit'
const lastUnit = () => { try { const unit = localStorage.getItem(LAST); if (isUnit(unit)) return unit } catch { /* none kept */ } return /-(US|LR|MM)$/i.test(globalThis.navigator?.language || '') ? 'in' : 'mm' }

const FIRST = 'How wide is this in real life?'

/**
 * onPlan(plan) → a promise of true once it is saved, false when it was refused (whoever refused it says why).
 * onAsks(question): what it asks now, for a sheet whose title it is (a phone's).
 */
export default function SolidSize({ note, space, slate, onPlan, onDone, onAsks }) {
  const [unit, setUnit] = useState(space.mmPerUnit ? space.unit : lastUnit())
  const [text, setText] = useState(real(space) ? lengthText(note.width, space) : '')
  const [bad, setBad] = useState('')
  const [ask, setAsk] = useState(null)
  const busy = useRef(false)
  const [saving, setSaving] = useState(false)
  const label = useId(), help = useId()
  const name = String(note.text ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)

  const asks = ask ? `Keep thickness ${ask.words === 'as it is' ? ask.words : `at ${ask.words}`}, or scale it with the drawing?` : FIRST
  useLayoutEffect(() => { onAsks?.(asks) }, [asks]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (next, keep) => {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    setBad('')
    try {
      const plans = await sizePlans(slate, next, keep)
      for (const plan of plans) if ((await onPlan(plan)) === false) { setBad('The size could not be saved. Try again.'); return }
      try { localStorage.setItem(LAST, next.unit) } catch { /* not kept */ }
      onDone()
    } catch (error) {
      // A size that takes a thickness past what a slate can hold is refused with the reason: it is said here, and the
      // other answer, or another size, is still there to give.
      setBad(error?.reason || error?.message || 'The size could not be set. Try again.')
    } finally { busy.current = false; setSaving(false) }
  }
  const submit = (event) => {
    event.preventDefault()
    const length = parseLength(text, unit)
    const scale = length && mmPerUnitFor(note.width, length.value, length.unit)
    if (!length) { setBad('Type a length, such as 120 mm or 4 1/2 in.'); return }
    if (!scale) { setBad('That is outside what a slate can hold.'); return }
    const next = { v: 1, mmPerUnit: scale, unit: length.unit }
    // The same size in another unit changes no thickness: nothing to ask.
    const same = hasRealSize(space) && Math.abs(scale / space.mmPerUnit - 1) < 1e-9
    const words = same ? '' : keptThickness(slate, space)
    if (words) setAsk({ next, words })
    else save(next, 'proportions')
  }

  if (ask) return (
    <div className="sb-solid-size">
      <h2>{asks}</h2>
      <p>Widths and places change size either way.</p>
      {bad && <p className="sb-error" role="alert">{bad}</p>}
      <div className="sb-solid-row">
        {bad && <button type="button" className="sb-quiet sb-solid-back" onClick={() => { setAsk(null); setBad('') }}>Another size</button>}
        <button type="button" className="sb-quiet" disabled={saving} onClick={() => save(ask.next, 'proportions')}>Scale it</button>
        <button type="button" className="sb-primary" autoFocus disabled={saving} onClick={() => save(ask.next, 'thickness')}>{ask.words === 'as it is' ? 'Keep it' : `Keep ${ask.words}`}</button>
      </div>
    </div>
  )
  return (
    <form className="sb-solid-size" onSubmit={submit}>
      <h2 id={label}>{asks}</h2>
      <p id={help}>{name ? <><b>{name}</b>, from left to right. </> : 'The chosen note, from left to right. '}Every other size follows from it.</p>
      <div className="sb-solid-ask">
        <input type="text" inputMode={keysOf(unit)} autoFocus aria-labelledby={label} aria-describedby={help} aria-invalid={Boolean(bad) || undefined} placeholder={FOR_EXAMPLE[unit]} value={text}
          onChange={(event) => { setText(event.target.value); setBad('') }} onFocus={(event) => event.target.select()} />
        <select aria-label="Unit" value={unit} onChange={(event) => setUnit(event.target.value)}>{UNITS.map((each) => <option key={each} value={each}>{UNIT_NAMES[each]}</option>)}</select>
        <button type="submit" className="sb-primary" disabled={!text.trim() || saving}>Set size</button>
      </div>
      {bad && <p className="sb-error" role="alert">{bad}</p>}
    </form>
  )
}

/** The same on a phone: a sheet whose title is what is asked. */
export function SizeSheet({ onClose, ...size }) {
  const [asks, setAsks] = useState(FIRST)
  return <Sheet title={asks} onClose={onClose}><SolidSize {...size} onAsks={setAsks} /></Sheet>
}

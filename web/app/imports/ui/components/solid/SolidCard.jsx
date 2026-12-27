// What is chosen, in 3D's words: solid, hole or flat, how thick, how high, how large. Every number nobody set says it is
// automatic and what it came to; one tap sets it or gives it back. The same card is in 2D (More, Thickness and holes)
// and in a phone's foot, where a slider takes the place of small handles.
import React, { useId, useState } from 'react'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { boxPlan, fieldPlan, formPlan, formWords, kindPlan, lengthWords, offered, real, shapeGroups } from '../../../api/common/solids/page.mjs'
import { plainBackground } from '../../../api/common/svg-values.mjs'
import LengthBox, { slideOf } from './LengthBox'

const KINDS = Object.freeze([['add', 'Solid'], ['cut', 'Hole'], ['flat', 'Flat']])

/** The same in one sentence, for someone who only looks. */
export function saysOf(card, space) {
  if (card.kind === 'mixed') return 'Some of these are solid and some are not.'
  if (card.kind === 'flat') return 'Flat: drawn on top, with no thickness.'
  if (card.kind === 'cut') return card.depth.value === null ? 'A hole, all the way through.' : `A hole, ${lengthWords(card.depth.value, space)} deep.`
  if (card.thickness.value === null) return 'Solid.'
  const raised = card.base.value ? `, raised by ${lengthWords(card.base.value, space)}` : ''
  if (card.across !== null) return `A cylinder, ${lengthWords(card.across, space)} wide and ${lengthWords(card.thickness.value, space)} high${raised}.`
  return `${card.stands === 'box' ? 'A box' : 'Solid'}, ${lengthWords(card.thickness.value, space)} ${card.stands ? 'high' : 'thick'}${raised}${card.width === null ? '' : `, ${sizeOnly(card.width, space)} × ${lengthWords(card.height, space)} across`}.`
}
/** How large it is at a glance: a cylinder or a box as it stands, any other note as it is drawn. */
export const trueSize = (card, space) => (card.stands && card.thickness.value !== null
  ? `${sizeOnly(card.across ?? card.width, space)} × ${sizeOnly(card.across ?? card.height, space)} × ${lengthWords(card.thickness.value, space)}` : `${sizeOnly(card.width, space)} × ${lengthWords(card.height, space)}`)
const sizeOnly = (value, space) => lengthWords(value, space).replace(/ [a-z]+$/, '')

/** The slider's far end: enough to go well past what it is, on a round number. */
export function reach(value, space) {
  const least = real(space) ? 20 / space.mmPerUnit : 120
  return Math.min(5000, Math.max(least, (value ?? 0) * 3))
}

function Field({ label, children, about, onAutomatic }) {
  return (
    <div className="sb-solid-field">
      <span className="sb-solid-name">{label}</span>
      {children}
      {(about || onAutomatic) && <span className="sb-solid-about">{about}{onAutomatic && <button type="button" className="sb-solid-auto" onClick={onAutomatic}>Make automatic</button>}</span>}
    </div>
  )
}

const options = (list) => list.map(([word, said]) => <option key={word} value={word}>{said}</option>)
/** Its body and surface: two lists of one size, side by side, and right under them what is not to be seen here. */
function FormChoice({ card, onPlan }) {
  const { form } = card
  return (
    <div className="sb-solid-form" role="group" aria-label="Shape and surface">
      {[['body', 'Shape'], ['surface', 'Surface']].map(([part, label]) => (
        <label key={part}><span>{label}</span>
          <select value={form[part] === undefined ? 'mixed' : form[part] ?? ''} onChange={(event) => onPlan(formPlan(form, part, event.target.value || null))}>
            {form[part] === undefined && <option value="mixed" disabled>Mixed</option>}
            <option value="">Automatic</option>
            {part === 'body' ? shapeGroups(form.body).map(([name, list]) => <optgroup key={name} label={name}>{options(list)}</optgroup>) : options(offered(part, form[part]))}
          </select>
        </label>
      ))}
      <div role="status">{formWords(card).map(({ text, now }) => <p key={text} className="sb-solid-line" data-now={now ? '' : undefined}>{text}</p>)}</div>
    </div>
  )
}

export default function SolidCard({ card, space, editable, phone = false, title = true, place = true, onPlan, onHold, onGroup }) {
  const [more, setMore] = useState(false)
  const [held, setHeld] = useState(null)
  const name = useId()
  const { ids, kind } = card
  const field = kind === 'cut' ? 'depth' : 'thickness'
  const set = (which) => (value) => onPlan(fieldPlan(ids, which, value === null ? null : Math.round(value * 1e4) / 1e4, card))
  const tall = kind === 'cut' ? 'Depth' : card.stands ? 'Height' : 'Thickness'
  const thickness = held ?? (kind === 'cut' ? card.depth.value : card.thickness.value)
  const most = reach(kind === 'cut' ? card.depth.value : card.thickness.value, space)
  const slide = (value) => { setHeld(value); onHold?.(ids, { [field]: value }) }
  // Whole steps, and never nothing at all.
  const step = slideOf(space), stepped = (value) => Math.max(step, Math.round(value / step) * step)
  const arrows = (event) => {
    const way = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key]
    if (way) { event.preventDefault(); slide(Math.min(most, stepped((thickness ?? most) + way * step))) }
  }
  const letGo = () => { if (held === null) return; onHold?.(null); set(field)(held); setHeld(null) }

  // On a phone what nobody set is said beside the name, and one tap gives a set number back.
  const own = kind === 'cut' ? !card.depth.through : !card.thickness.auto, unset = kind === 'cut' ? 'All the way through' : 'Automatic'
  const automatic = phone && editable && (kind === 'add' || kind === 'cut') && (own
    ? <button type="button" className="sb-solid-auto sb-solid-value" onClick={() => set(field)(null)}>{kind === 'cut' ? unset : 'Make automatic'}</button>
    : <span className="sb-solid-value">{unset}</span>)

  return (
    <section className="sb-solid-card" aria-labelledby={title ? name : undefined} aria-label={title ? undefined : 'Thickness and holes'} data-phone={phone ? '' : undefined}>
      {title && <header>
        {card.color && <i aria-hidden style={{ background: plainBackground(card.color, 'transparent') }} />}
        <h2 id={name}>{card.name}</h2>
        {automatic}
      </header>}
      {!editable ? <p className="sb-solid-says">{saysOf(card, space)}</p> : <>
      <div className="sb-solid-kinds" role="radiogroup" aria-label="In 3D it is">
        {KINDS.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={kind === key} onClick={() => { if (kind !== key) onPlan(kindPlan(ids, key, card)) }}>{label}</button>)}
      </div>

      {phone && !title && automatic}
      {phone && (kind === 'add' || kind === 'cut') && (
        <div className="sb-solid-slide">
          <input type="range" aria-label={tall} min={0} max={most} step="any" value={thickness ?? most}
            aria-valuetext={thickness === null ? 'All the way through' : lengthWords(thickness, space)}
            onKeyDown={arrows} onChange={(event) => slide(stepped(Number(event.target.value)))} onPointerUp={letGo} onKeyUp={letGo} onBlur={letGo} />
          <LengthBox label={tall} value={thickness === null ? null : Math.round(thickness * 1e4) / 1e4} space={space} words={kind === 'cut' ? /^(all the way )?through$/i : null}
            placeholder={kind === 'cut' && card.depth.through ? 'Through' : card[field].mixed ? 'Mixed' : ''} onValue={(value) => (value !== null || kind === 'cut') && set(field)(value)} />
        </div>
      )}

      {!phone && kind === 'add' && <>
        <Field label={tall} about={card.thickness.auto ? 'Automatic' : ''} onAutomatic={!card.thickness.auto ? () => set('thickness')(null) : null}>
          <LengthBox label={tall} value={card.thickness.value} space={space} placeholder={card.thickness.mixed ? 'Mixed' : ''} onValue={(value) => value !== null && set('thickness')(value)} />
        </Field>
        <Field label="Raised by" about={card.base.auto ? `Automatic${card.rests ? `: ${card.rests}` : ''}` : ''} onAutomatic={!card.base.auto ? () => set('base')(null) : null}>
          <LengthBox any label="Raised by" value={card.base.value} space={space} min={-5000} placeholder={card.base.mixed ? 'Mixed' : ''} onValue={(value) => value !== null && set('base')(value)} />
        </Field>
      </>}
      {!phone && kind === 'cut' && (
        <Field label="Depth" about={card.cutsNothing ? 'It cuts nothing yet. Put it over a solid note.' : card.depth.through ? 'All the way through' : ''} onAutomatic={null}>
          <LengthBox label="Depth" value={card.depth.value} space={space} placeholder={card.depth.mixed ? 'Mixed' : 'Through'} words={/^(all the way )?through$/i} onValue={set('depth')} />
          {!card.depth.through && <button type="button" className="sb-solid-auto" onClick={() => set('depth')(null)}>All the way through</button>}
        </Field>
      )}
      {kind === 'add' && <FormChoice card={card} onPlan={onPlan} />}
      {kind === 'flat' && <p className="sb-solid-line">It stays drawn on top, and is left out of files.</p>}

      {place && !phone && ids.length === 1 && card.width !== null && kind !== 'mixed' && <>
        <button type="button" className="sb-solid-more" aria-expanded={more} onClick={() => setMore(!more)}><span>Size and place</span>
          {!more && <b>{trueSize(card, space)}</b>}<ExpandMoreIcon aria-hidden /></button>
        {more && card.across !== null && <p className="sb-solid-line">The cylinder is {lengthWords(card.across, space)} wide: the short side of its drawing.</p>}
        {more && <div className="sb-solid-pairs">
          {[['width', 'Width'], ['height', 'Depth across'], ['x', 'X'], ['y', 'Y']].map(([key, label]) => (
            <label key={key}><span>{label}</span><LengthBox label={label} any={key === 'x' || key === 'y'} value={card[key]} space={space} min={2} max={key === 'x' || key === 'y' ? 1e6 : 5000}
              onValue={(value) => value !== null && onPlan(boxPlan(ids[0], key, Math.round(value * 1e4) / 1e4))} /></label>
          ))}
        </div>}
      </>}
      </>}
      {editable && onGroup && (card.joinable || card.grouped) && (
        <button type="button" className={card.grouped ? 'sb-quiet sb-solid-wide' : 'sb-primary sb-solid-wide'} onClick={() => onGroup(!card.grouped)}>{card.grouped ? 'Take apart' : 'Make one part'}</button>
      )}
      {editable && card.uneven && <p className="sb-solid-line">They touch at different heights, so they stay separate parts. Give them the same thickness and height to make them one.</p>}
      {card.locked && <p className="sb-solid-line">Locked. Unlock it in 2D to change it.</p>}
    </section>
  )
}

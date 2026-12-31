// What an agent suggests, said beside the slate as it would be if kept: whose it is, what it changes, the size it comes
// to, and Keep or Discard. A person can look at the slate as it is now and back again; nothing is kept that is not shown.
import React from 'react'
import { real, sizeWords } from '../../../api/common/solids/page.mjs'

/** offer: the session's onSuggestion. */
export default function SolidOffer({ offer, editable, onAnswer, onShow }) {
  const { label, sets, yes = 'Keep', says, more, shown, keep, size, space } = offer
  const comes = shown && size && real(space) ? `${sizeWords(size.x, size.y, size.z, space)} in all.` : ''
  // (a change that is still being drawn, or that cannot be, is never called shown)
  const stands = !shown ? 'This is the slate as it is now.' : keep === 'ready' ? `Shown as it would be if ${editable ? 'you keep it' : 'kept'}. ${comes}`
    : keep === 'drawing' ? 'This change is being drawn.' : `This change can’t be shown in 3D right now.${editable ? ' You can still keep it, or look at it in 2D.' : ''}`
  return (
    <section className="sb-solid-offer" aria-labelledby="sb-solid-offer" data-solid-offer={shown ? 'shown' : 'waiting'}>
      <div role="status">
        <h2 id="sb-solid-offer">{label}</h2>
        <p>{stands}{shown && sets ? ` ${sets}` : ''}{more > 0 ? ` ${more} more after this.` : ''}</p>
      </div>
      <div className="sb-solid-row">
        {shown ? <>
          <button type="button" className="sb-quiet" onClick={() => onShow(false)}>As it is now</button>
          {editable && <button type="button" className="sb-quiet" onClick={() => onAnswer('discard')}>Discard</button>}
          {editable && <button type="button" className="sb-primary" aria-disabled={keep === 'drawing' || undefined} aria-label={keep === 'drawing' ? undefined : says} onClick={() => { if (keep !== 'drawing') onAnswer('keep') }}>{keep === 'drawing' ? 'Showing the change…' : yes}</button>}
        </> : <button type="button" className="sb-primary" onClick={() => onShow(true)}>See it</button>}
      </div>
    </section>
  )
}

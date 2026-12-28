import React, { useEffect, useMemo, useRef, useState } from 'react'

// Over the scene editor's stage: which shape it is seen in, for a video of it. Wide is the presentation as it is shown. Tall and
// square are the video's own picture (ShapedStage.jsx, fetched when one is chosen first).
const SHAPES = [['wide', 'Wide'], ['tall', 'Tall'], ['square', 'Square']]
const NOT_LOADED = 'This could not be loaded. Check your connection and try again.'

/** → { shape, choose, shaped: what the stage needs ({ page, lay, Over }) or null, covered, cover, failed } */
export function useShape(load = () => import('./ShapedStage')) {
  const [{ shape, shaped, failed }, setSeen] = useState({ shape: 'wide', shaped: null, failed: false }), [covered, cover] = useState(true), asked = useRef('wide')
  useEffect(() => () => { asked.current = null }, [])
  const choose = async (next) => {
    asked.current = next
    if (next === 'wide') { setSeen({ shape: next, shaped: null, failed: false }); return }
    const got = await load().then(({ shapedAs }) => shapedAs(next)).catch(() => null)
    // (another one was chosen meanwhile)
    if (asked.current === next) setSeen((was) => (got ? { shape: next, shaped: got, failed: false } : { ...was, failed: true }))
  }
  return { shape, shaped, failed, covered, cover, choose }
}
/** What a video does to a step in this shape, in one line: one that would be too small to read there becomes a few. small: the steps where that did not help. */
export function sayShaped(from, index, shape, small = []) {
  const pictures = from.filter((k) => k === index).length
  if (!pictures) return `A ${shape} video leaves this step out: it is too much to read there.`
  if (small.includes(index)) return 'Its words are too small for a phone. Show less in this step.'
  return pictures > 1 ? `In a ${shape} video this step is ${pictures} pictures. This is the first.` : ''
}

export default function SceneShapes({ seen: { shape, shaped, failed, covered, cover, choose }, box, deck, slate, index }) {
  const laid = useMemo(() => (shaped && deck && slate ? shaped.lay(deck, slate) : null), [shaped, deck, slate])
  const said = failed ? NOT_LOADED : laid ? sayShaped(laid.from, index, shape, laid.small) : ''
  return (
    <div className="sb-scene-shapes" style={box}>
      <div role="group" aria-label="Shape of the picture">
        {SHAPES.map(([id, name]) => <button key={id} type="button" aria-pressed={shape === id} onClick={() => choose(id)} data-scene-shape={id}>{name}</button>)}
      </div>
      {shape === 'tall' && <button type="button" className="sb-scene-covered" aria-pressed={covered} onClick={() => cover(!covered)} data-scene-covered="">What apps cover</button>}
      <p role="status">{said}</p>
    </div>
  )
}

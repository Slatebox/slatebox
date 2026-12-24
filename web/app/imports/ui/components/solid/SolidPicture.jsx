// 3D where the browser has no WebGL2, or lost it twice: the picture the engine draws in software, from four sides, with
// the same cards beside it. There is nothing to press in a picture, so its parts are in a list.
import React, { useEffect, useRef, useState } from 'react'
import { learn } from '../../../api/common/solids/page.mjs'

export default function SolidPicture({ engine, slate, shown, view, known, onKnown, chosen, onChoose, session }) {
  const box = useRef(null)
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const [tick, setTick] = useState(0)
  // Changes reach the page's session as in 3D; the view that would draw them is not there, so the picture is asked again.
  useEffect(() => {
    const now = session.current
    if (!now) return undefined
    now.onChange = () => setTick((n) => n + 1)
    return () => { now.onChange = null }
  }, [session])
  useEffect(() => {
    let live = true
    const now = slate(), { clientWidth = 1200, clientHeight = 800 } = box.current ?? {}, k = Math.min(2, window.devicePixelRatio || 1)
    if (!now) return undefined
    engine.build({ slate: now }).then((build) => { if (live) onKnown(learn(null, build)) }).catch(() => {})
    engine.picture({ slate: shown(), view, width: Math.round(Math.min(2400, clientWidth * k)), height: Math.round(Math.min(1800, clientHeight * k)) })
      .then(({ png }) => { if (live) { setFailed(false); setUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(new Blob([png], { type: 'image/png' })) }) } }, () => { if (live) setFailed(true) })
    return () => { live = false }
  }, [view, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  const parts = [...(known?.parts.values() ?? [])]
  const holes = known?.cuts ?? []
  return (
    <div className="sb-solid-picture" ref={box}>
      {url && !failed && <img src={url} alt={`The slate in 3D, seen from the ${view}`} />}
      {failed && <p role="alert">The picture could not be drawn. The downloads still work.</p>}
      {parts.length + holes.length > 0 && <label className="sb-solid-pick"><span>Change</span>
        <select value={chosen[0] ?? ''} onChange={(event) => onChoose(event.target.value ? [event.target.value] : [])}>
          <option value="">Choose a note</option>
          {parts.map((part) => <option key={part.id} value={part.noteIds[0]}>{part.name}</option>)}
          {holes.map((cut, i) => <option key={cut.noteId} value={cut.noteId}>{cut.name || `Hole ${i + 1}`}</option>)}
        </select></label>}
    </div>
  )
}

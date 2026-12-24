// Thickness and holes in 2D: the note bar's More has it, and it is the card 3D shows (SolidCard). It reads the slate as
// 3D does, so what is automatic says what it comes to, without going to 3D. Loaded when it is opened.
import React, { useEffect, useMemo, useState } from 'react'
import { VIEW_EVENT, cardOf, learn } from '../../../api/common/solids/page.mjs'
import '../stylebar/bar.css'
import './solid.css'
import { carryOut, solidEngine } from './here.mjs'
import { liveSlate } from './liveSlate.mjs'
import SolidCard from './SolidCard'

export default function SolidNotePanel({ slate, nodes, phone = false }) {
  const v2 = slate.v2 ?? slate
  const live = useMemo(() => liveSlate(v2), [v2])
  const [known, setKnown] = useState(null)
  const [failed, setFailed] = useState('')
  const [turn, setTurn] = useState(0)
  // The bar draws again whenever these notes change, by anyone.
  const print = JSON.stringify(nodes.map(({ options }) => [options.id, options.solidKind, options.solidThickness, options.solidDepth, options.solidBase, options.solidForm, options.xPos, options.yPos, options.width, options.height]))
  useEffect(() => {
    let here = true
    live.changed(null)
    solidEngine().build({ slate: live.get() }).then((build) => { if (here) setKnown(learn(null, build)) }, (error) => { if (here) setFailed(error?.code ? error.message : '') })
    return () => { here = false }
  }, [print, turn, live])
  const change = (plan) => carryOut(slate, plan).then(() => setFailed(''), (error) => setFailed(error?.reason || error?.message || 'That could not be changed.')).finally(() => setTurn((n) => n + 1))
  const card = cardOf(nodes.map((node) => node.options), known)
  return (
    <div className="sb-solid-in-2d">
      <SolidCard card={card} space={known?.space ?? { mmPerUnit: null, unit: 'mm' }} title={false} place={false} phone={phone} editable onPlan={change} />
      {failed && <p className="sb-error" role="alert">{failed}</p>}
      <button type="button" className="sb-quiet sb-solid-see" onClick={() => window.dispatchEvent(new CustomEvent(VIEW_EVENT, { detail: '3d' }))}>See it in 3D</button>
    </div>
  )
}

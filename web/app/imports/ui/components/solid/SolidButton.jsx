// 2D | 3D, in the canvas's zoom control: the one thing of 3D that comes with a slate (Canvas.jsx loads it where this
// server has 3D on). It is a way of looking, so everyone has it, a reader and a guest too, and it moves nobody else's
// screen. In 3D the control holds 3D's own buttons instead of 2D's: fit, the angle and the layers.
// All the rest (SolidStage: the view, its engine, the cards) is fetched when a person first asks for 3D.
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { VIEW_EVENT, address3d, asks3d, viewKey } from '../../../api/common/solids/page.mjs'
import { lazy } from '../../common/guarded'
import { engineBeside } from './beside.mjs'
import './solid-button.css'

const load = () => { engineBeside(); return import('./SolidStage') }
const SolidStage = lazy(load)
SolidStage.what = '3D'
const typing = (el) => Boolean(el?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="menu"]'))
const stop = (event) => event.stopPropagation()

/** The zoom control the engine draws in the canvas, once it is there (it comes in a part of its own). */
function useZoomControl(element) {
  const [control, setControl] = useState(null)
  useEffect(() => {
    if (!element) return undefined
    const find = () => setControl(element.querySelector(':scope > .slatebox-zoom-slider'))
    find()
    const watch = new MutationObserver(find)
    watch.observe(element, { childList: true })
    return () => watch.disconnect()
  }, [element])
  return control
}

export default function SolidButton({ slate, frame, feed, editable = false, canExport = false, copyable = false, phone = false, onOpen, ...rest }) {
  const element = slate?.v2?.element ?? null
  const control = useZoomControl(element)
  // null: 2D; 'loading': 3D is on its way over a slate that can still be used; 'open'
  const [state, setState] = useState(null)
  const [tools, setTools] = useState(null)
  const chosen = useRef(0)
  chosen.current = frame?.ids?.length ?? 0
  const now = useRef(null)
  now.current = state

  const address = useCallback((on) => window.history.replaceState(window.history.state, '', address3d(window.location.href, on)), [])
  const go = useCallback((to) => {
    if (to === '3d' && !now.current) { setState('loading'); address(true) }
    if (to === '2d' && now.current) leave.current?.()
  }, [address])
  // The stage goes back in its own time (the camera settles first), then says it is gone.
  const leave = useRef(null)
  const gone = useCallback(() => { leave.current = null; setTools(null); setState(null); address(false); onOpen?.(false) }, [address, onOpen])
  const ready = useCallback(() => { setState('open'); onOpen?.(true) }, [onOpen])

  useEffect(() => { if (asks3d(window.location.search)) go('3d') }, [go])
  useEffect(() => {
    const asked = (event) => go(event.detail === '2d' ? '2d' : '3d')
    const key = (event) => {
      const to = viewKey(event)
      if (!to || chosen.current || event.defaultPrevented || typing(event.target)) return
      event.preventDefault()
      go(to)
    }
    window.addEventListener(VIEW_EVENT, asked)
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener(VIEW_EVENT, asked); window.removeEventListener('keydown', key) }
  }, [go])

  if (!element) return null
  const loading = state === 'loading'
  const side = (to, on) => (
    <button type="button" className="sb-solid-side" aria-pressed={on} aria-label={to === '3d' ? (loading ? 'Opening 3D' : '3D') : '2D'}
      aria-keyshortcuts={to === '3d' ? 'Shift+3' : 'Shift+2'} aria-busy={to === '3d' && loading ? true : undefined}
      title={loading ? 'Opening 3D' : to === '3d' ? 'See this slate in 3D (Shift+3)' : 'Back to 2D (Shift+2)'}
      onPointerEnter={() => { if (to === '3d') load().catch(() => {}) }} onClick={() => go(to)}>{to.toUpperCase()}</button>
  )
  // A phone's column has room for one button: the way to the other one.
  const buttons = (
    <div className="sb-solid-switch" data-solid-switch="" data-phone={phone ? '' : undefined} role="group" aria-label="2D or 3D"
      onPointerDown={stop} onMouseDown={stop} onTouchStart={stop} onDoubleClick={stop}>
      {state === 'open' && tools}
      {phone ? side(state ? '2d' : '3d', false) : <span className="sb-solid-sides">{side('2d', !state)}{side('3d', Boolean(state))}</span>}
    </div>
  )
  return <>
    {createPortal(buttons, control ?? element)}
    <span role="status" aria-live="polite" className="sb-solid-said">{loading ? 'Opening 3D' : state === 'open' ? '3D' : ''}</span>
    {state && <Suspense fallback={null}>
      <SolidStage slate={slate} frame={frame} feed={feed} editable={editable} canExport={canExport} copyable={copyable} phone={phone}
        leave={leave} setTools={setTools} onReady={ready} onClose={gone} {...rest} />
    </Suspense>}
  </>
}

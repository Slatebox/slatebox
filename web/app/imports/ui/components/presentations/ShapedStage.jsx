// The scene editor's stage in a video's shape (tall or square): the presentation laid out and framed as the video has it
// (video/room.mjs, sceneFrame.mjs), with the words said over it and what apps cover. Fetched when somebody chooses such a shape.
import React, { useEffect, useRef } from 'react'
import { solidsHere } from '../../../api/common/solids/flag.mjs'
import { facesReady, writeSaid } from './video/closing.mjs'
import { COVERED, SHAPES } from './video/plan.mjs'
import { laidFor } from './video/room.mjs'

/** → { shape, page, Over, lay(deck, slateJSON, told) } for LiveStage's `shaped`: laidFor's answer for the deck it plays */
export async function shapedAs(shape) {
  await facesReady()
  const pen = document.createElement('canvas').getContext('2d')
  return { shape, page: SHAPES[shape].page, Over, lay: (deck, slateJSON, told = null) => ({ shape, ...laidFor({ deck, notes: (typeof slateJSON === 'string' ? JSON.parse(slateJSON) : slateJSON)?.nodes ?? [], told, solid: solidsHere(), pen }, shape) }) }
}

/** What a video has over a step: its words, and, where that is asked for, the parts that TikTok and YouTube Shorts lay their own buttons over. */
function Over({ laid: { shape, page, footOf, lines }, at, scale, covered }) {
  const canvas = useRef(null), line = lines[at], text = line?.written ? line.said : ''
  useEffect(() => {
    const el = canvas.current, by = scale * (window.devicePixelRatio || 1)
    el.width = Math.round(page.w * by); el.height = Math.round(page.h * by)
    writeSaid(el.getContext('2d'), text, { page, scale: by, foot: footOf(text) })
  }, [text, page, footOf, scale])
  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, zIndex: 9, pointerEvents: 'none' }}>
      <canvas ref={canvas} data-shaped-words={text} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      {covered && shape === 'tall' && COVERED.map((part) => <div key={JSON.stringify(part)} data-shaped-covered="" style={{ position: 'absolute', ...part, background: 'rgba(214, 60, 48, .42)' }} />)}
    </div>
  )
}

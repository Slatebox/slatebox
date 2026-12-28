// An embed while its slate opens: the same mark and line as the slate's own page, until its first note can be seen. An
// embed showed neither, so a large slate was an empty frame in the other site's page while it was drawn (1.5 s on a slow
// computer), and one that could not open stayed empty: that is said too, with Try again.
//
// Its own component, so the canvas is not rendered again while its notes are being drawn.
import React, { useLayoutEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import SlateLoading from './SlateLoading'
import StartStalled from './StartStalled'

/** Whether something of the slate can be seen: a note, on a canvas that is shown (a board's waits until it stands), or all there is of an empty slate. */
const shows = (element, drawn) => element.style.visibility !== 'hidden' && (drawn || Boolean(element.querySelector('[data-node-id]')))

/** `canvas`: a ref to the slate's element; `drawn`: all of it stands; `stalled`: true, or the line that says why it did not open. */
export default function EmbedOpening({ canvas, drawn, stalled = false }) {
  const [seen, setSeen] = useState(false)
  useLayoutEffect(() => {
    const element = canvas.current
    if (seen || !element) return undefined
    // At once, not in React's next turn: the notes are drawn in slices that the browser goes on with before any other task
    // (boot-slices.mjs, scheduler.yield), so on a slow computer the line stood over a large slate until its last note.
    const look = () => { if (shows(element, drawn)) flushSync(() => setSeen(true)) }
    const notes = new MutationObserver(look), shown = new MutationObserver(look)
    notes.observe(element, { childList: true, subtree: true })
    shown.observe(element, { attributes: true, attributeFilter: ['style'] })
    if (shows(element, drawn)) setSeen(true)
    return () => { notes.disconnect(); shown.disconnect() }
  }, [canvas, drawn, seen])
  if (seen) return null
  return <>
    <SlateLoading fill={false} />
    {stalled && !drawn && <StartStalled fill={false} small {...(stalled !== true && { line: stalled })} />}
  </>
}

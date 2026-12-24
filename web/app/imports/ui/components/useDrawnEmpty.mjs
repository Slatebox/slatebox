import { useEffect, useRef, useState } from 'react'

/**
 * Whether the slate's canvas holds no note, watched as its drawing changes (null until it is known).
 * The drawing is read for its notes only when a note's drawing comes or goes, so editing is not slowed.
 */
export default function useDrawnEmpty(liveNodes) {
  const [empty,setEmpty]=useState(null)
  const read=useRef(liveNodes)
  read.current=liveNodes
  useEffect(() => {
    const canvas=document.getElementById('slateCanvas')
    if (!canvas || typeof MutationObserver!=='function') return undefined
    let frame=0, drawn=null
    // Read again whenever the notes drawn change in number: a Keep drawn in place replaces the preview's
    // notes with the slate's own without the canvas ever being empty in between.
    const check=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
      const now=canvas.querySelectorAll('g[data-node-id]').length
      if (now===drawn) return
      drawn=now
      setEmpty(!now || !read.current().some(node=>!node?.options?.isComment))
    })}
    const observer=new MutationObserver(check)
    observer.observe(canvas,{childList:true,subtree:true})
    check()
    return () => {observer.disconnect();cancelAnimationFrame(frame)}
  }, [])
  return empty
}

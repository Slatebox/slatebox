import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { talkAutoStep } from '../../../api/common/start-interview.mjs'

// Something made within the first exchange (growth tick 61): what a start talk does next on its own, counted down a
// second at a time. Shared by the start conversation on a slate (useStartTalk.js) and the start page's "Talk it through"
// (StartInterview.jsx): a question nobody answers asks for the plan after a short wait, and a plan nobody builds is
// built after a countdown (talkAutoStep has the rules). Typing, a tap, Not yet or Change something holds it (hold()).
// go(step) does the step: { kind: 'plan' | 'build', turnId, seconds }.
// A question also stops for good, for the rest of the talk, once the person touches it, points at it or brings the keyboard
// to it: `reach` is put on the question and on the box they answer in. The page focusing the box itself does not count.
// Returns { auto: { kind, left } | null, going, hold, reach } (going: something is about to happen by itself, from the first moment).
export default function useTalkAuto({ turns, waiting = null, error = null, refusal = null, built = false, typing = false, go }) {
  // the turn the person held (Not yet, Change something, typing): it waits for them
  const [held, setHeld] = useState(null)
  const [touched, setTouched] = useState(false)
  const [left, setLeft] = useState(null)
  const step = talkAutoStep({ turns, waiting, error, refusal, built, held, typing, touched })
  const stepKey = step ? `${step.kind}:${step.turnId}` : null
  const goNow = useRef(go)
  goNow.current = go
  useEffect(() => {
    if (!step) { setLeft(null); return undefined }
    let n = step.seconds
    setLeft(n)
    if (n <= 0) { goNow.current(step); return undefined }
    const timer = setInterval(() => {
      n -= 1
      setLeft(n)
      if (n <= 0) { clearInterval(timer); goNow.current(step) }
    }, 1000)
    return () => clearInterval(timer)
  }, [stepKey])
  const hold = useCallback(() => { if (step) setHeld(step.turnId) }, [stepKey])
  const auto = step && left !== null ? { kind: step.kind, left: Math.max(0, left) } : null
  const asking = useRef(false)
  asking.current = step?.kind === 'plan'
  const reach = useMemo(() => {
    const touch = () => { if (asking.current) setTouched(true) }
    return {
      onPointerDown: touch,
      // a pointer that only happens to lie there as the question appears has not moved
      onPointerMove: (event) => { if (event.movementX || event.movementY) touch() },
      onKeyDown: touch,
      onKeyUp: (event) => { if (event.key === 'Tab') touch() },
      onFocus: (event) => { if (event.target.closest?.('button, a')) touch() },
    }
  }, [])
  return { auto, going: Boolean(step), hold, reach }
}

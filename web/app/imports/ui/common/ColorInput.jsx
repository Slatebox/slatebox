// The browser's own color picker, for every place that has one. What is picked shows while it is picked and is written once,
// as the picker closes (api/client/livePick.mjs says how; begin() says what this one changes). Not controlled, on purpose:
// a new value from outside while the picker is open would close it or move it under the person's hand.
import React from 'react'
import { livePick } from '../../api/client/livePick.mjs'

const HEX = /^#[0-9a-f]{6}$/i
const plain = (value) => (HEX.test(value ?? '') ? value.toLowerCase() : '#000000')

export default function ColorInput({ value, begin, ...rest }) {
  const input = React.useRef(null), pick = React.useRef(null), rested = React.useRef(plain(value))
  const [first] = React.useState(rested.current)
  const latest = React.useRef(begin)
  latest.current = begin
  React.useEffect(() => {
    const el = input.current
    const one = livePick({ onCancel: () => { el.value = rested.current } })
    // (some browsers, and tests, send only the last event: it is a move and the end in one)
    const move = () => one.move(el.value, rested.current, () => latest.current())
    const end = () => { move(); one.end(); rested.current = el.value }
    pick.current = one
    el.addEventListener('input', move)
    el.addEventListener('change', end)
    el.addEventListener('blur', end)
    return () => {
      el.removeEventListener('input', move)
      el.removeEventListener('change', end)
      el.removeEventListener('blur', end)
      one.end() // the bar closed with the picker open: what was chosen stays chosen
    }
  }, [])
  React.useEffect(() => {
    if (pick.current.active()) return
    rested.current = plain(value)
    input.current.value = rested.current
  }, [value])
  return <input {...rest} ref={input} type="color" defaultValue={first} />
}

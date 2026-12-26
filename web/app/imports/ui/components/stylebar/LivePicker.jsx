// The custom color picker itself, with what it does to the notes or the line while it moves (livePick.mjs, tryOn.mjs).
// Fetched when someone opens Custom color, not with the app: the canvas route is eager, and react-colorful 5.9 doubled in
// size (Oklab pickers we do not use).
import React from 'react'
import { RgbaColorPicker } from 'react-colorful'
import rgbToHex from 'rgb-hex'
import { livePick } from '../../../api/client/livePick.mjs'
import { tryOn } from '../../../api/client/tryOn.mjs'

const chosen = ({ r, g, b, a }) => ({ hex: `#${rgbToHex(r, g, b)}`, opacity: Math.round(a * 100) / 100 })

/**
 * slate, packages(hex, opacity): what the color is tried on, as the packages an edit sends, each naming its note (data.id).
 * onUse(hex, opacity): writes it. hold: is given { use(), cancel() } for the buttons beside it. Closed any other way, what
 * was chosen is kept; Escape and Cancel put the color there was back.
 */
export default function LivePicker({ value, start, onChange, slate, packages, onUse, hold }) {
  const now = React.useRef(null)
  now.current = { value, start, onChange, slate, packages, onUse }
  const pick = React.useRef(null)
  React.useEffect(() => {
    const one = livePick({ onCancel: () => now.current.onChange(now.current.start) })
    pick.current = one
    hold.current = { // eslint-disable-line no-param-reassign
      cancel: one.cancel,
      use: () => {
        if (one.active()) one.end()
        else { const { hex, opacity } = chosen(now.current.value); now.current.onUse(hex, opacity) } // several colors made this one, or the same again
      },
    }
    return () => { one.end(); hold.current = null } // eslint-disable-line no-param-reassign
  }, [hold])
  React.useEffect(() => {
    pick.current.move(chosen(value), chosen(start), () => {
      const { slate: on, packages: make, onUse: use } = now.current, look = tryOn(on)
      return { ...look, show: ({ hex, opacity }) => look.show(() => make(hex, opacity)), keep: ({ hex, opacity }) => { look.back(); use(hex, opacity) } }
    })
  }, [value, start])
  return <RgbaColorPicker color={value} onChange={onChange} aria-label="Custom color" />
}

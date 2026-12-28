// The keys between 2D and 3D, the same on the canvas and while presenting.
/** Shift+3 and Shift+2, by the key's place on the keyboard, as Shift changes the character it types. → '3d', '2d' or null */
export function viewKey(event) {
  if (!event?.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return null
  return event.code === 'Digit3' ? '3d' : event.code === 'Digit2' ? '2d' : null
}

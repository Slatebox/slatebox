import { useState } from 'react'
import { ownTray, rememberTray, trayOpen } from '../../api/common/ask-pane.mjs'

/**
 * Whether the tray under Ask Slatebox's message box is open: the person's own choice, kept on this device, else by itself
 * (ask-pane.mjs trayOpen, `state`). peek(true): something pressed in the talk opens it for now, and it is no choice of theirs.
 */
export default function useAskTray(state) {
  const [own, setOwn] = useState(() => ownTray())
  const [peeked, peek] = useState(false)
  return { open: peeked || trayOpen({ ...state, own }), peek, onToggle: (open) => { peek(false); setOwn(rememberTray(open)) } }
}

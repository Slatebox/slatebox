// Whether 3D shows its grid, as this browser was left. A way of looking: it is on no slate, no account and no other screen.
const KEY = 'slatebox.solidGrid'

/** On unless someone here turned it off. */
export const gridOn = () => { try { return window.localStorage.getItem(KEY) !== 'off' } catch { return true } }
export const keepGrid = (on) => { try { window.localStorage.setItem(KEY, on ? 'on' : 'off') } catch { /* storage blocked: for this stay only */ } }

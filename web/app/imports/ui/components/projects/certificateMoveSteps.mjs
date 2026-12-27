// The step of a certificate move this browser tab holds (CertificateMove.jsx): { step: 'bring' } (go to your own
// account) or { step: 'confirm', token, expiresAt } (sign in to the class account and move them there). In
// sessionStorage only, so it dies with the tab; a request past its 15 minutes is no longer held. Pure.
export const MOVE_KEY = 'slatebox:certificate-move'

export function heldMove(storage, now = Date.now()) {
  try {
    const held = JSON.parse(storage?.getItem(MOVE_KEY) || 'null')
    if (!held || typeof held !== 'object' || !['bring', 'confirm'].includes(held.step)) return null
    if (held.step === 'confirm' && (typeof held.token !== 'string' || !(Date.parse(held.expiresAt) > now))) return null
    return held
  } catch {
    return null
  }
}

export function holdMove(storage, value) {
  try {
    if (value) storage?.setItem(MOVE_KEY, JSON.stringify(value))
    else storage?.removeItem(MOVE_KEY)
  } catch { /* storage is blocked: the steps still work in one sitting */ }
}

/** Whether My learning shows the Bring step: this tab holds it, or the address asks for it (?certificates=bring). */
export const bringAsked = (storage, search = '') => heldMove(storage)?.step === 'bring' || new URLSearchParams(search).get('certificates') === 'bring'

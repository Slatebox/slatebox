// What confirming an address offers the rest of the server (./meteor.js binds it at start): the sign-in
// modules it is built on call it back through here, so none of them has to load it first.
const missing = () => { throw new Error('confirm-address is not loaded') }
let bound = null

export const bindConfirmAddress = (api) => { bound = api }

export const confirmAddress = Object.freeze({
  /** A provider vouches for this address: when it was not confirmed, every earlier way in ends first. → whether it did */
  vouched: (...args) => (bound || missing()).vouched(...args),
  /** Ends every way in to an account whose address nobody confirmed, and leaves the address as it is. */
  endWaysIn: (...args) => (bound || missing()).endWaysIn(...args),
  signInWithLink: (...args) => (bound || missing()).signInWithLink(...args),
  /** A new link is about to be sent: the earlier ones stop working. */
  cancelLinks: (...args) => (bound || missing()).cancelLinks(...args),
  requestChange: (...args) => (bound || missing()).requestChange(...args),
  resendChange: (...args) => (bound || missing()).resendChange(...args),
  /** Whether a session may add a way in: signed in, or confirmed it's you, just now. ctx: { userId, tokenHash, tokenWhen } → bool */
  signedInRecently: (...args) => (bound || missing()).signedInRecently(...args),
  /** The account's school (LMS) opens it again: its confirmed address hears. */
  tellSchoolOpens: (...args) => (bound || missing()).tellSchoolOpens(...args),
})

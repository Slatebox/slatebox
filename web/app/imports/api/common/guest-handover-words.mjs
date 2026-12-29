// What the page says once a guest's slates are in their account (guest-handover.mjs brings them, on the server). A file of its
// own, for the page that signs in has it in its first load (imports/api/client/guest-handover.js).

// The page's words once it is done: nothing when there was nothing to bring.
export function handedOverText(moved) {
  if (!Number.isInteger(moved) || moved < 1) return null
  return moved === 1 ? 'The slate you made as a guest is now in your account.' : `The ${moved} slates you made as a guest are now in your account.`
}

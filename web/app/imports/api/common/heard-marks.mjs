// The tab's marks of the board notices written into Ask Slatebox (workshop-notice.mjs firstHearing): where they are, and how
// they go. Apart from the notices themselves, because every page's first load holds the sign-out that clears them.
export const HEARD_KEY = 'slatebox:heard'

// What this page heard, as well: where the browser refuses storage (a private window, a blocked site), each is still said
// once while the page is open. Marks only, as in storage.
export const heardHere = new Map()
export const readStorage = (storage) => {
  try { return typeof storage === 'function' ? storage() : storage } catch { return null } // (a blocked getter throws)
}

/** Signed out, or someone else goes on here: the marks go too (storage: as for firstHearing). */
export function forgetHeard(storage) {
  heardHere.clear()
  try { readStorage(storage)?.removeItem(HEARD_KEY) } catch { /* storage is blocked */ }
}

// Whether a modal dialog is open on the page (shared-link sign-up, 2026-12-13). The growth cards in the canvas's corner
// dock (the viewer card, the save card, the joiner card) wait while one is: a TEST walk found the viewer card armed under
// the "Welcome to Slatebox!" dialog's backdrop, where elementFromPoint at the card was MuiDialog-container, so it could
// not be pressed. A card that waits is never drawn under a backdrop, never said as shown, and never armed there.
//
// A dialog counts while it is in the page and not hidden: a MUI Dialog (its root), or anything that says it is modal
// (role dialog with aria-modal, or role alertdialog). A closed dialog kept mounted carries aria-hidden="true" on its
// root; a popover or menu is not modal (no aria-modal), so the header's menus never hold a card back.
// Pure, apart from the document handed in.

export const DIALOG_SELECTOR = '.MuiDialog-root, [role="dialog"][aria-modal="true"], [role="alertdialog"]'

/** Whether a modal dialog is open in this document (a closed, kept-mounted one does not count). */
export function dialogOpen(doc = globalThis.document) {
  try {
    const found = doc?.querySelectorAll?.(DIALOG_SELECTOR)
    if (!found) return false
    for (const element of found) {
      if (element?.getAttribute?.('aria-hidden') === 'true') continue
      if (element?.closest?.('[aria-hidden="true"]')) continue
      return true
    }
    return false
  } catch {
    return false
  }
}

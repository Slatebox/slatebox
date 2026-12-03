// Installing Slatebox as an app (docs/offline.md) is the person's choice and never offered on its own:
// no toast, no banner, no timer. Everything an install would bring already works in a normal browser
// tab: the service worker (public/sw.js) opens the app and the recent slates with no connection, and
// keeps the app's files for a fast start. The one way in is a quiet "Install app" item in the Help menu
// (HelpMenu.jsx), shown only where the browser can install right now (Chrome and Edge fire
// beforeinstallprompt), on a computer, outside another site's page and not already installed.
// Phones have the Slatebox phone app instead.

/** Whether the Help menu lists "Install app". */
export function installMenuItem({ offered = false, installed = false, framed = false, computer = false } = {}) {
  return Boolean(offered) && !installed && !framed && Boolean(computer)
}

/**
 * Holds the browser's install offer for the menu item. preventDefault keeps the browser from showing
 * its own install bar (a phone's Chrome does); nothing is shown until the person picks Install app.
 * `target` is the window (an EventTarget in tests).
 */
export function holdInstallOffer(target) {
  let held = null
  const listeners = new Set()
  const notify = () => listeners.forEach(listener => listener(held))
  target?.addEventListener?.('beforeinstallprompt', (event) => {
    event.preventDefault()
    held = event
    notify()
  })
  target?.addEventListener?.('appinstalled', () => { held = null; notify() })
  return {
    onInstallOffer(listener) {
      listeners.add(listener)
      listener(held)
      return () => listeners.delete(listener)
    },
    /** Shows the browser's install dialog. Resolves 'accepted' or 'dismissed' (or null with no offer). */
    async installApp() {
      const event = held
      if (!event) return null
      held = null
      notify()
      await event.prompt()
      const choice = await event.userChoice.catch(() => null)
      return choice?.outcome ?? null
    },
  }
}

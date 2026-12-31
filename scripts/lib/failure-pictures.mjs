// Whether a browser test that fails leaves a picture of its page (scripts/playwright.config.mjs).
//
// On an app of this computer: always. On any other address (test.slatebox.com, an install) there are other people's slates,
// names and library items, so only for the files below, which open nothing but what they made themselves and Slatebox's own
// pages, and only when the command names files and all of them are here. Every other file keeps nothing in its results folder:
// Playwright writes the page's text there too (error-context.md). SLATEBOX_FAILURE_PICTURES=on or =off decides it by hand.
export const OWN_PAGES = Object.freeze(['connect-signin', 'guest-sign-in', 'join-live-sync', 'join-race', 'learn-course-finish-line',
  'moon-gallery-save', 'phone-create', 'present-lines', 'retro-dot-vote', 'rooms-join-phone', 'save-after-keep'])

const TAKES_A_VALUE = new Set(['-c', '--config', '-g', '--grep', '--grep-invert'])

/** The files a command names: ['save-after-keep'], or null when something on it could mean other files. args: what follows `test`. */
export function namedFiles(args) {
  const names = []
  for (let i = 0; i < args.length; i += 1) {
    if (TAKES_A_VALUE.has(args[i])) i += 1
    else if (!args[i].startsWith('-')) {
      const name = /(?:^|\/)([\w-]+)\.spec\.mjs(?::\d+){0,2}$/.exec(args[i])?.[1]
      if (!name) return null
      names.push(name)
    }
  }
  return names.length ? names : null
}

const ofThisComputer = (origin) => { try { return /^(localhost|[\w-]+\.localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(new URL(origin).hostname) } catch { return false } }

/** → 'on' or 'off'. origin: SLATEBOX_ORIGIN; without one a file uses its own address, which may be the test site. */
export const failurePictures = ({ origin, args }) => (ofThisComputer(origin) || namedFiles(args)?.every((name) => OWN_PAGES.includes(name)) ? 'on' : 'off')

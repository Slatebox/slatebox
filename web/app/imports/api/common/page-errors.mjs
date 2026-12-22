// A page that broke, as the server is told of it (client/main.html notes it, imports/api/client/page-errors.js sends it,
// server/metrics/page-errors.mjs counts it). Five words and nothing else:
//   how     'page' the whole app went, 'part' one part beside the slate did (ui/common/Beside.jsx), 'script' any other error
//   error   the error's own name, or React's number for it ('React 299'), never its message: that can hold someone's words
//   file    the app's file it came from
//   route   the page's pattern ('/canvas/:id'), never its address
//   build   the version and build the page runs
// MIT, no Meteor, no React (scripts/page-errors.test.mjs).

export const HOWS = Object.freeze(['page', 'part', 'script'])
export const OTHER = 'other'

const NAME = /^[A-Za-z][\w.]{0,39}$/
const FILE = /^(?=.{1,120}$)[\w-]+(?:\.[\w-]+)*(?:\/[\w-]+(?:\.[\w-]+)*){0,9}\.(?:jsx?|mjs|cjs)$/
const BUILD = /^[\w.+-]{1,40}$/

/** The error's name, or 'React 299' for one of React's own in a built app (its message is only a number and a link). */
export function errorName(error) {
  const react = /^Minified React error #(\d{1,4});/.exec(String(error?.message ?? ''))
  if (react) return `React ${react[1]}`
  const name = error?.name
  return typeof name === 'string' && NAME.test(name) ? name : 'Error'
}

// Every fixed word in the app's routes (client/main.jsx, ui/SBRoutes.jsx; the test holds them equal). Anything else in an
// address is somebody's: a slate, a person, a key, a name.
const WORDS = new Set(('account-review admin ai audit branding business c canvas class classes classroom cloud-connect consent copy courses credits '
  + 'device done draw education enroll-account feedback growth i infographics install installed installs integrations join learn library link login '
  + 'login-link lti map messages mine more new oauth p panel phones pick play present pro profile projects recipes recover registration rejoin '
  + 'reset-password results review schools settings sign-in signed-in signup simulate slack slate slates sso start teach team team-move trash updates '
  + 'verify verify-email workshops zoom').split(' '))

/** An address's pattern: its fixed words, and ':id' for everything else. The pattern of a pattern is itself. */
export function routeOf(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) return OTHER
  return `/${path.split(/[?#]/)[0].split('/').filter(Boolean).slice(0, 6).map((part) => (WORDS.has(part) ? part : ':id')).join('/')}`
}

/** A stack's places, first to last: [{ url, line, column }]. Chrome's, Firefox's and Safari's ways of writing one. */
export function framesOf(stack) {
  return String(stack ?? '').split('\n').slice(0, 60).flatMap((row) => {
    const at = /((?:https?:\/)?\/[^\s()@]+?):(\d+):(\d+)\)?\s*$/.exec(row)
    return at ? [{ url: at[1], line: Number(at[2]), column: Number(at[3]) }] : []
  })
}

// A file that loaded on its own (a dynamic import): the browser names it (packages/dynamic-import client.js, sourceURL).
const OWN_FILE = /^(?:https?:\/\/[^/]+)?\/((?:imports|client|enterprise)\/[\w./-]+)$/

/** The file whose code is at a place of the app's one built script, where each file is written as "Name.jsx":[…,function. */
export function fileInScript(text, line, column) {
  let start = 0
  for (let n = 1; n < line; n += 1) {
    start = text.indexOf('\n', start) + 1
    if (!start) return null
  }
  const before = text.slice(0, start + column)
  let found = null
  // (its key is not far above: look back in steps, never through the whole script at once)
  for (let from = before.length; from > 0 && !found; from -= 200000) {
    const names = before.slice(Math.max(0, from - 200200), from).match(/"[\w.-]+\.(?:jsx?|mjs|cjs)":(?=[[f{])/g)
    if (names) found = names.at(-1).slice(1, -2)
  }
  return found
}

/**
 * The app's file a stack comes from. read(url) answers the built script's text (or null): what came with the page is one
 * file, so its places are looked up there. Of those, a component (.jsx) comes before a library under it.
 */
export async function fileOf(stack, read) {
  let first = null
  // (the guard around a part is never what broke)
  const guard = (name) => name.endsWith('Beside.jsx')
  for (const { url, line, column } of framesOf(stack)) {
    const own = OWN_FILE.exec(url)
    if (own) {
      if (guard(own[1])) continue // eslint-disable-line no-continue
      return own[1].replace(/^imports\//, '')
    }
    if (/^https?:/.test(url)) {
      const text = await read(url) // eslint-disable-line no-await-in-loop
      const name = text ? fileInScript(text, line, column) : null
      if (name && !guard(name)) {
        if (name.endsWith('.jsx')) return name
        first ??= name
      }
    }
  }
  return first ?? OTHER
}

/** A report, checked: these five and nothing else, or null. The browser makes it and the server checks it again. */
export function cleanBreak(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !HOWS.includes(raw.how)) return null
  const word = (value, shape) => (typeof value === 'string' && shape.test(value) ? value : OTHER)
  return {
    how: raw.how,
    error: word(raw.error, /^(?:[A-Za-z][\w.]{0,39}|React \d{1,4})$/),
    file: word(raw.file, FILE),
    route: routeOf(raw.route),
    build: word(raw.build, BUILD),
  }
}

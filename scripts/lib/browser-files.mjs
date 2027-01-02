// Which browser test files `npm run browser:all` runs, on what kind of app, and which it does not run and why.
// Every scripts/*.spec.mjs is in by itself: a new file needs a line here only when it cannot use the ordinary app, takes
// longer than MINUTES, or cannot run at all. scripts/browser-all.test.mjs (test:groups) keeps these lists true.
import { readdirSync, readFileSync } from 'node:fs'

/** Files no run can start on one computer without somebody's account. Short, and each says what it needs. */
export const NOT_RUN = Object.freeze({
  'business-upgrade': 'needs a Stripe test account and its test cards',
  'gamma-connect': 'needs a Gamma account and test.slatebox.com, which Gamma sends people back to',
  'gamma-embed': 'needs gamma.app itself, which turns a headless browser away with its bot check',
  'huddle-editors': 'needs a Daily.co video slate and two kept sign-ins',
  'paid-unconfirmed': 'needs a Stripe test account and its test cards',
  'selfhost-upgrade': 'needs an install paired with test.slatebox.com, and Stripe test cards',
})

const AS_CLOUD = Object.freeze({ option: 'cloud-build', why: 'needs a build and a key that make this computer Slatebox Cloud (--cloud-build)' })
/** Files that run when the command is given what they need; without it they are named as not run. */
export const WHEN_GIVEN = Object.freeze({
  'board-appearance-pay': AS_CLOUD,
  'board-appearance-verify': AS_CLOUD,
  'example-preview': AS_CLOUD,
  'start-talk': AS_CLOUD,
  'guest-rollout': { option: 'before', why: 'needs the build before this one (--before)' },
})

/** Files that need another start of the app than the ordinary one (scripts/lib/browser-app.mjs, SETUPS). */
export const SETUP_OF = Object.freeze({
  'access-change': ['relay'],
  'auth-shell': ['sign-in'],
  'board-appearance-pay': ['cloud-key'],
  'board-appearance-verify': ['cloud-key'],
  'example-preview': ['cloud-free'],
  'guest-rollout': ['two-versions'],
  'integrations-community': ['outside-agents'],
  'integrations-default-tab': ['test-address'],
  'invite-connected': ['an-outside-agent'],
  'learn-course-finish-line': ['own-server-plain'],
  'library-journey': ['own-server-plain'],
  'library-states': ['own-server-plain'],
  'oauth-new-person': ['sign-in'],
  'places-discover': ['test-address'],
  'selfhost-options': ['own-server', 'own-server-as-cloud'],
  'shape-pane': ['shapes'],
  'shared-link-signup': ['cloud'],
  'signin-place': ['sign-in'],
  'start-talk': ['cloud-free'],
})

/** One file's time limit, and the files that need more. */
export const MINUTES = 6
export const MINUTES_OF = Object.freeze({
  'access-change': 25,
  'comment-start': 12,
  'crash-guard': 12,
  'guest-start': 10,
  'learn-course-finish-line': 15,
  'learn-course-wrong-retry-all': 15,
  'leave-save': 25,
  'library-builder-fit': 10,
  'library-journey': 15,
  'library-queue': 10,
  'new-typing': 15,
  'offline-edits': 20,
  'one-renderer': 15,
})

/** Files that measure time or frames: they run by themselves, after all the others. */
export const ALONE = Object.freeze(['canvas-handoff-cls', 'course-player-perf', 'gpu-camera', 'library-play-loading', 'new-typing'])

/** Files whose code imports the app's own modules the way Meteor resolves them. */
export const APP_IMPORTS = Object.freeze(['custom-places-card', 'places-import-rows', 'signin-popup-severed'])

const scripts = new URL('../', import.meta.url)
/** The browser test files there are, by name. */
export const browserFiles = (dir = scripts) => readdirSync(dir).filter((name) => name.endsWith('.spec.mjs')).map((name) => name.slice(0, -'.spec.mjs'.length)).sort()

/**
 * What a run does: { run: [{ name, setup, minutes, alone, tag }], left: [{ name, why }] }. given holds the options the
 * command got; only names files to run, all of them when empty.
 */
export function planOf(names, { given = {}, only = [] } = {}) {
  const unknown = only.filter((name) => !names.includes(name))
  if (unknown.length) throw new Error(`no such browser test file: ${unknown.join(', ')}`)
  const run = [], left = []
  for (const name of names) {
    if (only.length && !only.includes(name)) continue
    const why = NOT_RUN[name] ?? (WHEN_GIVEN[name] && !given[WHEN_GIVEN[name].option] ? WHEN_GIVEN[name].why : null)
    if (why) { left.push({ name, why }); continue }
    const setups = SETUP_OF[name] ?? ['usual']
    for (const setup of setups) run.push({ name, setup, tag: setups.length > 1 ? `${name} (${setup})` : name, minutes: MINUTES_OF[name] ?? MINUTES, alone: ALONE.includes(name) })
  }
  return { run, left }
}

/** The names in process.env a file skips itself without: test.skip at the top of the file, before any test. */
export function neededBy(text) {
  const consts = Object.fromEntries([...text.matchAll(/^const (\w+) = [^\n]*?process\.env\.([A-Z_0-9]+)/gm)].map(([, name, env]) => [name, env]))
  const names = new Set()
  for (const [, rule] of text.matchAll(/^test\.skip\(([^'"`\n]*)/gm)) {
    for (const [, env] of rule.matchAll(/!process\.env\.([A-Z_0-9]+)/g)) names.add(env)
    for (const [, name] of rule.matchAll(/!(\w+)/g)) if (consts[name]) names.add(consts[name])
  }
  return [...names].sort()
}
export const textOf = (name, dir = scripts) => readFileSync(new URL(`${name}.spec.mjs`, dir), 'utf8')

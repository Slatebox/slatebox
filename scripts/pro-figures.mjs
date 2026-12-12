#!/usr/bin/env node
// The figures the app's meter and catalogues give Slatebox Pro and Slatebox Business, as one JSON
// document: the one source the marketing site and the docs state and test against.
//
//   node scripts/pro-figures.mjs            print the figures
//   node scripts/pro-figures.mjs --write    write them to web/app/imports/api/pro/pro-figures.json
//   ... --settings <file>                   read Slatebox Cloud's settings for businessCheckout
//   ... --stored <key>=<value> [--from <where>]
//                                           record a value the app stores (not in any settings file), with where it was
//                                           read, in pro-figures-stored.json (claims P2-1, P1-3, P2-7, 2026-12-13)
//
// business.businessCheckout says whether Slatebox Business is bought in the app: true only when the
// settings given name both Business prices (payments.business.monthly / .yearly). Without
// --settings it is false, which is what the committed file says until the owner has made the
// prices in Stripe and the lead regenerates with Cloud's settings. billingBuilt is the older name
// the site's and docs' guards read; it always equals businessCheckout.
//
// The site (data/pro-figures.json) and the docs (scripts/pro-figures.json) keep a copy of that file.
// Their pricing tests compare their pages with their copy, and their copy with figures() here when
// a checkout of the app is beside them (APP_DIR). scripts/pro-figures.test.mjs keeps the app's file
// equal to figures().
//
// freeAgent is the free agent allowance on Slatebox Cloud (web/app/server/metering/agent-allowance.mjs): agent
// requests a day (UTC) with no Pro, for a guest, a member who saved their work and a confirmed member, with the
// deploy settings' metering.agentAllowance when --settings names them. An administrator can change them in the app.
//
// The switches a public claim depends on (claims gaps 2, 2026-12-11), so the site's and the docs' pricing tests refuse
// copy the settings contradict, as they do for businessCheckout. Each is what the settings given say (the code's default
// without --settings): agentsEditDirectly (public.agents.editDirectly: a person may let an agent's edits save at once;
// off, every agent edit is a suggestion held for the person), classroom.enabled and classroom.gradePassback (Google
// Classroom rosters, and scores sent back as draft grades), live.tryMinutes (a free Cloud account's one try of Slatebox
// Live; 0 is no try; read from the settings file: a value an administrator stores in Admin › Listening to calls wins in
// the app, so regenerate with the settings that match it) and mobile.appStoreUrl / playStoreUrl (the store pages, https
// only, null until each listing is live).
//
// Stored values (web/app/imports/api/pro/pro-figures-stored.json): what Slatebox Cloud has in its database, or what the
// owner checked by hand, each with where it came from (`from`), so the figures say what is live. live.tryMinutes reads
// live.allowances.tryMinutes from there (an administrator stores it in Admin › Listening to calls; the settings file
// alone said 0 while Cloud gave 10). miro.configured, microsoft.configured and slack.distributed are the owner's checks
// (the vendor app is registered, works from an outside account, Slack's app is publicly distributed): null until checked.
// figures.sources says where each of these came from: "stored: <from>", "settings" or "default".
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { DEFAULT_METERING, proCreditsInWords } from '../web/app/server/metering/policy.mjs'
import { PRO_PRICES } from '../web/app/imports/api/pro/catalog.mjs'
import { BUSINESS, BUSINESS_PRICES } from '../web/app/imports/api/business/catalog.mjs'
import { businessOnSale } from '../web/app/server/business-billing.mjs'
import { resolveAgentAllowance } from '../web/app/server/metering/agent-allowance.mjs'
import { editDirectlyEnabled } from '../web/app/imports/api/common/agent-settings.mjs'
import { storeLinks } from '../web/app/server/mobile/discovery.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'

export const FIGURES_FILE = join(dirname(fileURLToPath(import.meta.url)), '../web/app/imports/api/pro/pro-figures.json')
export const STORED_FILE = join(dirname(fileURLToPath(import.meta.url)), '../web/app/imports/api/pro/pro-figures-stored.json')

/** The values a figure may take from what is stored (or checked by the owner), and what each may hold. */
export const STORED_KEYS = Object.freeze({
  'live.allowances.tryMinutes': (v) => Number.isInteger(v) && v >= 0 && v <= 120,
  'miro.configured': (v) => v === null || typeof v === 'boolean',
  'microsoft.configured': (v) => v === null || typeof v === 'boolean',
  'slack.distributed': (v) => v === null || typeof v === 'boolean',
})

/** The committed stored values: { key: { value, from } }. */
export const readStored = (file = STORED_FILE) => JSON.parse(readFileSync(file, 'utf8'))

/** "live.allowances.tryMinutes=10" → [key, value]; refuses a key or value the figures do not take. */
export function parseStored(text) {
  const at = String(text).indexOf('=')
  const key = at > 0 ? String(text).slice(0, at) : ''
  if (!Object.hasOwn(STORED_KEYS, key)) throw new Error(`--stored takes one of ${Object.keys(STORED_KEYS).join(', ')}`)
  const raw = String(text).slice(at + 1)
  const value = raw === 'null' ? null : raw === 'true' ? true : raw === 'false' ? false : /^\d+$/.test(raw) ? Number(raw) : raw
  if (!STORED_KEYS[key](value)) throw new Error(`--stored ${key}: ${raw} is not a value it takes`)
  return [key, value]
}

const storedValue = (stored, key) => (stored && Object.hasOwn(stored, key) && STORED_KEYS[key](stored[key]?.value) ? stored[key] : null)

/** Slatebox Pro and Business in the figures people read: prices in cents, credits in plain amounts. */
export function figures(free = DEFAULT_METERING.free, { settings = null, stored = null } = {}) {
  const checkout = Boolean(settings) && businessOnSale(settings)
  const words = proCreditsInWords(free)
  const price = interval => PRO_PRICES.find(p => p.interval === interval).unitAmount
  const seat = interval => BUSINESS_PRICES.find(p => p.interval === interval).unitAmountPerSeat
  return {
    pro: {
      monthCents: price('month'),
      yearCents: price('year'),
      taxExclusive: true,
      credits: {
        // what full use may cost Slatebox a month, in dollars (policy.mjs sizeCredits)
        costDollars: words.costDollars,
        // separate allowances: each is its own amount, never "in any mix"
        draftsPerMonth: words.draftsPerMonth,
        draftsPerDay: words.draftsPerDay,
        voiceHours: words.voiceHours,
        videoHours: words.videoHours,
        voiceMinutes: free.voiceMinutesPerMonth,
        videoMinutes: free.videoMinutesPerMonth,
        sentence: words.sentence,
      },
    },
    freeAgent: freeAgent(settings),
    ...claimSwitches(settings, stored),
    business: {
      monthCentsPerSeat: seat('month'),
      yearCentsPerSeat: seat('year'),
      businessCheckout: checkout,
      billingBuilt: checkout,
      contactLabel: BUSINESS.contactLabel,
      contactUrl: BUSINESS.contactUrl,
    },
  }
}

/** The settings a public claim depends on, as the app reads them (the code's defaults without settings). */
export function claimSwitches(settings = null, stored = null) {
  const stores = storeLinks(settings)
  // the Live try: a stored value wins, as it does in the app (read through the same bounds as the settings)
  const tryStored = storedValue(stored, 'live.allowances.tryMinutes')
  const liveSettings = tryStored ? { ...settings, live: { ...settings?.live, allowances: { ...settings?.live?.allowances, tryMinutes: tryStored.value } } } : settings ?? {}
  const owner = (key) => storedValue(stored, key)?.value ?? null
  const source = (key, fromSettings) => (storedValue(stored, key) ? 'stored: ' + (storedValue(stored, key).from || 'no source given') : fromSettings ? 'settings' : 'default')
  return {
    agentsEditDirectly: editDirectlyEnabled(settings),
    classroom: { enabled: settings?.classroom?.enabled === true, gradePassback: settings?.classroom?.gradePassback === true },
    live: { tryMinutes: liveConfig(liveSettings).allowances.tryMinutes },
    mobile: { appStoreUrl: stores.ios, playStoreUrl: stores.android },
    // the owner's checks of vendor apps (null: not checked yet, so no page may claim them)
    miro: { configured: owner('miro.configured') },
    microsoft: { configured: owner('microsoft.configured') },
    slack: { distributed: owner('slack.distributed') },
    sources: {
      'live.tryMinutes': source('live.allowances.tryMinutes', settings?.live?.allowances?.tryMinutes !== undefined),
      'miro.configured': source('miro.configured', false),
      'microsoft.configured': source('microsoft.configured', false),
      'slack.distributed': source('slack.distributed', false),
    },
  }
}

/** The free agent allowance on Slatebox Cloud, a day (UTC), in the figures people read. */
export function freeAgent(settings = null) {
  const a = resolveAgentAllowance({ deploy: settings?.metering?.agentAllowance })
  return {
    guestPerDay: a.guestPerDay,
    unconfirmedPerDay: a.unconfirmedPerDay,
    memberPerDay: a.memberPerDay,
    sentence: `Free on Slatebox Cloud every day, with no Pro: ${a.memberPerDay} agent requests once you confirm your email, ${a.unconfirmedPerDay} once you save your work, ${a.guestPerDay} as a guest. Past them, Slatebox Pro, a balance or your own key.`,
  }
}

/** The committed figures: the code's, the settings given and the committed stored values. */
export const figuresJson = (options = {}) => JSON.stringify(figures(DEFAULT_METERING.free, { stored: readStored(), ...options }), null, 2) + '\n'

/** argv's --stored pairs (and one --from for them) applied to `stored`. → the new stored values */
export function withStored(argv, stored = readStored(), today = new Date().toISOString().slice(0, 10)) {
  const at = argv.indexOf('--from')
  const from = at > 0 && argv[at + 1] ? argv[at + 1] : 'given on the command line ' + today
  const next = { ...stored }
  argv.forEach((arg, i) => {
    if (arg !== '--stored') return
    const [key, value] = parseStored(argv[i + 1])
    next[key] = { value, from }
  })
  return next
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const argv = process.argv.slice(2)
  const at = argv.indexOf('--settings')
  const settings = at >= 0 && argv[at + 1] ? JSON.parse(readFileSync(argv[at + 1], 'utf8')) : null
  const stored = withStored(argv)
  if (argv.includes('--write')) {
    if (argv.includes('--stored')) writeFileSync(STORED_FILE, JSON.stringify(stored, null, 2) + '\n')
    writeFileSync(FIGURES_FILE, figuresJson({ settings, stored }))
  } else process.stdout.write(figuresJson({ settings, stored }))
}

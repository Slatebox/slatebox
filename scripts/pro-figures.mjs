#!/usr/bin/env node
// The figures the app's meter and catalogues give Slatebox Pro and Slatebox Business, as one JSON
// document: the one source the marketing site and the docs state and test against.
//
//   node scripts/pro-figures.mjs            print the figures
//   node scripts/pro-figures.mjs --write    write them to web/app/imports/api/pro/pro-figures.json
//   ... --settings <file>                   read Slatebox Cloud's settings for businessCheckout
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

/** Slatebox Pro and Business in the figures people read: prices in cents, credits in plain amounts. */
export function figures(free = DEFAULT_METERING.free, { settings = null } = {}) {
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
    ...claimSwitches(settings),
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
export function claimSwitches(settings = null) {
  const stores = storeLinks(settings)
  return {
    agentsEditDirectly: editDirectlyEnabled(settings),
    classroom: { enabled: settings?.classroom?.enabled === true, gradePassback: settings?.classroom?.gradePassback === true },
    live: { tryMinutes: liveConfig(settings ?? {}).allowances.tryMinutes },
    mobile: { appStoreUrl: stores.ios, playStoreUrl: stores.android },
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

export const figuresJson = (options = {}) => JSON.stringify(figures(DEFAULT_METERING.free, options), null, 2) + '\n'

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const at = process.argv.indexOf('--settings')
  const settings = at > 0 && process.argv[at + 1] ? JSON.parse(readFileSync(process.argv[at + 1], 'utf8')) : null
  if (process.argv.includes('--write')) writeFileSync(FIGURES_FILE, figuresJson({ settings }))
  else process.stdout.write(figuresJson({ settings }))
}

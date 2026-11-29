// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// When a recipe pauses itself (3 failed runs in a row, its daily run limit, its owner losing access,
// an integration that needs signing in again, ...), the person it runs for gets one plain email:
// why it paused and how to start it again, with a button to the project's Recipes tab. The email
// is the app's branded layout (web/app/server/email/templates.mjs recipePaused). A pause a person
// or an admin made sends none: they know already. Pure, with injected senders; meteor.js wires the
// real ones (Meteor's Email, when this server has a mail server).
//
//   createPauseMailer({ sendEmail, loadOwner, projectName, appOrigin, logoUrl, log }) → tell(instance, reason, extra)
import { logoUrlFor, recipePaused } from '/server/email/templates.mjs'

// Why it paused and how to start it again, per pause reason (runner.mjs stopInstance, queue.mjs's daily limit).
// {integration}: the integration's name; {limit}: the runs a day it may make.
export const PAUSE_MAIL_WORDS = Object.freeze({
  failures: {
    why: 'Its last 3 runs failed in a row.',
    resume: 'Open its Runs on the project\'s Recipes tab to see what went wrong. Fix that (often a setting, or its access to {integration}), then choose Resume.',
  },
  budget: {
    why: 'It reached its limit of {limit} runs a day.',
    resume: 'It starts again on its own tomorrow. If it runs more often than you need, give it a slower schedule on the project\'s Recipes tab.',
  },
  access: {
    why: 'You no longer have access to the project it keeps up to date.',
    resume: 'A manager of the project can take it over on the project\'s Recipes tab, and from then on it runs for them.',
  },
  sign_in: {
    why: '{integration} needs you to sign in again.',
    resume: 'Sign in to {integration} again on your Integrations page, then choose Resume on the project\'s Recipes tab.',
  },
  grant_revoked: {
    why: 'A permission it used to change things in {integration} was taken back.',
    resume: 'Choose Resume to run it without that change, or allow the change again first.',
  },
  uninstalled: {
    why: 'The Slatebox app was removed from {integration}.',
    resume: 'Add the Slatebox app to {integration} again, then choose Resume.',
  },
  permissions_changed: {
    why: 'What Slatebox may do in {integration} changed.',
    resume: 'Check its permissions on the project\'s Recipes tab, then choose Resume.',
  },
  unknown_recipe: {
    why: 'This server no longer carries this recipe.',
    resume: 'It cannot run until an admin adds it back. You can remove it from the project\'s Recipes tab.',
  },
})

// The integrations' names, as the Recipes tab says them (client/recipes/recipesModel.mjs INTEGRATION_WORDS).
export const INTEGRATION_NAMES = Object.freeze({ github: 'GitHub', linear: 'Linear', slack: 'Slack', google: 'Google Drive' })
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_m, key) => String(values[key] ?? ''))
const origin = (value) => String(value || '').replace(/\/+$/, '')

/** The email for one pause, or null when the reason is not one a recipe pauses itself for. */
export function pauseMail({ instance, reason, projectName = '', firstName = null, integration = null, limit = null, appOrigin = '', logoUrl = null }) {
  const words = PAUSE_MAIL_WORDS[reason]
  if (!words || !instance?.projectId) return null
  const values = { integration: INTEGRATION_NAMES[integration] || 'its integration', limit: limit ?? 'its' }
  const base = origin(appOrigin)
  const url = `${base}/projects/${encodeURIComponent(instance.projectId)}?tab=recipes`
  return recipePaused({
    firstName, recipeName: instance.name, projectName, why: fill(words.why, values), resume: fill(words.resume, values), url,
    logoUrl: logoUrl || logoUrlFor(base),
  })
}

/**
 * deps:
 *   sendEmail({ to, subject, text, html })  null when this server has no mail server (no email, nothing else changes)
 *   loadOwner(userId) → { email?, isAnonymous?, firstName? } | null
 *   projectName(projectId) → the project's (drive or folder) name, or ''
 *   appOrigin() → this server's address
 * → tell(instance, reason, { integration, limit }): never throws (a pause never fails for its email).
 */
export function createPauseMailer({ sendEmail = null, loadOwner = async () => null, projectName = async () => '', appOrigin = () => '', logoUrl = null, log = console }) {
  return async function tell(instance, reason, extra = {}) {
    if (!sendEmail || !PAUSE_MAIL_WORDS[reason] || !instance?.ownerId) return false
    try {
      const owner = await loadOwner(instance.ownerId)
      if (!owner?.email || owner.isAnonymous) return false
      const mail = pauseMail({
        instance, reason, projectName: await projectName(instance.projectId).catch(() => ''), firstName: owner.firstName ?? null,
        integration: extra.integration ?? null, limit: extra.limit ?? null, appOrigin: appOrigin(), logoUrl: logoUrl ? logoUrl() : null,
      })
      if (!mail) return false
      await sendEmail({ to: owner.email, subject: mail.subject, text: mail.text, html: mail.html })
      return true
    } catch (error) {
      log.error?.('[recipes] pause email', error?.message)
      return false
    }
  }
}

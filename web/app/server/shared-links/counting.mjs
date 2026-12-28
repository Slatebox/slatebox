// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What is counted of shared links and exports: totals by day in Slatebox's own funnel (server/growth: Slatebox Cloud
// only), and the total of opens a link's owner sees. Never which person, address or slate. Whoever asked not to be counted
// (Do Not Track, Global Privacy Control, or an account the funnel does not know) is not, in either. A program that fetches
// a page or a file to show a preview is not a person opening it.
import { SHARED_LINK, automatedFromHeaders, privacySignalFromHeaders } from '../../imports/api/common/growth.mjs'

const makerOf = (agent) => (agent ? 'agent' : 'person')

// Link previews that name neither a crawler nor an address, and fetches with no name at all. Told apart here and not in
// growth.mjs crawlerUserAgent: /draw's own files hold a copy of that one (scripts/draw-page.mjs).
const PREVIEWS = /^whatsapp\/|^slackbot|^node$|^bun\/|^$|facebookcatalog|telegrambot|iframely|microsoft (?:office|outlook)|ms-?office|google-pagerenderer|googleimageproxy/i

/** growth: { step({ userId, step, kind }), anonymousStep({ step, kind, source, headers }) }. opened(linkId): one more open. */
export function createLinkCounts({ growth, opened }) {
  const quiet = (promise) => { Promise.resolve(promise).catch(() => {}) }
  const byAccount = (principal, step, kind) => { if (principal?.userId) quiet(growth.step({ userId: principal.userId, step, kind })) }
  return {
    made: (_link, principal) => byAccount(principal, 'link-made', makerOf(principal.kind === 'agent')),
    off: (_link, principal) => byAccount(principal, 'link-off', makerOf(principal.kind === 'agent')),
    exported: (principal, format) => byAccount(principal, 'export-made', `${String(format).toLowerCase()}-${makerOf(principal?.kind === 'agent')}`),
    /** A visitor's request: 'link-open' (form: view or present) or 'link-file' (form: its format for one saved, '<format>-shown' for one shown). → whether it counted. */
    visited(step, form, link, req) {
      const headers = req?.headers || {}
      const agent = String(headers['user-agent'] || '')
      if (privacySignalFromHeaders(headers) || automatedFromHeaders(headers) || PREVIEWS.test(agent)) return false
      if (step === 'link-open') quiet(opened(link._id))
      quiet(growth.anonymousStep({ step, kind: step === 'link-open' ? `${form}-${makerOf(link.agentMade === true)}` : form, source: SHARED_LINK, headers }))
      return true
    },
  }
}

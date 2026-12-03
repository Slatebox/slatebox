// Whether a team's single sign-on, provisioning (SCIM) and activity log may be configured and read.
// One switch for all three. The owner's decision (2026-11-27, replacing 2026-11-22's 'free'): on
// Slatebox Cloud they are part of Business; a self-hosted server has them for every team, free. A team whose Business lapses keeps signing in through its
// single sign-on and its log keeps recording (nobody is locked out and history has no gap), but
// changing the set-up and reading the log wait until Business is back.
import { isCloudEdition } from './edition.mjs'
import { businessActive } from '../business/membership.mjs'

export const TEAM_SECURITY = Object.freeze({ cloudPlan: 'business' }) // 'free' | 'business'

export function teamSecurityOn({ settings, org, now = Date.now(), plan = TEAM_SECURITY.cloudPlan }) {
  if (!isCloudEdition(settings)) return true
  return plan === 'free' || businessActive(org, now)
}

// What a Cloud team without Business reads where a Business feature waits (never shown on a self-hosted
// server, which names no plan). The agent policy is enterprise code (enterprise/server/agent-policy); its
// plan words live here, beside the switch, so enterprise/ names no plan (scripts/integrations-free.test.mjs).
export const BUSINESS_WORDS = Object.freeze({
  agentPolicy: 'The agent policy is part of Slatebox Business. A team owner or admin can add Business in Team settings › Plan & billing.',
  teamLearning: 'The team learning report is part of Slatebox Business. A team owner or admin can add Business in Team settings › Plan & billing.',
})

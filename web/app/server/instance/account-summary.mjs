// The caller's own account: name, address, team, AI drafting access, what is included this month
// and Slatebox Pro, and where a person goes for what a token may not do (get Pro, top up, change
// the address, delete the account). One core behind GET /api/v1/me and the instance description.
//
// Slatebox is free; only AI and calls on Slatebox's own providers are metered (Slatebox Cloud).
// `ai.included` is the meter's own summary of this month (null on a server with no meter);
// `ai.pro` is the person's Slatebox Pro (null without one). `ai.agentAllowance` is the free agent allowance
// left today and when it starts again (null with no meter, or for anyone with the included amount). All are
// read-only: Pro and top-ups
// are bought by a person in the profile, never through a token (`links.pay` and `links.topUp` open
// the in-app pay sheet there).

import { proPane } from '../../imports/api/pro/buy-rule.mjs'
import { educatorSummary, legacyEducationWord } from '../../imports/api/education/entitlement.mjs'
import { shownName } from '../../imports/api/common/person-name.mjs'

export function displayName(user) {
  const full = shownName(user)
  return full || user.emails?.[0]?.address?.split('@')[0] || ''
}

// Free Slatebox Pro for teachers and staff (entitlement.mjs). `education` is the old word MCP 0.8.1
// clients read (none | requested | certified); `educator` is the whole answer. Never the school
// address or its hash.
// A self-hosted instance has no education plan (available false, nothing on), in the same shape.
function educatorOf(user, at, onHere, available) {
  const summary = educatorSummary(available ? user.education : null, at)
  const active = available && summary.active && onHere
  // allowance: 'pro' while it is on (Pro's amounts, or the education ones an administrator set), else null
  return { available, ...summary, active, allowance: active ? 'pro' : null }
}

// The allowance counts by UTC day: it starts again at the next UTC midnight (resetsAt).
const nextUtcMidnight = (at) => {
  const d = new Date(at)
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString()
}
const allowanceOf = (allowance, at) => {
  if (!allowance || typeof allowance !== 'object') return null
  const { tier, perDay, left, low, words, paused, reason, network } = allowance
  return { tier, perDay, left, low: Boolean(low), words, ...(paused && { paused: true, reason }), ...(network && { network: true }), resetsAt: nextUtcMidnight(at) }
}

export function createAccounts({
  settings,
  origin,
  findUser,
  findOrganization,
  listClaims,
  canGenerate,
  // What is included this month for this person (the meter's summary), or null with no meter.
  includedThisMonth = async () => null,
  // This person's Slatebox Pro (pro-billing.mjs proSummary), or null.
  proSummary = () => null,
  // The free agent allowance today (metering/meteor.js agentAllowanceFor), or null.
  agentAllowance = async () => null,
  // Whether the meter runs here: the meter's own answer (metering/meteor.js meterOn), which is true
  // only on Slatebox Cloud by its Cloud key (cloud-lock.mjs). A self-hosted server whose settings
  // say metering.enabled has no meter, so no credits, pay or top-up links. Tests may leave it out.
  meterOn = () => settings.metering?.enabled === true,
  // Whether this person's Pro amounts come from free Slatebox Pro for education now (metering/meteor.js
  // educatorFor): paid Pro wins, and the education plan can be off. Their links never pay.
  educator = async () => false,
  // The person as this call may tell of them: a token of theirs, in its own team (teams/own-team.mjs).
  seenBy = (user) => user,
  now = Date.now,
}) {
  const selfHosted = settings.public?.env === 'selfhost'
  const link = (path) => origin.replace(/\/$/, '') + path

  async function summary(principal) {
    const metered = meterOn() === true
    const user = await findUser(principal.userId)
    if (!user || user.isAnonymous) return null
    const seen = seenBy(user)
    const org = seen?.orgId ? await findOrganization(seen.orgId) : null
    const [canDraft, claims, included, allowance] = await Promise.all([
      canGenerate(user),
      org ? listClaims(user._id) : [],
      metered ? includedThisMonth(user) : null,
      metered ? agentAllowance(user) : null,
    ])
    const pro = metered ? proSummary(user) ?? null : null
    const at = now()
    const teaching = !selfHosted && metered && await educator(user) === true
    return {
      id: user._id,
      name: displayName(user),
      email: user.emails?.[0]?.address ?? null,
      emailVerified: Boolean(user.emails?.[0]?.verified),
      team: org ? { id: org._id, name: org.name ?? '', owner: Boolean(seen.isOrgOwner), claims } : null,
      education: selfHosted ? null : legacyEducationWord(user.education, at),
      educator: educatorOf(user, at, metered ? teaching : true, !selfHosted),
      ai: { canDraftWorkshops: Boolean(canDraft), included: included ?? null, pro, agentAllowance: allowanceOf(allowance, at) },
      token: principal.kind === 'agent'
        ? { id: principal.tokenId, name: principal.tokenName, scopes: [...principal.scopes] }
        : null,
      links: {
        profile: link('/profile'),
        developer: link('/profile?tab=developer'),
        // Credits, and the in-app pay sheet opened on it (?pay=): Get Pro, or Your Pro once it is on,
        // or the card when its last payment failed; and a top-up. A person pays there, never a token.
        ...(metered && { credits: link('/profile?tab=credits') }),
        // a verified teacher or staff member pays nothing: their own key is on Credits, and no pay or top-up link
        ...(metered && !teaching && {
          pay: link(`/profile?tab=credits&pay=${proPane(pro)}`),
          topUp: link('/profile?tab=credits&pay=topup'),
        }),
        ...(!selfHosted && { education: link('/profile?tab=education') }),
      },
    }
  }

  return { summary }
}

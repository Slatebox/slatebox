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

export function displayName(user) {
  const full = [user.profile?.firstName, user.profile?.lastName].filter(Boolean).join(' ').trim()
  return full || user.emails?.[0]?.address?.split('@')[0] || ''
}

function educationOf(user) {
  if (user.isEducationCertified) return 'certified'
  return user.requestingEducationCertification ? 'requested' : 'none'
}

// Which pane the account's pay link opens (imports/ui/components/billing/pay/pay-url.mjs reads it).
const payAction = (pro) => {
  if (pro?.pastDue) return 'card'
  return pro?.active ? 'manage' : 'pro'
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
  now = Date.now,
}) {
  const selfHosted = settings.public?.env === 'selfhost'
  const link = (path) => origin.replace(/\/$/, '') + path

  async function summary(principal) {
    const metered = meterOn() === true
    const user = await findUser(principal.userId)
    if (!user || user.isAnonymous) return null
    const org = user.orgId ? await findOrganization(user.orgId) : null
    const [canDraft, claims, included, allowance] = await Promise.all([
      canGenerate(user),
      org ? listClaims(user._id) : [],
      metered ? includedThisMonth(user) : null,
      metered ? agentAllowance(user) : null,
    ])
    const pro = metered ? proSummary(user) ?? null : null
    return {
      id: user._id,
      name: displayName(user),
      email: user.emails?.[0]?.address ?? null,
      emailVerified: Boolean(user.emails?.[0]?.verified),
      team: org ? { id: org._id, name: org.name ?? '', owner: Boolean(user.isOrgOwner), claims } : null,
      education: selfHosted ? null : educationOf(user),
      ai: { canDraftWorkshops: Boolean(canDraft), included: included ?? null, pro, agentAllowance: allowanceOf(allowance, now()) },
      token: principal.kind === 'agent'
        ? { id: principal.tokenId, name: principal.tokenName, scopes: [...principal.scopes] }
        : null,
      links: {
        profile: link('/profile'),
        developer: link('/profile?tab=developer'),
        // Credits, and the in-app pay sheet opened on it (?pay=): Get Pro, or Your Pro once it is on,
        // or the card when its last payment failed; and a top-up. A person pays there, never a token.
        ...(metered && {
          credits: link('/profile?tab=credits'),
          pay: link(`/profile?tab=credits&pay=${payAction(pro)}`),
          topUp: link('/profile?tab=credits&pay=topup'),
        }),
      },
    }
  }

  return { summary }
}

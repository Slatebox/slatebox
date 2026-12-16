// growth.prompt: the page says one of Slatebox's next-step offers was shown to the person, or they chose one (W1.0 paid
// funnel, owner 2026-11-30). The chat's buttons past the free agent requests (Save your work, Confirm your email, Pro
// credits, a balance, your own key), the Business notice a team owner or admin sees on single sign-on, SCIM, the
// activity log or Slatebox Live on Cloud, and a refusal's next-step link an agent handed on (opened by the person, the
// link's ?offer= tag: via 'agent') report here. Counted once per person per moment (and offer) in the growth funnel
// (server/growth/funnel-core.mjs prompt), first-party, Slatebox Cloud only. It sells nothing and gates nothing: a count
// beside offers the app already makes. Converted is never reported: the server counts it from the funnel's own signup and
// paid steps.
//
// The page's own action (DDP), not an agent's: an agent cannot see what its person clicked, so a token never reports.
// What an agent gets is the next step itself, on every used-up refusal (details.next links, refusal-pay.mjs); the server
// counts that refusal shown by its door, and the person's click on a link counts when the page opens it.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { MOMENT_OFFERS, PROMPT_MOMENTS, PROMPT_OFFERS, PROMPT_VIAS, SAVE_MOMENTS, pageConverts } from '../../imports/api/common/growth.mjs'

const TEAM_MOMENTS = new Set(['business-sso', 'business-scim', 'business-log'])
// a guest's own moments: the free agent requests, and the save nudge (guests only: a member has saved): right after a Keep,
// right after their own first change, after a share tried, as they leave with something to keep, and at 5 notes
const GUEST_ONLY = new Set(SAVE_MOMENTS)

export const TEAM_REQUIRED = 'Single sign-on, SCIM and the activity log are for teams. Join or make a team first.'
export const GUEST_REQUIRED = 'Slatebox Business and Slatebox Live are for saved accounts. Save your work first.'
export const SAVED_ALREADY = 'The save nudge is a guest\'s moment: this account has saved its work already.'
export const NOT_SAVED_YET = 'Converted is a saved account\'s report: a one-click save from the save nudge that has ended.'
export const CONVERTED_ONLY = 'converted is reported by the page only for a one-click save from the save nudge (google or passkey).'

async function refusal(principal, input, deps) {
  // a one-click save from the nudge's card, ended: the saved account (Google's may be another than the guest's) says so
  if (input.stage === 'converted') {
    if (!pageConverts(input.moment, input.offer) || (input.via && input.via !== 'app')) throw problem(400, 'invalid_input', CONVERTED_ONLY)
    if (principal.kind === 'guest') throw problem(403, 'forbidden', NOT_SAVED_YET)
    return
  }
  if (input.stage === 'clicked' && !input.offer) throw problem(400, 'invalid_input', 'clicked needs the offer the person chose.')
  if (input.stage === 'shown' && input.offer) throw problem(400, 'invalid_input', 'shown takes no offer.')
  if (input.offer && !MOMENT_OFFERS[input.moment]?.includes(input.offer)) {
    throw problem(400, 'invalid_input', `${input.moment} offers ${(MOMENT_OFFERS[input.moment] || []).join(', ')}.`)
  }
  // an agent's link is only ever one of the free agent requests' next steps, and only ever opened (clicked)
  if (input.via === 'agent' && (input.moment !== 'agent-limit' || input.stage !== 'clicked')) {
    throw problem(400, 'invalid_input', 'via agent is a click on a link an agent handed on, for agent-limit only.')
  }
  // the free agent requests, and the account menu's Get Slatebox Pro row: a guest's and a member's alike
  if (input.moment === 'agent-limit' || input.moment === 'menu-pro') return
  if (GUEST_ONLY.has(input.moment)) {
    if (principal.kind !== 'guest') throw problem(403, 'forbidden', SAVED_ALREADY)
    return
  }
  if (principal.kind === 'guest') throw problem(403, 'forbidden', GUEST_REQUIRED)
  if (TEAM_MOMENTS.has(input.moment)) {
    const user = principal.userId && deps.loadUser ? await deps.loadUser(principal.userId) : null
    if (!user?.orgId) throw problem(403, 'forbidden', TEAM_REQUIRED)
  }
}

const growthPrompt = defineAction({
  id: 'growth.prompt',
  title: 'Report a next-step offer',
  description:
    'The page says that the person was shown one of Slatebox\'s next-step offers, or chose one, so Slatebox can tell which offers help. moment agent-limit: the day\'s agent allowance ran out. business-sso, business-scim, business-log: a team opened single sign-on, SCIM or the activity log, which come with Slatebox Business on Slatebox Cloud. business-live: listening to a call, which comes with Pro or Business there. save-after-keep: a guest kept an agent change and was asked to save their work (guests only). save-after-edit: a guest was asked to save their work right after their own first change on their slate (guests only). save-nudge: a guest was asked to save their work when their slate reached 5 notes (guests only). menu-pro: the account menu opened with its Get Slatebox Pro row (a guest or a member). live-try-end: the one listening try a new account gets ran out during a call, and the ended Listening bar offered Pro or Business. save-after-share: a guest was asked to save their work right after trying to share their slate (guests only). save-on-leave: a guest was asked to save their work as they left a slate with something to keep (guests only). save-after-copy: a guest was asked to save their work just after making their own copy of a slate they were viewing (guests only). save-on-return: a guest was asked to save their work on coming back to a slate of theirs made on an earlier visit (guests only). The save moments offer sign-up, google and passkey (the card\'s one-click buttons). stage shown or clicked; clicked names the offer; converted, only for a one-click save from the save nudge (google or passkey) once it has ended, by the saved account. via agent: the person opened one of the next-step links an agent passed on. Counted once per person per moment, first-party, and only on Slatebox Cloud: on a self-hosted server, or for someone who asked not to be tracked, nothing is kept and counted is false. Team moments need a team; Business and Live moments need a saved account.',
  toolset: 'funnel',
  kind: 'write',
  changesNoSlate: true,
  // the page's own report (DDP): an agent never sees its person's click, so a token has nothing honest to report
  principals: ['person', 'guest'],
  idempotency: 'optional',
  mounts: { ddp: true },
  audit: { off: 'a first-party count of an offer shown or chosen, not team activity; it changes no slate', agentWrite: false },
  input: {
    type: 'object',
    properties: {
      moment: { type: 'string', enum: [...PROMPT_MOMENTS], description: 'Which offer: agent-limit, business-sso, business-scim, business-log, business-live, save-after-keep, menu-pro, save-after-edit, save-nudge, live-try-end, save-after-share, save-on-leave, save-after-copy or save-on-return.' },
      stage: { type: 'string', enum: ['shown', 'clicked', 'converted'], description: 'shown: the person saw it. clicked: they chose an offer (name it). converted: a one-click save from the save nudge ended (google or passkey), reported by the saved account.' },
      offer: { type: 'string', enum: [...PROMPT_OFFERS], description: 'With clicked: sign-up, verify, pro, topup or own-key (agent-limit); business (the Business moments); pro (business-live, menu-pro); pro or business (live-try-end); sign-up, google or passkey (save-after-keep, save-after-edit, save-nudge, save-after-share, save-on-leave, save-after-copy, save-on-return). With converted: google or passkey (the save moments).' },
      via: { type: 'string', enum: [...PROMPT_VIAS], description: 'app (default): the page\'s own notice or button. agent: a next-step link an agent passed on, opened by the person.' },
    },
    required: ['moment', 'stage'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      on: { type: 'boolean', description: 'Whether this server counts offers at all (Slatebox Cloud).' },
      counted: { type: 'boolean', description: 'Whether this report was new for the person (each is counted once).' },
    },
    required: ['on', 'counted'],
  },
  // Refused before anything is recorded and again in the handler: an offer the moment does not make, a team's moment
  // without a team, a paid plan's moment for a guest.
  precheck: (principal, input, { deps }) => refusal(principal, input, deps),
  async handler(principal, input, { deps }) {
    await refusal(principal, input, deps)
    const prompts = deps.growthPrompts
    if (!prompts || !prompts.on()) return { on: false, counted: false }
    const counted = await prompts.record({ userId: principal.userId, moment: input.moment, stage: input.stage, offer: input.offer ?? null, via: input.via ?? 'app' })
    return { on: true, counted: counted === true }
  },
})

export default [growthPrompt]

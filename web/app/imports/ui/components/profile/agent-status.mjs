// What the Profile › Models tab shows for one feature: the model, its provider (administrators
// only, as the server decides), and a short status chip. Pure, so it is tested without React
// (scripts/profile-agent-tab.test.mjs). The server's view() (ai-settings-core.mjs) sends
// effective[id] = { state, model, provider, gap? }; nothing here reads the label apart, and the
// administrator's wording ("Admin → AI control") never reaches a member: an unset feature reads
// "Not available yet", with a link for an administrator and a hint for someone who may connect
// their own model.

/** The chip for this server's (or Slatebox's) own model: Cloud says Slatebox, self-host this server. */
export const serverChip = (hosted) => (hosted ? 'Slatebox' : 'This server')

/** The note on a "Your key" chip. On self-host nothing is paid, so it says only whose key it is. */
export const ownKeyNote = (hosted) => (hosted ? 'Your own key, no Slatebox credits' : 'Your own key')

/**
 * effective: one entry of view().effective. options: { hosted, admin, canConnect, talks }.
 *   talks: the feature needs a voice model. The connect dialog offers text models only, so no hint
 *   to connect one's own is given there (it would be a promise the page cannot keep).
 * Returns { state, chip, color, model, provider, warning, note, link }:
 *   chip/color for the status Chip; warning, when set, is a second chip (an own connection that
 *   cannot do what the feature needs); note is a quiet line under the row; link is true where an
 *   administrator gets "Choose a model".
 */
export function featureStatus(effective, { hosted = false, admin = false, canConnect = false, talks = false } = {}) {
  const e = effective || {}
  // an older server sends no state: whose key, else the server's
  const legacy = e.scope === 'team' ? 'team' : 'own'
  const state = e.state || (e.own ? legacy : 'server')
  const base = { state, model: e.model || null, provider: e.provider || null, warning: null, note: null, link: false }
  switch (state) {
    case 'own':
    case 'team':
      return {
        ...base,
        chip: state === 'own' ? 'Your key' : 'Team key',
        color: 'primary',
        // the connection's own gap is real and the person can act on it (choose another, or edit it)
        ...(e.gap && { warning: 'Check model', note: e.gap }),
      }
    case 'off':
      // an administrator's own message for the part, when they wrote one
      return { ...base, chip: 'Turned off', color: 'default', model: 'Not available', provider: null, note: e.label && e.label !== 'Turned off by your administrator' ? e.label : null }
    case 'unset': {
      const note = !admin && canConnect && !talks ? 'Connect your own model below to use it now.' : null
      return {
        ...base,
        chip: 'Not set up',
        // orange only where the reader can do something about it; a member who cannot reads it quietly
        color: admin || note ? 'warning' : 'default',
        model: 'Not available yet',
        provider: null,
        link: Boolean(admin),
        note,
      }
    }
    case 'error':
      // an administrator gets the reason (theirs to fix); everyone else a calm retry line
      return { ...base, chip: 'Couldn\'t load', color: 'warning', model: 'Not available right now', provider: null, note: (admin && e.gap) || 'Try again in a minute.' }
    case 'builtin-aux':
    case 'server':
    default:
      return { ...base, chip: serverChip(hosted), color: 'default', model: base.model || (hosted ? 'Slatebox\'s model' : 'This server\'s model') }
  }
}

/** The parts of a feature listed under it: only those answered by a different model than their parent. */
export function shownParts(settings) {
  const eff = settings?.effective || {}
  return (settings?.surfaces || []).filter((s) => s.inBuild && s.follows && s.follows !== 'default'
    && eff[s.id] && eff[s.id].ref !== eff[s.follows]?.ref)
}

/** Whether a level's per-feature choosers are worth showing: something to choose, or a choice already saved. */
export function showChoosers(choiceCount, use) {
  return choiceCount > 2 || Object.values(use || {}).some(Boolean)
}

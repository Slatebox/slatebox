import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'
import { pageTeam } from '../../ui/common/page-team'
import { DEFAULT_PRESET_QUERY, defaultPreset } from '../common/brandSettings.mjs'

// The style a slate's card is drawn on (the brand kit's default preset value of the slate's own team, as its canvas opens it),
// asked once for each team on a page of cards: My slates draws a dozen at a time. A slate in no team is asked for by itself.
// Asked again after a while, so a style changed in the brand kit shows on the next visit. Null for a team with no style.
const FRESH_FOR = 30 * 1000
let asked = { userId: null, styles: new Map() }

export default function teamSlateStyle(slate) {
  const userId = Meteor.userId?.() ?? null
  // The server answers from the slate and the person's own record, so a page whose user document has not arrived yet still asks (and names no team).
  if (!userId) return Promise.resolve(null)
  if (asked.userId !== userId) asked = { userId, styles: new Map() }
  const of = slate?.orgId ? `team ${slate.orgId}` : `slate ${slate?.shareId ?? ''}`
  const known = asked.styles.get(of)
  if (known && Date.now() - known.at < FRESH_FOR) return known.style
  const query = { ...DEFAULT_PRESET_QUERY, ...(slate?.shareId && { slate: slate.shareId }) }
  const style = Meteor.callAsync(CONSTANTS.methods.organizationSettings.getByQuery, query, { teamId: pageTeam() ?? undefined })
    .then((settings) => defaultPreset(settings)?.value ?? null)
    .catch(() => null)
  asked.styles.set(of, { at: Date.now(), style })
  return style
}

// published-deck.mjs on this server's collections. No method is defined here, so any server module may import it.
import { SlatePresentations, Slates } from '../../imports/api/common/models'
import { deckAuthorMayKeep } from '../common/slate-access'
import { keepPublished } from './published-deck.mjs'

/** Before someone's place in a team or a class ends: what they published stays up (keepPublished). Never holds up the ending. */
export async function keepPublishedDecks(userId) {
  try {
    return await keepPublished(userId, { presentations: SlatePresentations.rawCollection(), slates: Slates.rawCollection(), mayKeep: deckAuthorMayKeep })
  } catch (error) {
    console.warn('[presentations] could not mark what a leaver published', { name: error?.name })
    return 0
  }
}

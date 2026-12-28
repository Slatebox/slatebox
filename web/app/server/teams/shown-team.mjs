// What a person is sent of their own team, by its feed (publications.js) and by organizations.get. Old billing fields stay
// on the server until the cleanup step removes them.
import { PLAN_FIELDS } from '../metering/migrations.mjs'

export const hiddenTeamFields = Object.freeze(Object.fromEntries([...PLAN_FIELDS, 'customerId', 'invitationLease', 'lastJoinAt', 'deletingAt', 'deletingBy', 'business.customerId', 'business.subscriptionId', 'business.itemId', 'business.priceId'].map(field => [field, 0])))

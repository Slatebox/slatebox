// What a facilitation request or its card does (facilitation-run.mjs), fetched when one is first asked for or pressed: most
// people who open a slate never do. A blip that keeps it from coming says so in the turn, and the card stays for another try.
const load = () => import('./facilitation-run.mjs')
const NOT_HERE = 'That needs a connection. Check yours and try again.'
const notHere = (card) => ({ reply: NOT_HERE, failed: true, ...(card && { card }) })

export const startIntent = (found, ctx) => load().then((run) => run.startIntent(found, ctx), () => notHere())
export const pressCard = (card, press, ctx) => load().then((run) => run.pressCard(card, press, ctx), () => notHere(card))
/** A card an agent left: none is shown while its code cannot be fetched. */
export const cardForPending = (pending, ctx) => load().then((run) => run.cardForPending(pending, ctx), () => ({}))

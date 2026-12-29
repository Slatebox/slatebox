// The card of the library's team board that the browser specs take hold of, and the columns it may go to. The board tells a
// story whose cards are named by their place in it (component-stories.mjs), and it has rules of its own: no column may be
// skipped and Doing holds three, so a card that may not go where a spec takes it would only glide back. The specs run after a
// release at the earliest: component-stories.test.mjs asks the board itself about all of this, so a board told anew is seen
// before it ships.
export const TEAM_CARD_ID = 'story-4'
/** The same card as the canvas names it. */
export const TEAM_CARD = 'card-' + TEAM_CARD_ID
/** Where it stands, and the columns beside it that take it (and give it back). */
export const TEAM_LANE = 'doing', TEAM_LANES_BESIDE = ['todo', 'review']

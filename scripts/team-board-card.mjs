// The card of the library's team board that the browser specs take hold of. The board tells a story whose cards are named
// by their place in it (component-stories.mjs), and the specs run only after a release: component-stories.test.mjs holds
// this name against the board itself, so a board told anew is seen before it ships.
export const TEAM_CARD_ID = 'story-2'
/** The same card as the canvas names it. */
export const TEAM_CARD = 'card-' + TEAM_CARD_ID

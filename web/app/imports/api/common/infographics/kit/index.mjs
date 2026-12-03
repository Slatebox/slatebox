// The illustration kit and icons (owner AppB, A3). See docs/infographics-contract.md §4.
//
// Scenes and spot items are artwork notes (engine key `artwork`): sanitized SVG (no text, no
// outside references), with data-sb-token-fill/-stroke/-stop slots a theme fills from
// theme.artTokens. Icons are pinned Noun Project outlines (house rule: never hand-drawn), as in
// architecture/role-icons.mjs, written by a script, each with its credit and license.
//
// @typedef {Object} KitScene
// @property {string} id
// @property {string} name
// @property {string[]} tags          what it can illustrate (search by the hero concept)
// @property {string} svg             sanitized markup, viewBox set
// @property {string[]} tokens        token names it uses
// @property {number} aspect          width / height
//
// @typedef {Object} KitIcon           { iconId, name, d, fillRule, aspect, credit: {text,url}, license }

/** Empty until AppB lands the seed (12 scenes, 30 spot items, about 60 icons). */
export const SCENES = Object.freeze({})
export const SPOTS = Object.freeze({})
export const ICONS = Object.freeze({})

/** Best scenes for a concept → ids, best first. */
export function findScenes(_concept, _limit = 3) {
  throw new Error('infographics: findScenes is not built yet (AppB)')
}

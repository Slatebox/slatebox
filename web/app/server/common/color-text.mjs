// A color a person or an agent sends, before a color library reads it. No color is longer than 64 letters
// ("hsla(210.55, 100%, 47.25%, 0.875)" is 33); a longer text, or a value that is no text, is no color.
//
// MIT, runs without Meteor (scripts/meteor-colors.test.mjs).

export const COLOR_TEXT_LONGEST = 64

/** The color as text for tinycolor(), or '' (which it reads as no color, black). */
export const colorText = (value) => (typeof value === 'string' && value.length <= COLOR_TEXT_LONGEST ? value : '')

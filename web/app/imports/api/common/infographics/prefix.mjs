// On its own, with no import: every canvas reads it as it opens (room-check.mjs), the rest of the infographics only when used.

/** What every note id of one infographic starts with, before its dash (compile.mjs: ig-1, then ig-2 beside it ...). */
export const INFOGRAPHIC_PREFIX = /^ig-[0-9a-z]+(?=-)/

// What a save writes for itself, whoever saves and whatever they did: when, how often, what the last saves touched, the 3D
// of removed notes, how far the slate's room went (server/common/older-page-saves.mjs), the names of saves that changed nothing, and what kind of slate it is
// (slate-kinds.mjs). None of it is a change to the
// slate: the save core records no touch for it (server/slate-save-core.mjs), and a slate that has it and nothing else was
// only looked at (only-opened.mjs). A field a save comes to keep for itself is named here, once.
export const SAVE_KEEPS = new Set(['lastSaved', 'revision', 'recentTouches', 'solidGone', 'roomTime', 'kindMark', 'emptySaves'])

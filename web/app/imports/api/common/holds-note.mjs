// When a note is a frame around another: one rule, for the courses (learn/course-layout.mjs) and the outline (slate-reading.mjs).

/** Whether `outer` wholly holds `inner` and is larger (the engine's frame rule, core/frameLayer.ts holdsBox). */
export const holdsNote = (outer, inner) =>
  outer !== inner && outer.width * outer.height > inner.width * inner.height &&
  outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height

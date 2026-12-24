// What a picture leaves out of each of its notes (slate-picture.mjs), kept beside the picture and never in
// it, so a part of it (a course's stop, mcp/course-view.mjs) can say what its own notes go without.
const left = new WeakMap()

/** Notes that this note's drawing, its outline or some of its words are not in the picture. what: 'drawing' | 'outline' | 'words'. */
export const leaveOut = (node, what) => left.set(node, what)
/** 'drawing', 'outline' or 'words' when the picture leaves that out of this note, else null. */
export const leftOutOf = (node) => left.get(node) || null

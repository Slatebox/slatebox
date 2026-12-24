// The studio's own code, handed to the parts of the page that are there for everybody. A page fetches it only where the studio
// is on (ui/studioParts.js, before the canvas is drawn: ui/withStudio.mjs), so with the studio off nobody downloads it.
// Whoever has a module loaded (the server, a test) has it held: each hands itself in. Pure.
const held = {}
export const holdParts = (parts) => Object.assign(held, parts)
export default held

// The page whose bar opens on its sizes: one just added (common/addPage.mjs). Said once.
let asked = null
export const askForSizes = (id) => { asked = id }
export function takeSizes(id) { const mine = asked !== null && asked === id; if (mine) asked = null; return mine }

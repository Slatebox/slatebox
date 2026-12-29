// The browser's hidden-reads.mjs: nothing. Only the server's reads are wrapped (models.js), and nothing that a page has
// was ever read with what these leave out. A page that called one would stop with an error, never read more.
export const presentationReadOptions = null
export const slateReadOptions = null

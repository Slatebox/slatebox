// Facilitation and slate controls (vote, timer, private ideas, comments, versions): unit 5 fills these rows.
// Each row: { intent, match(text, ctx) | patterns[], actionId, card, confirm?, personOnly?, personOnlyReason?, mcpTool }
// (chat-intents/index.mjs). Rows read cleaned words (words.mjs cleanRequest) and resolve vendors from data
// (words.mjs resolveVendor over ctx.vendors), never per-vendor code.
export const FACILITATION_ROWS = Object.freeze([])

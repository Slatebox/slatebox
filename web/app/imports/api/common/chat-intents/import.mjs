// Import from a connected tool or a file ("import from Canva", "import from Miro"): unit 2 fills these rows.
// Each row: { intent, match(text, ctx) | patterns[], actionId, card, confirm?, personOnly?, personOnlyReason?, mcpTool }
// (chat-intents/index.mjs). Rows read cleaned words (words.mjs cleanRequest) and resolve vendors from data
// (words.mjs resolveVendor over ctx.vendors), never per-vendor code.
export const IMPORT_ROWS = Object.freeze([])

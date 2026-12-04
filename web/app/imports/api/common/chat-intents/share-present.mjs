// Share, present, rooms, Live and huddles ("share with ana@example.com", "present to everyone"): unit 4 fills these rows.
// Each row: { intent, match(text, ctx) | patterns[], actionId, card, confirm?, personOnly?, personOnlyReason?, mcpTool }
// (chat-intents/index.mjs). Rows read cleaned words (words.mjs cleanRequest) and resolve vendors from data
// (words.mjs resolveVendor over ctx.vendors), never per-vendor code.
export const SHARE_PRESENT_ROWS = Object.freeze([])

// Export and Save to ("export to Canva", "export as PDF", "save to Google Drive"): unit 3 fills these rows.
// Each row: { intent, match(text, ctx) | patterns[], actionId, card, confirm?, personOnly?, personOnlyReason?, mcpTool }
// (chat-intents/index.mjs). Rows read cleaned words (words.mjs cleanRequest) and resolve vendors from data
// (words.mjs resolveVendor over ctx.vendors), never per-vendor code.
export const EXPORT_ROWS = Object.freeze([])

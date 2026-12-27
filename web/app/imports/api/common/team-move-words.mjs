// The words about a team's move that the import page, Move to Cloud and a board's own chat share.

/** What a person types to a board to switch on the rules a move switched off (board-chat.mjs reads it). */
export const RULES_BACK_ON = 'Turn the rules back on'
/** Whether the words ask that, and nothing more. */
export const asksRulesOn = (text) => /^(?:turn|switch)\s+(?:(?:back\s+)?on\s+)?(?:all\s+)?(?:the\s+|this\s+board(?:'|’)s\s+|its\s+|our\s+)?rules(?:\s+(?:back\s+)?on)?(?:\s+again)?(?:,?\s+please)?$/i.test(text) && /\bon\b/i.test(text)

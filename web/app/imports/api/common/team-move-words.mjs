// The words about a team's move that the import page, Move to Cloud and a board's own chat share.

/** What a team's file does not hold, however the team moves: said where a team is exported, imported and moved. */
export const STAYS_BEHIND = Object.freeze([
  'The answers of quizzes, and what people answered in them',
  'Course progress and certificates',
  'Projects and folders, and who they are shared with',
  'Recipes, integrations and synced cards',
  'Classes, class lists and assignments',
  'Sign-offs, votes, recorded walkthroughs and slates in the trash',
  'Chat on slates, call transcripts and the activity log',
  'Links that anyone can open without an account: make them again where the team goes',
  'Icon packs and single sign-on setup',
  'Courses, recipes and integrations you published in the library',
  'Pictures used only in older versions of a slate',
])

/** What a person types to a board to switch on the rules a move switched off (board-chat.mjs reads it). */
export const RULES_BACK_ON = 'Turn the rules back on'
/** Whether the words ask that, and nothing more. */
export const asksRulesOn = (text) => /^(?:turn|switch)\s+(?:(?:back\s+)?on\s+)?(?:all\s+)?(?:the\s+|this\s+board(?:'|’)s\s+|its\s+|our\s+)?rules(?:\s+(?:back\s+)?on)?(?:\s+again)?(?:,?\s+please)?$/i.test(text) && /\bon\b/i.test(text)

// The words about a team's move that the import page, Move to Cloud and a board's own chat share.

/** What a team's file does not hold, however the team moves: said where a team is exported, imported and moved. */
export const STAYS_BEHIND = Object.freeze([
  'What people answered in a quiz, their course progress and their certificates',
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

const quizzes = (n) => `${n} ${n === 1 ? 'quiz' : 'quizzes'}`

/** Before an export or a move: { results } the team has here, or null when it has none. */
export function resultsHere({ results = 0 } = {}) {
  if (!results) return null
  return `Staying on this server: ${results} submitted quiz ${results === 1 ? 'result' : 'results'}. Keep this server until you no longer need ${results === 1 ? 'it' : 'them'}.`
}

/** What a file without a passphrase leaves out, and how to get it: n quizzes have answers here. */
export const answersNeedPassphrase = (n) =>
  `Without a passphrase the file leaves out the answers of ${quizzes(n)}. To get them, export the team again with a passphrase.`

/** What a file without a passphrase leaves out of people's results: n can move. */
export const resultsNeedPassphrase = (n) =>
  `Without a passphrase the file leaves out ${n} quiz ${n === 1 ? 'result' : 'results'}. To get ${n === 1 ? 'it' : 'them'}, export the team again with a passphrase.`

/** The scores stay out of a file whose passphrase an older slatebox command would keep beside it. */
export const RESULTS_LEFT_OUT = 'Quiz scores were left out. Update the slatebox command to bring them along.'
/** Said before the download, to a caller that may be such a command. */
export const RESULTS_OLDER_COMMAND = 'An older slatebox command leaves them out with a passphrase too. Update it to bring them along.'

/** After an import or a move: the quiz results that came, or didn't. report: { sections, results }, or a move's check (service.mjs verify). → a sentence or null. */
export function resultsMoved({ sections = {}, results = null } = {}) {
  const n = sections.results?.created ?? sections.results?.arrived ?? 0
  if (n) return `${n} quiz ${n === 1 ? 'result' : 'results'} came with the team. Each is for the person it belongs to: whoever moves the team has theirs once it is live, everybody else once they accept their invitation. Nobody else is shown it. What nobody accepts within 12 months is deleted.`
  if (results === 'update_command') return RESULTS_LEFT_OUT
  return results === 'needs_passphrase' ? "People's quiz results did not come, because the file has no passphrase. They are still on the old server. To bring them, export the team again with a passphrase." : null
}

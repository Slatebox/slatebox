// Where Ask Slatebox meets recipes built from words (enterprise/server/recipes, where it runs): a
// request the router reads as a recipe ("every Monday, put open Linear bugs on a triage board",
// native-canvas-conversation.mjs isRecipeRequest) is drafted there (recipes.draft) and answered as its
// card. Enterprise fills these at start (enterprise/server/recipes/meteor.js); where it does not run,
// or recipes are off, the chat says so in one sentence instead (recipesOffReply).
//   draft(principal, { words, projectId, spec?, from? }) → the draft (spec, lines, slots, missing, problems, config, configSchema)
//   preview(principal, { spec, config, projectId }) → what one run would make and post (nothing saved)
//   on() → boolean: recipes are on here now
let hooks = { draft: null, preview: null, on: null }

export function setChatRecipes(next = {}) {
  hooks = { draft: typeof next.draft === 'function' ? next.draft : null, preview: typeof next.preview === 'function' ? next.preview : null, on: typeof next.on === 'function' ? next.on : null }
}

/** The hooks, or null where recipes do not run (or are off) here. */
export const chatRecipes = () => (hooks.draft && (!hooks.on || hooks.on()) ? hooks : null)

/**
 * What the chat answers when it cannot build a recipe, in one sentence: off on this install (an admin
 * turns them on), off for the team, or no agent to draft it (the person's allowance or key; on a
 * self-hosted install, its agent keys).
 */
export function recipesOffReply({ selfHosted = false, code = null, reason = null } = {}) {
  if (code === 'recipes_off' && reason && /team/i.test(reason)) return 'Your team admin has recipes turned off.'
  if (code === 'ai_refused' || code === 'pay_required' || code === 'ai-today' || code === 'ai-month') {
    return selfHosted ? 'Drafting a recipe uses this install\'s agent keys, and none answers just now. An admin adds them in Admin.' : (reason || 'Drafting a recipe uses your agent allowance, and none is left today. Add your own key in your profile, or try again tomorrow.')
  }
  return selfHosted ? 'Recipes are off on this install. An admin can turn them on in Admin, Recipes.' : 'Recipes are not available here just now.'
}

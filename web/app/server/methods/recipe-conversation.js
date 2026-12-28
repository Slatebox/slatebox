// Ask Slatebox, a recipe request (native-canvas-conversation.mjs isRecipeRequest): its words, on the
// slate's project, drafted as a recipe built from words (recipes-chat-hooks.mjs: enterprise's
// recipes.draft), answered with its card. Nothing is added: the card's Set it up opens the recipe install
// wizard with the draft (preview, then Turn on). A slate in no project gets Set it up with its words: the
// wizard puts the recipe in a new project. "Make this a recipe" (the slate menu) drafts one that keeps this slate up to date.
import { Meteor } from 'meteor/meteor'
import { resolvePresentationSlate } from './creative-slates'
import { chatRecipes, recipesOffReply } from '../recipes-chat-hooks.mjs'
import { asksForRecipe, isRecipeRequest } from '../../imports/api/common/native-canvas-conversation.mjs'
import { principalFromUser } from '../actions/principal.mjs'

/** What recipes.draft takes (enterprise/server/recipes/actions.mjs). */
const RECIPE_WORDS = 2000
const selfHosted = () => Meteor.settings.public?.env === 'selfhost'

Meteor.methods({
  async 'nativeCanvas.recipe'(shareId, message, options = {}) {
    if (typeof shareId !== 'string' || !/^[A-Za-z0-9]{1,40}$/.test(shareId)) throw new Meteor.Error('unavailable')
    const fromSlate = options?.fromSlate === true
    if (!fromSlate && (typeof message !== 'string' || !isRecipeRequest(message))) throw new Meteor.Error('invalid-turn', 'Ask for a recipe here.')
    // Read as a recipe by its words alone, where no recipe can be built for this person here: the chat
    // answers it the usual way instead (fallback), so a described process is still drawn. Asked for by
    // name, it is told why in one sentence.
    const named = fromSlate || asksForRecipe(message)
    const cannot = (reply) => (named ? { reply } : { fallback: true })
    if (!this.userId) return cannot('Sign in to build a recipe.')
    // (a recipe is described in so many characters: more is said, never cut)
    if (!fromSlate && message.trim().length > RECIPE_WORDS) return cannot(`A recipe is described in up to ${RECIPE_WORDS.toLocaleString('en-US')} characters, and this has ${message.trim().length.toLocaleString('en-US')}. Say in fewer words what it should watch and what it should keep up to date.`)
    const access = await resolvePresentationSlate(shareId, this.userId)
    if (!access?.slateBase || !access.accessLevel) throw new Meteor.Error('unavailable', 'Open a slate you can see.')
    const projectId = access.slateBase.projectId || null
    if (!projectId) {
      if (fromSlate || !chatRecipes()) return cannot(fromSlate ? 'Recipes keep a project\'s slates up to date. Move this slate into a project first, then try again.' : recipesOffReply({ selfHosted: selfHosted() }))
      return { reply: 'Set it up in a few steps: it goes in a new project, and you see what it makes before anything is saved.', setUp: { words: String(message) } }
    }
    const hooks = chatRecipes()
    if (!hooks) return cannot(recipesOffReply({ selfHosted: selfHosted() }))
    const user = await Meteor.users.findOneAsync(this.userId)
    if (!user || user.isAnonymous) return cannot('Sign in to build a recipe: it runs for you, with your own connections.')
    try {
      const draft = await hooks.draft(principalFromUser(user, ['recipes:read', 'recipes:write', 'recipes:run']), { words: fromSlate ? '' : message, projectId, ...(fromSlate && { from: { shareId } }) })
      const reply = draft.spec && !draft.problems.length
        ? `Here is the recipe. Check each line, then Set it up: you connect what it reads and see what it makes before it is on.`
        : draft.problems[0] || 'That could not be made into a recipe.'
      return { reply, recipe: draft, projectId }
    } catch (error) {
      const code = error?.code || error?.error || null
      if (code === 'recipes_off' && !named) return { fallback: true }
      if (code === 'recipes_off' || code === 'ai_refused' || code === 'pay_required' || code === 'ai-today' || code === 'ai-month') return { reply: recipesOffReply({ selfHosted: selfHosted(), code, reason: error?.message || error?.reason }) }
      if (error?.status === 429 || code === 'rate_limited') return { reply: error.message }
      if (error?.status === 403 || error?.status === 404) return cannot('Only editors of this project can add recipes to it.')
      throw new Meteor.Error('failed', 'The recipe could not be drafted just now. Try again in a moment.')
    }
  },
})

// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The agent work a recipe asks for, metered like every other agent feature: one metered action per
// run (feature 'recipes', detached: no person waits on it), billed the owner's normal way: their
// own key when they set one, else their allowance or credits on Slatebox Cloud; a self-hosted
// install's admin keys, with no meter. The model is AI control's settings.ai.use.recipes (falling
// back to connectors, then the default) and each instruction is the registry prompt
// recipes.<recipeId>.<purpose> (or recipes.<purpose>, shared by several recipes), editable in
// Admin › AI control › Prompts (web/app/server/ai-control/prompts/recipes.mjs). A recipe passes the
// material it read as prompt and the instruction's values as values; the instruction comes first.
// A refusal (no allowance left, the meter off for this person, a provider's no) makes ctx.ai.json
// answer null: the run keeps its deterministic part and ends partial (ai_refused).
import { BudgetExceeded } from './budgets.mjs'

export const AI_FEATURE = 'recipes'
export const PROMPT_ID = (recipeId, purpose) => `recipes.${recipeId}.${purpose}`
export const SHARED_PROMPT_ID = (purpose) => `recipes.${purpose}`
export const SYSTEM_PROMPT_ID = 'recipes.system'

/**
 * The registry prompt a recipe's call uses: its own (recipes.<recipeId>.<purpose>), else one several
 * recipes share (recipes.<purpose>), else null (a recipe whose words are not in the registry sends
 * its material alone). prompts: { has(id) → bool }.
 */
export function instructionId(prompts, recipeId, purpose) {
  if (!prompts?.has) return null
  for (const id of [PROMPT_ID(recipeId, purpose), SHARED_PROMPT_ID(purpose)]) if (id !== SYSTEM_PROMPT_ID && prompts.has(id)) return id
  return null
}

/**
 * What req() is sent for one recipe call: the registry's system text, one user turn, the answer tool forced.
 * feature: the request feature AI control routes it by ('recipes'; Living architecture's architect asks as
 * 'architecture', its own part in AI control, which follows Recipes until an administrator binds it).
 */
export function recipeRequest({ purpose, prompt, schema, maxOut, userId, promptId, text, feature = AI_FEATURE }) {
  return {
    feature: feature || AI_FEATURE, sdkChat: true, userId, promptId,
    system: text(SYSTEM_PROMPT_ID),
    prompts: [{ role: 'user', content: prompt }],
    functions: [{ name: 'answer', description: `The ${purpose} this recipe asked for.`, parameters: schema }],
    function_call: { name: 'answer' }, maxTokens: maxOut,
    maxResponseValidationRetries: 1,
    validateResponse: ({ toolCall }) => (toolCall?.name === 'answer' && toolCall.arguments && typeof toolCall.arguments === 'object' ? null : { code: 'invalid-call', retryPrompt: 'Call answer once.' }),
  }
}
export const AI_CALL_LIMITS = Object.freeze({ maxIn: 16000, maxOut: 4000, purpose: /^[a-z][a-z0-9_-]{0,40}$/ })

/**
 * Whether a run never asks its agent: a recipe built from words that lays out what it read (make without
 * via agent), or a built-in that declares no agent tokens at all. Such a run needs no agent allowance, so it
 * runs for everyone (recipes are free; only the agent's steps are paid for).
 */
export const runsWithoutAgent = (instance, manifest) => (instance?.recipeId === 'custom'
  ? Boolean(instance.spec) && instance.spec.make?.via !== 'agent'
  : Array.isArray(manifest?.cost?.tokensPerRun) && manifest.cost.tokensPerRun[1] === 0)

/**
 * Runs fn inside one metered action for the instance's owner (runAIAction from server/metering/context.mjs),
 * unless the run never asks its agent (runsWithoutAgent): then it runs outside one, and any model call is
 * refused by the meter's own gate.
 */
export const withRecipeAI = (runAIAction, manifestFor = () => null) => (instance, fn) =>
  (runsWithoutAgent(instance, manifestFor(instance))
    ? fn(null)
    : runAIAction({ feature: recipeFeature(manifestFor(instance)), userId: instance.ownerId, detached: true, countsAsDraft: false }, fn))

/**
 * The meter feature a recipe's run is charged as: 'recipes', or the manifest's own aiFeature when the
 * owner put that recipe's agent in the free agent allowance (Living architecture's architect:
 * 'architecture', owner 2026-12-01: the free allowance first, then credits or an own key).
 */
export const recipeFeature = (manifest) => (typeof manifest?.aiFeature === 'string' && manifest.aiFeature ? manifest.aiFeature : AI_FEATURE)

// A rough token count for budgeting before the call (4 characters a token).
export const estimateTokens = (text) => Math.ceil(String(text || '').length / 4)

/**
 * ctx.ai for one run.
 *   complete({ promptId, purpose, prompt, schema, maxOut, userId, signal }) → { json, tokensIn, tokensOut }
 *     the model call (meteor.js: req with the recipes feature); throws on refusal
 *   budget   the run's budget (budgets.mjs)
 *   onRefused(code)  the run ends partial with this reason
 */
export function createRecipeAI({ instance, recipeId, budget, complete, prompts = null, signal = null, onRefused = () => {}, log = () => {}, claimUse = async () => true, requestFeature = AI_FEATURE }) {
  let refused = null
  let claimed = null
  // A run that will ask its agent takes one use first (context.mjs countAgentRequest: on the free
  // agent allowance a use of today's; with credits or an own key, nothing to count). false: none is
  // left, the run keeps its deterministic part (ai_refused).
  async function claim() {
    if (refused) return false
    if (claimed === null) {
      claimed = Boolean(await claimUse())
      if (!claimed) {
        refused = 'allowance'
        onRefused('ai_refused')
        log('warn', 'ai_allowance', 'No agent requests are left today; the run draws what the code shows.')
      }
    }
    return claimed
  }
  async function json({ prompt, values = {}, schema, maxIn = AI_CALL_LIMITS.maxIn, maxOut = 2000, purpose }) {
    if (refused) return null
    if (typeof purpose !== 'string' || !AI_CALL_LIMITS.purpose.test(purpose)) throw new Error('ctx.ai.json needs a purpose (lowercase words)')
    if (!schema || typeof schema !== 'object') throw new Error('ctx.ai.json needs the answer\'s schema')
    // A prompt is text or plain data (names, lists): data goes to the model as JSON, never as
    // "[object Object]".
    const material = typeof prompt === 'string' ? prompt : prompt == null ? '' : JSON.stringify(prompt)
    // The instruction, from the registry (an administrator's published version, else the built-in text).
    const id = instructionId(prompts, recipeId, purpose)
    const input = [id ? prompts.text(id, values) : '', material].filter(Boolean).join('\n\n')
    const cappedIn = Math.min(maxIn, AI_CALL_LIMITS.maxIn)
    const text = estimateTokens(input) > cappedIn ? input.slice(0, cappedIn * 4) : input
    const outCap = Math.min(maxOut, AI_CALL_LIMITS.maxOut)
    const estimate = estimateTokens(text)
    if (!budget.fits('tokensIn', estimate) || !budget.fits('tokensOut', outCap)) {
      refused = 'budget'
      onRefused('budget')
      log('warn', 'ai_budget', 'The run reached its agent budget; it keeps what it has.')
      return null
    }
    try {
      const answer = await complete({ promptId: id || PROMPT_ID(recipeId, purpose), purpose, prompt: text, schema, maxOut: outCap, userId: instance.ownerId, signal, feature: requestFeature })
      budget.record('tokensIn', answer?.tokensIn ?? estimate)
      budget.record('tokensOut', answer?.tokensOut ?? 0)
      return answer?.json && typeof answer.json === 'object' ? answer.json : null
    } catch (error) {
      if (error instanceof BudgetExceeded) throw error
      if (error?.name === 'AbortError' || signal?.aborted) throw error
      // An answer the model gave in the wrong shape (after its repair turn) fails that one call: the
      // next may well answer (2026-11-30: one module's name stopped naming the 30 after it).
      if (error?.code === 'ai_unusable') {
        log('warn', 'ai_unusable', 'One answer from the agent could not be used; the run goes on without it.')
        return null
      }
      refused = error?.code || 'ai_refused'
      onRefused('ai_refused')
      log('warn', 'ai_refused', 'The agent could not answer; the run keeps what it has.')
      return null
    }
  }
  return { json, claim, refused: () => refused }
}

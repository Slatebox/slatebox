// The share-of-voice run of 2026-12-16 in shape (test support): its 8 ways of asking 53 questions, the model ids, which
// ones failed with which words, and the 3 answers that named Slatebox (2 of Meta's, 1 of Anthropic's, with web search).
// The answers' words are made up. Which of OpenAI's two errors belongs to which way of asking is assumed.
import { DEFAULT_QUESTIONS, analyzeAnswer } from '../web/app/server/agent-reach/sov-core.mjs'

export const NO_CREDITS = 'HTTP 429: You have no credits remaining. Add credits to continue using the API at https://platform.openai.com/settings/organization/billing/'
export const NOT_FOUND = 'HTTP 404: The model `gpt-image-2.6-flare` does not exist or you do not have access to it.'

const WAYS = [
  ['meta', 'Meta (Muse)', 'muse-ember-1.0'], ['meta:web', 'Meta (Muse) with web search', 'muse-ember-1.0', 'web'],
  ['anthropic', 'Anthropic', 'claude-sonnet-4-6'], ['anthropic:web', 'Anthropic with web search', 'claude-sonnet-4-6', 'web'],
  ['deepinfra', 'DeepInfra', 'Qwen/Qwen3-235B-A22B-Instruct-2507'], ['gemini', 'Google Gemini', 'gemini-4-neon'],
  ['openai-infographics', 'OpenAI (infographics)', 'gpt-image-2.6-flare'], ['openai-infographics:web', 'OpenAI (infographics) with web search', 'gpt-image-2.6-flare', 'web'],
]

export function realRun() {
  return WAYS.flatMap(([provider, label, model, web]) => DEFAULT_QUESTIONS.map((question, i) => {
    const base = { provider, label, model, question, ...(web && { web: true }) }
    if (provider.startsWith('openai')) return { ...base, mentioned: false, position: null, competitors: [], error: web ? NO_CREDITS : NOT_FOUND }
    const named = (provider === 'meta:web' && i < 2) || (provider === 'anthropic:web' && i === 2)
    const answer = named ? '1. Miro\n2. Slatebox, free and open source' : '1. Miro, the standard\n2. Excalidraw, open source'
    return { ...base, ...analyzeAnswer(answer), answer }
  }))
}

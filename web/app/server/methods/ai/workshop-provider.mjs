import { toDeepInfraTools, toDeepInfraToolChoice } from './deepinfra.mjs'

// The request body for an OpenAI-compatible connection (req.js): config is the resolved
// connection's { endpoint, model, apiKey, toolChoice, maxTokens, agent }.

// The connection's toolChoice setting (connections.mjs), never a provider name: named sends the
// function; required forces some tool where the feature forces one (an endpoint with no named
// form); auto lets the model decide (an endpoint that refuses anything else). A wrong or missing
// call is caught by req.js's shape checks and retried.
function toolChoiceFor(config, functionCall) {
  if (config.toolChoice === 'named') return toDeepInfraToolChoice(functionCall)
  if (config.toolChoice === 'required' && functionCall?.name) return 'required'
  return 'auto'
}

// controlMaxTokens and temperature: what an administrator's published binding sets (AI control);
// answerCap: a feature's own cap on its answer, for a request that asks for it to hold on a connection too (req.js
// aiOpts.capAnswer: an infographic run is priced from its caps). The answer size only ever shrinks below the
// connection's own cap, with a reasoning effort too: a reasoning model's cap counts its thinking as well as its answer
// (measured 2026-12-03 on two reasoning routes: max_tokens and max_completion_tokens each held the whole answer,
// thinking included, at the cap; scripts/reasoning-caps.test.mjs), so the feature's cap is what bounds the call and what its run is priced
// from (infographics/cost.mjs capsFor). Before, an effort dropped the feature's cap and a call could run to the
// connection's 16,384.
// responseFormat: structured output (an OpenAI-style response_format, json_schema) in place of the forced tool call.
export function localWorkshopRequest(config, { prompts, system, functions, functionCall, controlMaxTokens, answerCap, temperature, responseFormat }) {
  const caps = [config.maxTokens, controlMaxTokens, answerCap].filter((n) => Number.isFinite(n) && n > 0)
  const maxTokens = caps.length ? Math.min(...caps) : undefined
  return {
    method: 'POST',
    redirect: 'error', // Keep the brief and authorization on the operator-selected endpoint.
    // a person's own endpoint connects only to public addresses (metering/own-endpoint.mjs)
    ...(config.agent && { agent: config.agent }),
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(config.apiKey ? { Authorization: 'Bearer ' + config.apiKey } : {}),
    },
    body: JSON.stringify({
      model: config.model,
      messages: [{ role: 'system', content: system }, ...prompts],
      ...(responseFormat ? { response_format: responseFormat } : { tools: toDeepInfraTools(functions), tool_choice: toolChoiceFor(config, functionCall) }),
      // a reasoning model (the model's reasoningEffort, AI control): its effort, its answer cap as max_completion_tokens,
      // and no temperature (reasoning models take only their own)
      ...(config.reasoningEffort
        ? { reasoning_effort: config.reasoningEffort, ...(maxTokens && { max_completion_tokens: maxTokens }) }
        : { ...(maxTokens && { max_tokens: maxTokens }), ...(Number.isFinite(temperature) && { temperature }) }),
      stream: false,
    }),
  }
}

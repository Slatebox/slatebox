// The refusals the pay sheet or the profile's Credits page answers (Get Pro, own AI, top up;
// imports/api/billing/pay-route.mjs says which pane). Its own file, importing nothing (public routes, 2026-12-11):
// the pay notice is on pages that never load the engine; native-canvas-conversation.mjs re-exports it.
export const CREDIT_REFUSALS = Object.freeze([
  'ai-today', 'ai-month', 'ai-paused', 'calls-today', 'calls-month', 'calls-paused', 'video-stage', 'balance',
  'unverified', 'frozen', 'free-stopped', 'pro', 'pro-images', 'pro-calls', 'pro-voice', 'pro-past-due',
])

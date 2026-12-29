// What a person reads when the agent gave no answer and the cause is ours (the model is out, its time was up, nothing came
// back): never "say it another way", which is only for words that were themselves the trouble. One sentence for every place
// that asks an agent. What it cost is not said here: the meter knows, and says it after this (server/metering/context.mjs).

/**
 * who: the model they or their team chose, by its name (server/methods/ai/abort-words.mjs), else Slatebox.
 * words: whether they typed something, which is still there to send again.
 */
export const agentOutWords = ({ who = '', words = true } = {}) => [
  `${who || 'Slatebox'} couldn't answer just now.`,
  words ? 'Your words are still here, so you can send them again in a moment.' : 'Try again in a moment.',
  ...(who ? ['If it keeps happening, check that model in your AI settings.'] : []),
].join(' ')

/** The model read the request and would not take it as it is (what is in it, or how much): sending the same again never helps. */
export const turnedDownWords = ({ who = '', words = true } = {}) => [
  `${who || 'Slatebox'} couldn't take this request as it is.`,
  words ? 'Say it another way, or send less at once.' : 'Try it with less at once.',
  ...(who ? ['If it keeps happening, check that model in your AI settings.'] : []),
].join(' ')

/** A sentence that is this one already: nothing goes before it, and no other next step after it. (A model's name has dots: "gpt-4.1 at api.openai.com".) */
export const SAYS_OUT = /^[^\n]{1,200}? couldn't answer just now\./

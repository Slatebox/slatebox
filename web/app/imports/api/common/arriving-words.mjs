// The words a person arrives at a slate with (/canvas/<slate>?prompt=<words>, a partner's /ai/<words>) stand in Ask Slatebox's
// field and wait for the press (wordsOfLink; Canvas.jsx), as /new's do.
// The rest is for a page from before that, whose words still make a new slate's first notes, on a slate without notes only.
// Pure (scripts/arriving-words.test.mjs). SlateAIRunner.jsx reads it on the page, methods/openai.js on the server.
import { linkedWords } from './first-slate-route.mjs'

/** The words in a slate's address (its search params), cleaned as /new's are, or ''. */
export const wordsOfLink = (params) => linkedWords(new URLSearchParams({ prompt: params?.get?.('prompt') ?? '' }).toString())

export const hasNotes = (slate) => Boolean(slate?.nodes?.allNodes?.length)

export const NOT_RUN = 'This slate already has notes, so the request in the link was not run. You can ask for it in Ask Slatebox.'
/** The server's refusal (a Meteor.Error's error and reason): a page shows its reason, an older one too. */
export const firstWordsRefused = ['slate_has_notes', NOT_RUN]

/**
 * link: the words in the address; kept: the words this tab holds from /ai/...
 * → { run: the words to run now or null, say: what to tell the person or null }
 */
export function arrivingWords({ slate, link, kept }) {
  const words = link || kept
  if (!words) return { run: null, say: null }
  if (!hasNotes(slate)) return { run: words, say: null }
  return { run: null, say: link ? NOT_RUN : null }
}

/**
 * The server's answer to a slate's first words, for a slate that has notes: it takes none away and loads no template over
 * them. A page from before this rule still asks, and does what the answer says.
 */
export function keepingNotes(answer) {
  if (!answer) return answer
  const { slateTemplateId, ...out } = answer // eslint-disable-line no-unused-vars
  const tree = out.intention?.ai?.decisionTree
  if (!tree) return out
  const decisionTree = Object.fromEntries(Object.entries(tree).map(([key, value]) => [key, { ...value, removeExistingNodes: false }]))
  return { ...out, intention: { ...out.intention, ai: { ...out.intention.ai, decisionTree } } }
}

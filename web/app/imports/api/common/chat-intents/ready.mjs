// The finished pages, looked through in Ask Slatebox: "show me your newsletters", "what flyers do you have", "browse templates". The
// answer is their card (chat-cards/ReadyCard.jsx): a press puts a page on this slate with designs.start, the action an agent calls,
// with no agent and nothing counted. Read by make/ready-look.mjs, as the start page reads the same words. Pure.
import { designHere } from '../design/flag.mjs'
import { lookAsk, lookLine } from '../make/ready-look.mjs'

export const READY_ROWS = [
  {
    intent: 'designs.look',
    actionId: 'designs.start',
    card: 'ready',
    // (an agent lists them with designs.starters and starts one with designs.start; their typed tools wait, scripts/held-tools.mjs)
    mcpTool: null,
    personOnly: true,
    personOnlyReason: 'Choosing a page is by eye, so the person presses the one they want. An agent on the API calls designs.starters and designs.start.',
    match: (text) => { const asked = designHere() ? lookAsk(text) : null; return asked && { args: asked } },
    reply: ({ family }) => lookLine(family),
  },
]

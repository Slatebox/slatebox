// A diagram pasted into Ask Slatebox, brought in by the importer the Mermaid window and Import a diagram use: saved on the slate
// at once, one step to undo, no agent asked and nothing counted. No Meteor, no React: call(method, input) is Meteor.callAsync.
import { asksAbout, pastedDiagram, pastedStopped } from '../pasted-diagram.mjs'

/**
 * The diagram a message is or holds: in its words, or a long paste that goes as a file of its own (useChatFiles `pasted`).
 * → pastedDiagram's, or null for anything else said, a question about a diagram and any other file too: those are the agent's.
 */
export function pasteIn(words, batch = null) {
  const found = batch && !batch.pasted ? null : pastedDiagram([words, batch?.pasted].filter(Boolean).join('\n'))
  return found && !asksAbout(found.words) ? found : null
}

// how much of what an import could not keep is said, and the refusals that are about the diagram's own text
const SAID = 3
const READING = /^(?:mermaid|diagram)_/

/** Waits until what was imported is drawn on this page (read() no longer says `had`, and stands still): what comes next is about it. */
export async function drawnHere(read, had, { most = 6000, step = 150 } = {}) {
  let last = had, still = 0
  for (let at = 0; at < most && still < 2; at += step) {
    await new Promise((resolve) => { setTimeout(resolve, step) })
    const now = read()
    still = now !== had && now === last ? still + 1 : 0
    last = now
  }
}

/**
 * found: pasted-diagram.mjs pastedDiagram. → { ok, reply, then }: what is said, and the words to go on with about the drawing that
 * stands (board: it became a board of its own, which Undo does not take off); { ok: false, reply } when it could not be read (the agent tries then); { refused } when this person may not (its error).
 */
export async function importPasted(found, call, { shareId, onKeeping = null }) {
  const asked = found.kind === 'mermaid' ? call('slates.importMermaid', { mermaid: found.source, shareId })
    : call('slates.importDiagram', { text: found.source, fileName: found.fileName, shareId })
  // the page hears of it before it is saved: it is drawn here as its person's own step, and shown (imported)
  onKeeping?.(asked.then((made) => ({ revisions: [made?.revision], imported: made?.board ? [] : made?.created })))
  try {
    const made = await asked
    return { ok: true, reply: [made.message, ...(made.warnings ?? []).slice(0, SAID)].join(' '), then: found.words, ...(made.board && { board: true }) }
  } catch (error) {
    // a guest brings in Mermaid; a file of another tool takes an account, and is brought in once they have one
    if (error?.error === 'registration_required') return { ok: false, refused: { error: 'guest', reason: `Save your work to bring in ${found.called}. Mermaid works without an account.` } }
    if (!READING.test(error?.error)) return { ok: false, refused: error }
    return { ok: false, reply: pastedStopped(found, error?.reason) }
  }
}

/** What stands in the talk where its person left while a diagram was brought in: what became of it, and that the words beside it were not asked. */
export const pasteLeft = (out) => [out.reply ?? out.refused?.reason ?? 'That did not work.', out.ok && out.then && 'What you asked about it was not sent, because you left. Ask again if you still want it.'].filter(Boolean).join(' ')

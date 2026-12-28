// A preview that waits for Keep stays the person's own while their page is there: the server that answers next may not have it (the
// connection was lost, or another server took over), and a page loaded again has nothing of it. The page has it sealed (`seal`,
// server/exec/held.mjs) and hands it back: by itself, and once more after the page was loaded again in this tab. It ends with the tab.
import { useEffect, useRef } from 'react'
import { Meteor } from 'meteor/meteor'
import { WAITS_PREFIX, wordsCleared } from '../../api/common/clear-browser-storage.mjs'

/** ask() of the server about `draft`; when the server has it no longer, it is handed back and asked once more. */
export async function withPreview(shareId, draft, ask) {
  try { return await ask() } catch (error) {
    if (error?.error !== 'gone' || !draft?.seal || !await Meteor.callAsync(`${draft.via ?? 'canvasConversation'}.bring`, shareId, draft.seal).catch(() => false)) throw error
    return ask()
  }
}

const LOADS_WITHIN = 45_000
const nameOf = (panel, shareId) => `${WAITS_PREFIX}${Meteor.userId()}:${shareId}:${panel}`
const read = (name) => { try { const kept = JSON.parse(sessionStorage.getItem(name)); return kept?.seal && kept.id ? kept : null } catch { return null } }
const write = (name, draft) => {
  try { if (draft) sessionStorage.setItem(name, JSON.stringify(draft)); else sessionStorage.removeItem(name) } catch { try { sessionStorage.removeItem(name) } catch { /* storage is blocked */ } }
}

/**
 * The preview of a conversation panel, there again after the page was loaded again. panel: which one (each has its own previews);
 * draft: what waits, or null; readNodes: the slate's notes (it throws while the slate loads); free(): nothing else is asked for or
 * waits; put(draft, nodes): show it again. nodes: null when the slate moved on since, so it can only be made again.
 */
export default function useWaitingPreview({ panel, shareId, draft, readNodes, free, put }) {
  const name = nameOf(panel, shareId), now = useRef(null), before = useRef(undefined), whose = useRef({})
  now.current = { readNodes, free, put }
  if (before.current === undefined) before.current = read(name)
  useEffect(() => {
    const kept = before.current
    if (!kept) return undefined
    let live = true
    const since = Date.now(), done = (stays) => { before.current = null; if (!stays) write(name, null) }
    const look = async () => {
      if (!live) return
      let nodes = null
      try { nodes = now.current.readNodes() } catch { /* the slate is still loading */ }
      if (nodes === null || nodes === undefined) { if (Date.now() - since < LOADS_WITHIN) setTimeout(look, 300); else done(true); return }
      const how = await Meteor.callAsync(`${kept.via}.bring`, shareId, kept.seal).catch(() => false)
      if (!live) return
      // (kept already, or not theirs any more, or they have begun something else meanwhile)
      if ((how !== 'here' && how !== 'stale') || !now.current.free()) { done(false); return }
      done(true)
      now.current.put(kept, how === 'here' ? nodes : null)
    }
    look()
    return () => { live = false }
  }, [name])
  useEffect(() => {
    // it stays with who it was made for: not written for somebody else, for nobody, or once their words were cleared (Sign out)
    const here = Meteor.userId()
    if (whose.current.draft !== draft) whose.current = { draft, id: here }
    if (!here || whose.current.id !== here || wordsCleared(here)) return
    if (draft) { before.current = null; write(name, draft.seal && !draft.run ? draft : null) } else if (!before.current) write(name, null)
  }, [draft, name])
}

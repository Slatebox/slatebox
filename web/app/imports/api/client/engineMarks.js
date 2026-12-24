// What the engine this page runs says about itself, recorded where the page makes its canvas (createSlate.js), so a save
// can say it without loading the engine. `loadGuard`: the engine opens a slate it can't draw a note of with its lines
// (server/methods/native-slate-save.mjs, common/keep-lines.mjs); undefined on an engine without the guard.
let loadGuard

export function noteEngine(entry) {
  loadGuard = typeof entry?.loadGuard === 'number' ? entry.loadGuard : undefined
}

export const engineLoadGuard = () => loadGuard

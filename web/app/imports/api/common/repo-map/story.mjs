// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The one way through a repository worth following first: from where it starts, along its strongest uses, through what
// the rest leans on, to where it keeps its data (or to what everything rests on, when it keeps none). Chosen from the
// same counted uses the lines are drawn from, so every step is a line with its proof. Pure and deterministic.

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

// what a program starts with, by language: the line that shows it
const STARTS = [
  [/\.go$/, /^func main\(\)/m], [/\.rs$/, /^(?:pub )?(?:async )?fn main\(/m], [/\.py$/, /^if __name__ == ["']__main__["']/m], [/\.(?:c|cc|cpp|cxx)$/, /^(?:int|void|asmlinkage[\w ,()]*void[\w ,()]*)\s*(?:__\w+ )?(?:main|start_kernel)\s*\(/m],
  [/\.(?:java|kt|scala)$/, /\bpublic static void main\s*\(|^fun main\(/m], [/\.cs$/, /\bstatic (?:async )?(?:void|int|Task(?:<int>)?) Main\s*\(|^var \w+ = (?:WebApplication|Host|DistributedApplication|MauiApp)\.Create\w*Builder\(/m],
  [/\.[cm]?[jt]sx?$/, /\bcreateRoot\(|\bReactDOM\.render\(|\bhydrateRoot\(|\bcreateApp\([^)]*\)\.mount|\b(?:app|server)\.listen\(/], [/\.ex$/, /^\s*use Application\b/m], [/\.(?:swift|dart)$/, /^@main\b|^void main\(/m],
]
/** Where a file starts a program, as its line, or 0. */
export function startLine(path, text) {
  if (!text) return 0
  for (const [file, re] of STARTS) if (file.test(path)) {
    const at = text.slice(0, 400000).search(re)
    if (at >= 0) return text.slice(0, at).split('\n').length
  }
  return 0
}

/**
 * boxes: the map's boxes (pages of docs and folders of headers are no step of the way); pairs: every line between them, drawn or not; startOf: Map<box id, how surely it is where the
 * program starts (0 to 3)>. → the ids along the way, first to last, or []
 */
export function mainPath(boxes, pairs, startOf, { most = 5 } = {}) {
  const known = new Map(boxes.filter((b) => (b.kind === 'part' && b.role !== 'docs' && !b.headers) || b.kind === 'store').map((b) => [b.id, b]))
  const out = new Map()
  const weight = { in: new Map(), out: new Map() }
  let top = 1
  for (const l of pairs) {
    if (!known.has(l.from) || !known.has(l.to) || l.kind === 'calls') continue
    const store = known.get(l.to).kind === 'store'
    ;(out.get(l.from) || out.set(l.from, []).get(l.from)).push({ to: l.to, w: l.weight, store })
    if (store) continue
    weight.in.set(l.to, (weight.in.get(l.to) || 0) + l.weight)
    weight.out.set(l.from, (weight.out.get(l.from) || 0) + l.weight)
    if (l.kind === 'uses') top = Math.max(top, l.weight)
  }
  const leaned = Math.max(1, ...weight.in.values())
  const lean = (id) => Math.sqrt((weight.in.get(id) || 0) / leaned)
  const back = new Map()
  for (const [from, list] of out) for (const e of list) back.set(`${e.to}>${from}`, e.w)
  // (a use that mostly runs the other way is a weak step)
  const against = (from, e) => ((back.get(`${from}>${e.to}`) || 0) > e.w * 1.5 ? 0.3 : 1)
  const strong = (e) => (e.store ? 0.8 : Math.min(1, Math.log1p(e.w) / Math.log1p(top)))
  const all = [...known.values()].reduce((n, b) => n + (b.files || 0), 0) || 1
  // where people and other programs come in
  const door = (b) => (/^(?:web-app|api|server|interaction|ui|mobile)$/.test(b.role) ? 0.35 : 0)
  const starts = [...known.values()].filter((b) => b.kind === 'part' && out.has(b.id)).map((b) => {
    const o = weight.out.get(b.id) || 0
    const i = weight.in.get(b.id) || 0
    // something that starts a program uses the rest and is used by little; of two, the larger one is nearer to what the repository is
    return { id: b.id, s: (startOf.get(b.id) || 0) * 0.6 + Math.sqrt(Math.min(0.3, (b.files || 0) / all)) + door(b) + (o + i ? o / (o + i) : 0.5) - lean(b.id) * ((startOf.get(b.id) || 0) >= 3 ? 0.3 : 0.8) }
  }).sort((a, b) => b.s - a.s || cmp(a.id, b.id)).slice(0, 5)
  let best = null
  for (const { id: first, s } of starts) {
    const walk = (way, score) => {
      const at = way[way.length - 1]
      const end = known.get(at)
      if (way.length >= 3) {
        const total = s + score + (end.kind === 'store' ? (end.role === 'database' ? 2.2 : 1.2) : lean(at) * 1.1)
        if (!best || total > best.total + 1e-9) best = { total, way }
      }
      if (way.length >= most || end.kind === 'store') return
      for (const e of out.get(at) || []) {
        if (way.includes(e.to)) continue
        // each step costs a little, so a longer way must show more
        walk([...way, e.to], score + strong(e) * 0.9 * against(at, e) + (e.store ? 0 : lean(e.to) * 0.5) - (way.length >= 3 ? 1.05 : 0.75))
      }
    }
    walk([first], 0)
  }
  if (best) return best.way
  // a small repository may have no more than a start and what it uses
  for (const { id } of starts) {
    const next = [...out.get(id)].sort((a, b) => lean(b.to) - lean(a.to) || b.w - a.w || cmp(a.to, b.to)).find((e) => !e.store)
    if (next) return [id, next.to]
  }
  return []
}

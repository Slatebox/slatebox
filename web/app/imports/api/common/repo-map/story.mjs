// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The one way through a repository worth following first, shown only where the source proves all of it: it begins where
// the code shows the program starting (or its requests coming in), each step is one of the strongest uses of the part
// before it, and it ends in the one database the last part has a client for. A path that is a good guess is worse than
// none, so anything short of that, or two answers that fit about as well, gives no path. Most repositories (libraries,
// frameworks, editors, tools) have none. The limits are STRONG below, the same for every repository. Pure and
// deterministic.

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

// what a program starts with, by language: the line that shows it
const STARTS = [
  [/\.go$/, /^func main\(\)/m], [/\.rs$/, /^(?:pub )?(?:async )?fn main\(/m], [/\.py$/, /^if __name__ == ["']__main__["']/m], [/\.(?:c|cc|cpp|cxx)$/, /^(?:int|void|asmlinkage[\w ,()]{0,60}?void[\w ,()]{0,60}?)\s*(?:__\w+ )?(?:main|start_kernel)\s*\(/m],
  [/\.(?:java|kt|scala)$/, /\bpublic static void main\s*\(|^fun main\(/m], [/\.cs$/, /\bstatic (?:async )?(?:void|int|Task(?:<int>)?) Main\s*\(|^var \w+ = (?:WebApplication|Host|DistributedApplication|MauiApp)\.Create\w*Builder\(/m],
  [/\.[cm]?[jt]sx?$/, /\bcreateRoot\(|\bReactDOM\.render\(|\bhydrateRoot\(|\bcreateApp\([^()]{0,400}\)\.mount|\b(?:app|server)\.listen\(/], [/\.ex$/, /^[ \t]*use Application\b/m], [/\.(?:swift|dart)$/, /^@main\b|^void main\(/m],
]
/** Where a file starts a program, as its line, or 0. */
export function startLine(path, text) {
  if (!text) return 0
  // (a Rust program is a main.rs or lies in a bin folder: "fn main" elsewhere is in a text the program writes)
  if (/\.rs$/.test(path) && !/(?:^|\/)main\.rs$|(?:^|\/)bin\//.test(path)) return 0
  for (const [file, re] of STARTS) if (file.test(path)) {
    // (an example in a comment or in a message, "await app.listen(3000)", starts nothing)
    const head = text.slice(0, 400000)
    let tries = 0
    for (const m of head.matchAll(new RegExp(re.source, `${re.flags}g`))) {
      const from = head.lastIndexOf('\n', m.index - 1) + 1
      const quoted = ['"', "'", '`'].some((q) => /listen/.test(m[0]) && head.slice(Math.max(from, m.index - 2000), m.index).split(q).length % 2 === 0)
      if (!quoted && !/^\s*(?:\*|\/[/*])/.test(head.slice(from, from + 200))) return head.slice(0, m.index).split('\n').length
      if ((tries += 1) > 50) break
    }
  }
  return 0
}

/**
 * What a path must show. Every number is general: scripts/repo-map-story.test.mjs holds each of them, and no
 * repository is named anywhere.
 */
export const STRONG = Object.freeze({
  // a step: at least this many places in the code, and this share of what the part uses most (a start of one or two
  // files imports a thing once, so there the count is let go when it leads to few parts)
  places: 3, share: 0.25, fewFrom: 2, fewTo: 2,
  // the part it starts in: the others use it at most this much beside what it uses of them
  leanedOn: 0.5,
  // the end: the part has the database's client in this many files, or in this share of its files (a setting that names
  // the program's database is enough), and any other database of that part is this much rarer
  files: 5, ofFiles: 0.1, rival: 3,
  // of two paths to two databases, the better must be this much better supported
  clear: 1.5, most: 5,
})

/**
 * boxes: the map's boxes; pairs: every line between them, drawn or not; entryOf: Map<box id, { file, line }>: the line
 * that shows the program starting there, or its requests coming in. → the ids along the way, first to last, or []
 */
export function mainPath(boxes, pairs, entryOf, { strong = STRONG } = {}) {
  const parts = new Map(boxes.filter((b) => b.kind === 'part' && b.role !== 'docs' && !b.headers).map((b) => [b.id, b]))
  const stores = new Map(boxes.filter((b) => b.kind === 'store' && b.role === 'database').map((b) => [b.id, b]))
  const out = new Map()
  const weight = new Map()
  const total = { in: new Map(), out: new Map() }
  const ends = new Map()
  for (const l of pairs) {
    if (!parts.has(l.from) || l.from === l.to) continue
    if (stores.has(l.to) && l.kind !== 'calls') (ends.get(l.from) || ends.set(l.from, []).get(l.from)).push(l)
    if (!parts.has(l.to) || l.kind === 'calls') continue
    ;(out.get(l.from) || out.set(l.from, []).get(l.from)).push(l)
    weight.set(`${l.from}>${l.to}`, l.weight)
    total.out.set(l.from, (total.out.get(l.from) || 0) + l.weight)
    total.in.set(l.to, (total.in.get(l.to) || 0) + l.weight)
  }
  // how well a part's client for a database says that its data is there: 0 when it does not
  const endOf = (id) => {
    const all = (ends.get(id) || []).map((l) => ({ l, files: new Set(l.at.map((a) => a.file)).size, set: l.at.some((a) => a.setting), wired: l.kind === 'connects' })).sort((a, b) => b.set - a.set || b.files - a.files || cmp(a.l.to, b.l.to))
    const [first, next] = all
    if (!first) return null
    if (!first.set && !first.wired && first.files < strong.files && first.files < (parts.get(id).files || Infinity) * strong.ofFiles) return null
    if (next && (next.set === first.set) && next.files * strong.rival > first.files) return null
    return first.l
  }
  const steps = (id) => {
    const list = out.get(id) || []
    const top = Math.max(0, ...list.map((l) => l.weight))
    const few = (parts.get(id).files || 0) <= strong.fewFrom && list.length <= strong.fewTo
    return list.filter((l) => (few || l.kind === 'connects' || l.weight >= strong.places) && l.weight >= top * strong.share && (weight.get(`${l.to}>${l.from}`) || 0) <= l.weight)
  }
  const found = []
  for (const id of [...entryOf.keys()].filter((x) => parts.has(x)).sort(cmp)) {
    if ((total.in.get(id) || 0) > (total.out.get(id) || 0) * strong.leanedOn) continue
    const walk = (way, score) => {
      const at = way[way.length - 1]
      const end = way.length >= 2 ? endOf(at) : null
      // (a longer path must be better supported at every step: the mean share of its steps, less a little for each)
      if (end) found.push({ way: [...way, end.to], score: (score / (way.length - 1)) * 0.9 ** (way.length - 2) })
      if (way.length >= strong.most - 1) return
      const list = steps(at)
      const top = Math.max(1, ...(out.get(at) || []).map((l) => l.weight))
      for (const l of list) if (!way.includes(l.to)) walk([...way, l.to], score + l.weight / top)
    }
    walk([id], 0)
  }
  found.sort((a, b) => b.score - a.score || a.way.length - b.way.length || cmp(a.way.join('>'), b.way.join('>')))
  const best = found[0]
  if (!best) return []
  // two answers that fit about as well: neither is "the" path
  const other = found.find((f) => f.way[f.way.length - 1] !== best.way[best.way.length - 1] || f.way[0] !== best.way[0])
  if (other && best.score < other.score * strong.clear) return []
  return best.way
}

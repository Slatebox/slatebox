// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A repository's code in the few parts a person can take in at a glance. Folders are the parts their authors chose, so
// the map starts from the whole and opens the largest folder again and again until no part hides the rest; what is too
// small to say anything alone is one line that names what is in it. A flat folder is drawn by its largest and most used
// files, the rest named together. Each part: its folder, its files, its name as the author wrote it. Pure and deterministic.
import { dirname } from '../architecture/extract/paths.mjs'

export const PART_LIMITS = Object.freeze({ min: 7, max: 14, perFrame: 7, packages: 8, depth: 3, share: 0.2, tiny: 0.012, through: 0.7, wide: 10, small: 0.04, known: 0.005, loose: 0.22 })

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const under = (path, dir) => !dir || path.startsWith(`${dir}/`)

/** The deepest folder that holds every file, never past a folder `stop` says is a part of its own. */
function commonDir(files, from, stop) {
  let dir = dirname(files[0])
  for (const f of files) while (dir && !under(f, dir)) dir = dirname(dir)
  // walk down from `from`: the first folder with a manifest of its own is the part
  const rest = dir === from ? [] : dir.slice(from ? from.length + 1 : 0).split('/')
  let at = from
  for (const part of rest) {
    at = at ? `${at}/${part}` : part
    if (stop(at)) return at
    // what is around a "src" is the part, whatever lies in it ("clients/src/main/java/org/…" is clients)
    if (`${dir}/`.startsWith(`${at}/src/`) && at !== from) return at
  }
  return dir
}

/**
 * files: the drawn code paths. owned(dir): whether the folder has a manifest of its own. sizeOf(file): how long it is.
 * useOf(file): how many other files it is tied to (a small folder that
 * everything uses matters more than its size says). marked(file): a file that must not be lost (it talks to a data store,
 * or the program starts in it). told(dir): the repository's own guide says what the folder is, so its authors count it
 * among the ones to know. aside(path): it checks, builds, releases or only passes on what the rest is about. → { parts: [{ id, dir, files, frame, kind, name, inside }], frames: [{ dir, parent }] }
 * kind: 'folder' | 'files' (the loose files of an opened folder) | 'file' (a file, with its header) | 'more' (small ones together: inside names them)
 */
export function partsOf(files, { owned = () => false, sizeOf = () => 1, useOf = () => 0, marked = () => false, told = () => false, aside = () => false, limits = PART_LIMITS } = {}) {
  const total = files.length
  const ties = files.reduce((n, f) => n + useOf(f), 0) || 1
  // (named in the guide: a lift for a folder of some size, none for a package of a file or two, or for what only builds)
  const known = (p) => p.kind === 'folder' && p.files.length >= total * limits.known && told(p.dir) && !aside(p.dir)
  const worth = (p) => (p.kind !== 'files' && p.dir && aside(p.dir) ? 0.25 : 1) * ((known(p) ? 0.03 : 0) + (p.files.some(marked) && !(p.kind === 'folder' && aside(p.dir)) ? 0.08 : 0) + (known(p) ? 1.5 : 1) * (p.files.length / total + (0.6 * p.files.reduce((n, f) => n + useOf(f), 0)) / ties))
  const open = (group) => {
    const subs = new Map()
    const loose = []
    for (const f of group.files) {
      const rest = group.dir ? f.slice(group.dir.length + 1) : f
      const cut = rest.indexOf('/')
      if (cut < 0) loose.push(f)
      else {
        // an npm scope is half of a name: "@scope/package" is the folder
        const deep = rest[0] === '@' ? rest.indexOf('/', cut + 1) : -1
        const top = rest.slice(0, deep > 0 ? deep : cut)
        ;(subs.get(top) || subs.set(top, []).get(top)).push(f)
      }
    }
    const kids = [...subs].map(([, list]) => ({ dir: commonDir(list, group.dir, owned), files: list, kind: 'folder' }))
    return { kids, loose }
  }
  // "packages", too small to be opened later, with nothing of its own but packages the guide describes one by one: they
  // are what its authors name, and stand beside the other folders in its place
  const laid = (kid) => {
    if (owned(kid.dir) || told(kid.dir) || kid.files.length >= total * limits.small) return [kid]
    const inner = open(kid)
    return !inner.loose.length && inner.kids.filter((k) => owned(k.dir) && told(k.dir)).length >= 2 ? inner.kids.map((k) => ({ ...k, laid: true })) : [kid]
  }
  const root = { dir: commonDir(files, '', owned), files: [...files], kind: 'folder', frame: null, depth: 0 }
  let parts = [root]
  const frames = new Map()
  const closed = new Set()
  // the repository's own folder is opened at once whatever it holds; a chain of single folders is one folder (commonDir)
  for (let guard = 0; guard < 60; guard++) {
    const room = limits.max - parts.filter((p) => p.kind !== 'more').length
    const candidates = parts.filter((p) => p.kind === 'folder' && !closed.has(p) && p.files.length > 1 && p.depth < limits.depth && (p === root || total <= 60 || (p.files.length >= total * limits.small && !aside(p.dir))))
      .sort((a, b) => b.files.length - a.files.length || cmp(a.dir, b.dir))
    const next = candidates[0]
    if (!next) break
    // enough parts, and none hides the rest
    // (with many parts already, only one that holds more of the repository is opened further)
    const have = parts.filter((p) => p.kind !== 'more').length
    if (have >= limits.min && (next.files.length <= total * (limits.share + 0.015 * (have - limits.min)) || next.files.length < 12)) break
    if (room < 2 && parts.length > 1) break
    let { kids, loose } = open(next)
    if (next === root) kids = kids.flatMap(laid)
    // one folder inside another and nothing beside it (a crate's src): opened as one, under the outer one's name
    for (let at = kids[0]; kids.length === 1 && !loose.length; at = kids[0]) ({ kids, loose } = open(at))
    // a folder that holds nearly all of the opened one ("next/src", "public/app") is opened through: shown as one box it
    // would hide what it was opened for
    const whole = { kids, loose }
    // (one that stands among three or more its authors describe, or that are parts by themselves, is one of the layers)
    const layered = (at) => kids.filter((k) => k !== at && (told(k.dir) || k.files.length >= Math.max(12, total * limits.tiny))).length >= 3
    for (let at = kids.find((k) => k.files.length >= next.files.length * limits.through); next !== root && at && !owned(at.dir) && !layered(at); at = kids.find((k) => k.files.length >= next.files.length * limits.through)) {
      const inner = open(at)
      if (!inner.kids.length) break
      kids = [...kids.filter((k) => k !== at), ...inner.kids]
      loose = [...loose, ...inner.loose]
    }
    // (a folder of a thousand small ones has no few to show: it stays one part beside its neighbors)
    // (hundreds of packages that are most of the repository are the program: its largest say more than one closed box)
    const program = next !== root && next.files.length >= total * 0.6 && kids.filter((k) => owned(k.dir)).length >= kids.length * 0.6
    if (!program && kids.length > 120 && whole.kids.length > 1) ({ kids, loose } = whole)
    if (!kids.length) {
      closed.add(next)
      continue
    }
    // a folder of packages (each with a manifest of its own) is shown whole when it fits: they are what its authors ship
    // and another large folder still waiting to be opened keeps three places
    const waiting = candidates.slice(1).filter((p) => p.files.length >= total * limits.share).length * 3
    // many folders side by side at the top are the architecture as its authors see it (a kernel's, a framework's modules):
    // they are shown before any one of them is opened
    const wide = next === root && kids.filter((k) => k.files.length >= 3).length >= limits.wide
    let most = wide ? limits.max - 1 : Math.max(3, kids.filter((k) => owned(k.dir)).length >= kids.length * 0.6 ? Math.min(next === root ? limits.max : waiting ? limits.packages - 2 : kids.length <= limits.packages + 2 ? limits.packages + 2 : limits.packages, room + 1 - waiting) : Math.min(next === root ? limits.max : waiting ? limits.perFrame - 1 : limits.perFrame, room + 1 - waiting))
    // of very many small packages the few shown must still be a good part of them, or the folder says more closed
    const packed = kids.filter((k) => owned(k.dir)).length >= kids.length * 0.6
    // a folder that holds most of the repository is where its parts are: it may fill the map
    if (next !== root && !waiting && next.files.length >= total * 0.6) most = Math.max(most, Math.min(limits.max - 2, room + 1))
    while (packed && most < room + 1 - waiting && [...kids].sort((a, b) => b.files.length - a.files.length).slice(0, most).reduce((n, k) => n + k.files.length, 0) < next.files.length * 0.5) most += 1
    const ranked = [...kids].sort((a, b) => worth(b) - worth(a) || cmp(a.dir, b.dir))
    // a folder too small beside its neighbors to say anything alone (a small repository keeps every one)
    const floor = total <= 40 ? 0 : wide ? 3 : Math.max(next.files.length * 0.02, total * limits.tiny)
    const all = kids.length + (loose.length ? 1 : 0) <= most
    let kept = ranked.filter((k) => worth(k) * total >= floor || (owned(k.dir) && all && !k.laid))
    const first = new Set(kept)
    let small = ranked.filter((k) => !first.has(k))
    // a few files beside the folders are no part of their own, unless the repository is small
    let spare = []
    if (loose.length && total > 40 && loose.length < Math.max(2, total * limits.tiny) && worth({ files: loose }) * total < floor * 2) spare = loose.splice(0)
    const slots = most - (loose.length ? 1 : 0)
    if (kept.length > slots) {
      small = [...kept.slice(slots), ...small]
      kept = kept.slice(0, slots)
    }
    // a box that holds most of an opened folder in "more" says less than the folder did
    const hidden = small.reduce((n, k) => n + k.files.length, 0)
    if (!kept.length || (parts.length > 1 && !program && hidden > next.files.length * 0.6)) {
      closed.add(next)
      continue
    }
    const frame = next === root ? null : next.dir
    if (frame !== null) frames.set(frame, { dir: frame, parent: next.frame })
    const depth = next.depth + 1
    const born = kept.map((k) => ({ ...k, frame, depth }))
    if (loose.length) born.push({ dir: next.dir, files: loose, kind: 'files', frame, depth })
    if (small.length || spare.length) born.push({ dir: next.dir, files: [...small.flatMap((k) => k.files), ...spare], kind: 'more', inside: [...small.sort((a, b) => b.files.length - a.files.length || cmp(a.dir, b.dir)).map((k) => ({ dir: k.dir, files: k.files.length })), ...spare.map((f) => ({ file: f, files: 1 }))], frame, depth })
    parts = parts.flatMap((p) => (p === next ? born : [p]))
  }
  // a small or flat repository: its files are its parts (or the files that use each other, together)
  const few = () => parts.filter((p) => p.kind !== 'more').length < limits.min
  // the loose files that much of the code is, or leans on, are parts too: "fastapi (other files)" hides the framework
  const heavy = (p) => p.kind === 'files' && p.files.length > 2 && worth(p) >= limits.loose && limits.max - parts.filter((x) => x.kind !== 'more').length >= 3
  for (let guard = 0; guard < 3 && (few() || parts.some((p) => !p.split && heavy(p))); guard++) {
    const flat = parts.filter((p) => (few() || heavy(p)) && p.files.length > 1 && !p.split && p.kind !== 'more' && p.kind !== 'file' && p.files.every((f) => dirname(f) === p.dir)).sort((a, b) => b.files.reduce((n, f) => n + sizeOf(f), 0) * (b.dir ? 1 : 1.5) - a.files.reduce((n, f) => n + sizeOf(f), 0) * (a.dir ? 1 : 1.5) || cmp(a.dir, b.dir))[0]
    if (!flat) break
    flat.split = true
    const room = Math.max(3, Math.min(12, limits.max - parts.filter((p) => p.kind !== 'more').length + 1))
    // a source and its header, a component and its styles: one part under one name
    const units = new Map()
    for (const f of flat.files) {
      const stem = f.replace(/\.[^./]+$/, '')
      ;(units.get(stem) || units.set(stem, []).get(stem)).push(f)
    }
    const ranked = [...units.values()].map((list) => ({ list: list.sort((a, b) => sizeOf(b) - sizeOf(a) || cmp(a, b)), size: list.reduce((n, f) => n + sizeOf(f), 0), ties: list.reduce((n, f) => n + useOf(f), 0) }))
    const sizes = ranked.reduce((n, u) => n + u.size, 0) || 1
    const tied = ranked.reduce((n, u) => n + u.ties, 0) || 1
    const weigh = (u) => (u.size / sizes + u.ties / tied / 2) * (aside(u.list[0]) ? 0.2 : 1)
    ranked.sort((x, y) => weigh(y) - weigh(x) || cmp(x.list[0], y.list[0]))
    if (ranked.length < 2) continue
    // (constants, errors and files that only hand on names are left to the end, and off when there is enough to show)
    const own = ranked.filter((u) => !aside(u.list[0]))
    if (ranked.length > 8 && own.length >= 5) ranked.sort((x, y) => aside(x.list[0]) - aside(y.list[0]))
    const shown = ranked.slice(0, ranked.length > 8 && own.length >= 5 ? Math.min(room, own.length) : room)
    const rest = ranked.slice(shown.length).flatMap((u) => u.list)
    const frame = parts.length > 1 && flat.dir ? flat.dir : flat.frame
    if (frame !== flat.frame) frames.set(frame, { dir: frame, parent: flat.frame })
    const born = shown.map((u) => ({ dir: flat.dir, files: u.list, kind: 'file', lead: u.list[0], frame, depth: flat.depth + 1 }))
    if (rest.length) born.push({ dir: flat.dir, files: rest, kind: 'more', inside: rest.map((f) => ({ file: f, files: 1 })), frame, depth: flat.depth + 1 })
    parts = parts.flatMap((p) => (p === flat ? born : [p]))
  }
  const used = new Set(parts.map((p) => p.frame))
  return {
    parts: parts.map((p, i) => ({ id: `p${i + 1}`, dir: p.dir, files: [...p.files].sort(), kind: p.kind, frame: p.frame, inside: p.inside || null, lead: p.lead || null })),
    frames: [...frames.values()].filter((f) => used.has(f.dir) || [...frames.values()].some((g) => g.parent === f.dir && used.has(g.dir))),
  }
}

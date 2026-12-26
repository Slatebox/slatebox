// How many pages a PDF has, before the agent is asked to read it (vision.mjs sourceOf): a file with too many is refused with
// the number allowed, and nothing is charged. Read from the page tree's own count, plain or packed in an object stream. This
// is a look, not a PDF reader: a file that does not say is let through (null), for the provider to judge. Pure.
import { inflateSync } from 'node:zlib'

/** The most pages the agent reads at once: the providers' smallest known limit for a whole PDF. */
export const PDF_PAGES_MOST = 100

const MB = 1024 * 1024
// What a look may cost: the page tree nodes looked at, how far a dictionary reaches, the characters read, what is unpacked,
// how much is searched for the end of a stream and how much packed data is read. (The last two are each more than the largest
// file there is: one whose streams lie one after another never reaches them.)
const LOOK = Object.freeze({ nodes: 5000, reach: 256 * 1024, characters: 24 * MB, streams: 5000, streamBytes: 4 * MB, unpacked: 32 * MB, searched: 24 * MB, packed: 24 * MB })

/** Where the dictionary around `at` begins and ends, or null. budget: the characters left to read. */
function around(text, at, budget) {
  const read = (from, step, end, open, close) => {
    let depth = 0
    for (let i = from; i !== end; i += step) {
      if (--budget.characters < 0) return -1
      const c = text.charCodeAt(i)
      if (c !== open && c !== close) continue
      if (text.charCodeAt(i + step) !== c) continue
      i += step
      if (c === open) depth += 1
      else if (depth === 0) return i
      else depth -= 1
      if (i === end) return -1
    }
    return -1
  }
  const LESS = 60
  const MORE = 62
  const from = read(at - 1, -1, Math.max(-1, at - LOOK.reach), MORE, LESS)
  if (from < 0) return null
  const to = read(at, 1, Math.min(text.length, at + LOOK.reach), LESS, MORE)
  return to < 0 ? null : { from, to: to + 1 }
}

/** The counts of the page trees' roots in this text (a node with a parent is part of a tree already counted). */
function roots(text, budget) {
  const counts = []
  for (const { index } of text.matchAll(/\/Type\s{0,8}\/Pages(?![A-Za-z])/g)) {
    if (--budget.nodes < 0 || budget.characters < 0) break
    const dict = around(text, index, budget)
    if (!dict) continue
    const words = text.slice(dict.from, dict.to)
    const count = /\/Count\s{1,8}(\d{1,9})/.exec(words)
    if (count && !/\/Parent\s{0,8}\d/.test(words)) counts.push(Number(count[1]))
  }
  return counts
}

/** at → where the next 'endstream' is, or -1. What one search went over is known from then on, so no stretch is searched again. */
function streamEnds(text, budget) {
  let known = null
  return (at) => {
    if (known && at >= known.at && (known.end < 0 || at <= known.end)) return known.end
    const end = text.indexOf('endstream', at)
    budget.searched -= (end < 0 ? text.length : end) - at
    known = { at, end }
    return end
  }
}

/** The number of pages, or null when the file does not say. Of several counts (a file saved again keeps its old one) the smallest: nobody is refused by mistake. */
export function pdfPages(bytes) {
  const text = bytes.toString('latin1')
  const budget = { nodes: LOOK.nodes, characters: LOOK.characters, streams: LOOK.streams, unpacked: LOOK.unpacked, searched: LOOK.searched, packed: LOOK.packed }
  const counts = roots(text, budget)
  const streamEnd = streamEnds(text, budget)
  for (const { index } of text.matchAll(/\/Type\s{0,8}\/ObjStm(?![A-Za-z])/g)) {
    if (--budget.streams < 0 || budget.unpacked <= 0 || budget.characters < 0 || budget.searched < 0 || budget.packed < 0) break
    const dict = around(text, index, budget)
    if (!dict || !/\/FlateDecode/.test(text.slice(dict.from, dict.to))) continue
    const start = /^\s{0,8}stream\r?\n/.exec(text.slice(dict.to, dict.to + 20))
    if (!start) continue
    const from = dict.to + start[0].length
    // (a length kept in an object of its own, "12 0 R", is not looked up: the stream's end is)
    const length = Number(/\/Length\s{1,8}(\d{1,9})(?!\d|\s{1,8}\d{1,9}\s{1,8}R)/.exec(text.slice(dict.from, dict.to))?.[1])
    const to = length > 0 ? from + length : streamEnd(from)
    if (to <= from) continue
    const packed = bytes.subarray(from, to)
    budget.packed -= packed.length
    try {
      const out = inflateSync(packed, { maxOutputLength: Math.min(LOOK.streamBytes, budget.unpacked) })
      budget.unpacked -= out.length
      counts.push(...roots(out.toString('latin1'), budget))
    } catch {
      // (encrypted, damaged or too large: it does not say. It may have unpacked to the most there is before it broke, so it
      // counts as that.)
      budget.unpacked -= LOOK.streamBytes
    }
  }
  return counts.length ? Math.min(...counts) : null
}

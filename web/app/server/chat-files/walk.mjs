// The XML of a Word, Excel or PowerPoint file read from left to right, tag by tag, with no tree kept: a sheet of 200,000 cells
// is far more elements than the tree reader (diagram-import/xml.mjs) is given room for. Nothing is resolved: no DTD, no
// entity beyond the five of XML and character numbers, no address. Pure.
import { checkTime } from '../diagram-import/budget.mjs'
import { XmlError, decodeEntities } from '../diagram-import/xml.mjs'

const LOOKS = 4096

/**
 * walk(xml, { open(name, attrs(), empty), close(name), text(words) }): names without their prefix. attrs() reads the tag's
 * attributes when they are wanted. An `open` that answers false ends the walk. A file with a DOCTYPE is refused.
 */
export function walk(xml, { open = () => {}, close = () => {}, text = null }) {
  if (/<!DOCTYPE/i.test(xml)) throw new XmlError('Files with a DOCTYPE are not read.')
  let at = 0
  for (let n = 1; ; n += 1) {
    if (n % LOOKS === 0) checkTime()
    const lt = xml.indexOf('<', at)
    if (lt < 0) return
    if (text && lt > at) text(decodeEntities(xml.slice(at, lt)))
    const mark = xml.charCodeAt(lt + 1)
    if (mark === 33 || mark === 63) { // <! or <?
      const [ends, plain] = xml.startsWith('<!--', lt) ? ['-->', false] : xml.startsWith('<![CDATA[', lt) ? [']]>', true] : mark === 63 ? ['?>', false] : ['>', false]
      const end = xml.indexOf(ends, lt + 2)
      if (end < 0) throw new XmlError('A part of the file is cut short.')
      if (plain && text) text(xml.slice(lt + 9, end))
      at = end + ends.length
      continue
    }
    if (mark === 47) {
      const gt = xml.indexOf('>', lt + 1)
      if (gt < 0) throw new XmlError('A part of the file is cut short.')
      close(localOf(xml.slice(lt + 2, gt).trim()))
      at = gt + 1
      continue
    }
    const gt = tagEnd(xml, lt + 1)
    const empty = xml.charCodeAt(gt - 1) === 47
    let named = lt + 1
    while (named < gt && !SPACE.has(xml.charCodeAt(named)) && xml.charCodeAt(named) !== 47) named += 1
    const name = localOf(xml.slice(lt + 1, named))
    const from = named
    const to = empty ? gt - 1 : gt
    if (open(name, () => attributes(xml.slice(from, to)), empty) === false) return
    if (empty) close(name)
    at = gt + 1
  }
}

const SPACE = new Set([32, 9, 10, 13])
const localOf = (name) => { const colon = name.indexOf(':'); return colon < 0 ? name : name.slice(colon + 1) }

// Where the tag that starts at `from` ends: the first ">" outside its quotes. Each character is looked at once.
function tagEnd(xml, from) {
  for (let at = from; at < xml.length; at += 1) {
    const c = xml.charCodeAt(at)
    if (c === 62) return at
    if (c !== 34 && c !== 39) continue
    at = xml.indexOf(xml[at], at + 1)
    if (at < 0) break
  }
  throw new XmlError('A part of the file is cut short.')
}

/** A tag's attributes by their names without a prefix (r:id is id where the tag has no id of its own). */
function attributes(words) {
  const out = {}
  for (const [, name, two, one] of words.matchAll(/([^\s=]{1,200})\s{0,20}=\s{0,20}(?:"([^"]*)"|'([^']*)')/g)) {
    const value = decodeEntities(two ?? one)
    const local = localOf(name)
    if (local !== name && !name.startsWith('xmlns')) out[name] = value
    if (local === name || !Object.hasOwn(out, local)) out[local] = value
  }
  return out
}

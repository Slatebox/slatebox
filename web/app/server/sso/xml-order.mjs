// Which of two XML nodes comes first in the document: the DOM's own compareDocumentPosition, which @xmldom/xmldom 0.8
// does not have. The xpath package asks a node for it, and without it walks the parent's children for each comparison. The
// answers here are the same as that walk's (scripts/sso-saml-limits.test.mjs compares the two), and quicker for somebody
// in many groups.
//
// Where a node stands among its siblings is remembered, and believed only while the parent still has that very node in
// that place, so a document changed since is looked at again.
//
// No Meteor import: unit-tested with node.
import xmldom from './xmldom.cjs'

const PRECEDING = 0x02
const FOLLOWING = 0x04
const CONTAINS = 0x08
const CONTAINED_BY = 0x10

const above = (node) => node.parentNode || node.ownerElement || null
const isAttributeLike = (node) => node.nodeType === 2 || Boolean(node.ownerElement) || node.isXPathNamespace === true

function depthOf(node) {
  let depth = 0
  for (let at = node; at; at = above(at)) depth += 1
  return depth
}

const places = new WeakMap()
function placeOf(node, list) {
  const known = places.get(node)
  if (known !== undefined && list[known] === node) return known
  for (let i = 0; i < list.length; i += 1) places.set(list[i], i)
  const now = places.get(node)
  if (now === undefined || list[now] !== node) throw new Error('the node is not where its parent says')
  return now
}

/** As the DOM standard says it, for two nodes of one document: what `other` is, seen from `node`. */
export function documentPosition(node, other) {
  if (node === other) return 0
  let a = node
  let b = other
  let depthA = depthOf(a)
  let depthB = depthOf(b)
  for (; depthA > depthB; depthA -= 1) a = above(a)
  if (a === b) return PRECEDING | CONTAINS
  for (; depthB > depthA; depthB -= 1) b = above(b)
  if (a === b) return FOLLOWING | CONTAINED_BY
  while (above(a) !== above(b)) {
    a = above(a)
    b = above(b)
  }
  const parent = above(a)
  if (!parent) throw new Error('the nodes are not in one document')
  // an element's attributes come before its children, the namespaces xpath makes up before both
  const attributes = isAttributeLike(a)
  if (attributes !== isAttributeLike(b)) return attributes ? FOLLOWING : PRECEDING
  if (b.isXPathNamespace) return PRECEDING
  const list = attributes ? parent.attributes : parent.childNodes
  return placeOf(a, list) < placeOf(b, list) ? FOLLOWING : PRECEDING
}

/** Gives every node of @xmldom/xmldom the method, unless a later version brings its own. */
export function knowOrder(document = new xmldom.DOMParser().parseFromString('<a/>', 'text/xml')) {
  let node = Object.getPrototypeOf(document)
  while (Object.getPrototypeOf(node) !== Object.prototype) node = Object.getPrototypeOf(node)
  if (typeof node.compareDocumentPosition === 'function') return
  Object.defineProperty(node, 'compareDocumentPosition', { configurable: true, writable: true, value(other) { return documentPosition(this, other) } })
}

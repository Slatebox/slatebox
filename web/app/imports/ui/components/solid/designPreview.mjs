// A design can have thousands of curves in a single illustration. If making every filled path a solid
// exhausted the entire build, try the original SVGs as pictures on the pages. Only the view gets this copy.
// The check, file writers, suggestions and 2D editor must always see the real notes.
export function artworkPreview(slate, build) {
  // A normal incremental build can have no new parts. A single omitted path can also have a stop.
  if (build.parts?.length || build.flats?.length || build.cuts?.length || build.lines?.length ||
      !build.issues?.some(issue => issue.code === 'too_complex' && issue.level === 'stop')) return null
  const nodes = slate?.nodes
  if (!Array.isArray(nodes) || slate.options?.space3d || slate.creative || Object.keys(slate.boards ?? {}).length) return null
  if (!nodes.some(node => node.options?.sbRole === 'background')) return null
  // Never substitute a picture for an explicit part or a cut, or change what supports one.
  if (nodes.some(({ options: o }) => !o || o.solidKind || o.solidForm || o.solidDepth != null ||
    o.solidBase != null || o.solidThickness != null)) return null
  let found = false
  const shown = nodes.map(node => {
    const o = node.options
    if (o.sbRole !== 'art' || !o.svgContent || o.hidden || o.exportable === false) return node
    found = true
    return { ...node, options: { ...o, solidKind: 'flat' } }
  })
  return found ? { ...slate, nodes: shown } : null
}

// The worker compares its second answer with the empty one. The view never saw that empty build.
// Retire every old shape that went away, but keep the ones the second build has just drawn again.
export function combinePreview(empty, preview) {
  const present = new Set(preview.parts.map(part => part.id))
  const gone = new Set([...empty.removed, ...preview.removed])
  const removed = [...gone].filter(id => !present.has(id))
  return { ...preview, removed, issues: [...empty.issues, ...preview.issues] }
}

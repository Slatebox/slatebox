// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One run of SharePoint diagram, kept in sync: per file, its facts and bytes (2 calls), read by the
// app's own import (the vendor's session), then one slate drawn from it. A file Slatebox does not
// draw (a Word document, a folder, past 5 MB) gets one note saying why instead.
import { count, plain } from '../_shared/text.mjs'
import { graphFromImport } from './model.mjs'

export default async function run(ctx) {
  const microsoft = ctx.vendor.microsoft
  const items = ctx.instance.match?.microsoft?.items || []
  const cursor = ctx.instance.cursor || {}
  const tags = { ...(cursor.tags || {}) }
  const slates = []
  let drawn = 0
  for (const ref of items) {
    const read = await microsoft.diagram(ref)
    const legend = { key: 'legend', anchor: 'legend', text: `Drawn from ${plain(read.name, 120)} in SharePoint or OneDrive. Change the file there and this slate is drawn again; notes you move or edit here stay yours.`, ...(read.webUrl && { link: read.webUrl }) }
    if (read.unsupported) {
      ctx.log('warn', 'not_drawn', `Skipped a file: ${plain(read.reason, 120)}.`)
      slates.push({ role: 'diagram', key: ref, name: `Diagram — ${plain(read.name, 100)}`, graph: { nodes: [], edges: [], frames: [], layout: 'layered' }, notes: [legend, { key: 'unreadable', anchor: 'top-left', text: plain(`${read.name} was not drawn: ${read.reason}.`, 240) }] })
      continue
    }
    const graph = graphFromImport(read.model, { scope: 'f' })
    drawn++
    if (tags[ref] && tags[ref] !== read.cTag) ctx.emit('sharepoint_diagram.updated', { file: plain(read.name, 120), notes: graph.nodes.length, lines: graph.edges.length })
    tags[ref] = read.cTag
    slates.push({ role: 'diagram', key: ref, name: `Diagram — ${plain(read.model.title || read.name, 100)}`, graph, notes: [legend] })
  }
  ctx.setCursor({ tags })
  return {
    desired: { slates },
    summary: `${count(drawn, 'diagram', 'diagrams')} from SharePoint and OneDrive`,
    stats: { modelCalls: 0 },
  }
}

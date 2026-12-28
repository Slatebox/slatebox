// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What the one setting (settings.mcp.linkTools or SLATEBOX_LINK_TOOLS=1; common/shared-links/flag.mjs linkToolsOn) adds to
// what agents are served: the link tools in /mcp?tools=all and in the directory profile (/mcp/apps), new words for the two
// export tools, and the slate's links on what the listed tools answer. It is off until the directories have reviewed the
// server. Off, every list and instruction is byte for byte what it was (scripts/mcp-lists-frozen.test.mjs,
// scripts/link-tools.test.mjs), and an answer says something new only of a link that is already on: the listed tools carry
// it, on /mcp and /mcp/apps alike. links.* is in exec, describe, REST and the CLI, and answers by tool name on /mcp, either
// way: that is where a link is made or ended.
//
// The two directories get the same tools: one product.

/** What /mcp?tools=all lists besides. */
export const LINK_TOOLS = Object.freeze(['get_slate_links', 'share_slate_link', 'turn_off_slate_link', 'list_shared_links'])

const EXPORT_WORDS = Object.freeze({
  export_slate:
    "Export a slate as a file: a PDF (one page or tiled, Letter or A4), a PNG (1x, 2x or 4x) or an SVG, or a draw.io, Excalidraw or Mermaid file to open in those tools. The file's download link works for 15 minutes. links holds the slate's lasting links and who can open each; say is the same as one sentence to give the person.",
  export_presentation:
    "Export a slate's presentation as a PDF or a PowerPoint file with speaker notes, one page or slide per step. The file's download link works for 15 minutes. links holds the lasting links, Present among them, and who can open each; say is the same as one sentence to give the person.",
})

/** What /mcp/apps lists besides, in this order, after the tools it always lists. */
export const DIRECTORY_LINK_TOOLS = Object.freeze([
  { name: 'export_slate', description: EXPORT_WORDS.export_slate },
  { name: 'export_presentation', description: EXPORT_WORDS.export_presentation },
  { name: 'get_slate_links', description: "Get every link to a slate that works now: view, picture files, PowerPoint, present and edit. Each says who can open it and how long it lasts, and say is the same as one sentence to give the person. It changes nothing." },
  { name: 'share_slate_link', description: "Use this when the person asks for a link that anyone can open. It makes one lasting link to the slate as it is now (a page, PNG, SVG and PDF, and with a presentation, Present and PowerPoint), or brings the slate's link up to date. It is held for the person to agree first. It works until it is turned off." },
  { name: 'turn_off_slate_link', description: "End a slate's shared link in every form at once, for everyone who has it. The slate itself stays. linkId is the link's id from get_slate_links, or the slate's shareId. It is held for the person to agree first." },
])

/** The tools whose answer carries the slate's links. */
export const WITH_LINKS = Object.freeze(new Set([
  'create_slate', 'import_mermaid', 'import_diagram', 'edit_slate', 'get_slate', 'show_slate', 'create_presentation', 'export_slate', 'export_presentation',
]))

/** renderExecTool's tools with the setting on: linkTools says so to everything that reads them. */
export function withLinkTools(tools) {
  const typed = tools.typed.map((tool) => {
    if (LINK_TOOLS.includes(tool.name)) {
      const { held: _waits, ...listed } = tool
      return listed
    }
    // an export keeps a file for a while: not a plain read
    // (after the first paragraph comes the method's own description, as for every typed tool)
    if (EXPORT_WORDS[tool.name]) return { ...tool, description: [EXPORT_WORDS[tool.name], ...tool.description.split('\n\n').slice(1)].join('\n\n'), annotations: { ...tool.annotations, readOnlyHint: false } }
    return tool
  })
  return { ...tools, typed, linkTools: true }
}

const SHARE_ID = /^[A-Za-z0-9_-]{1,80}$/
const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

// Withdrawing the invitation leaves the link for anyone on: the agent is told, so the person is not told it is private.
const REVOKE = 'revoke_slate_invite'
async function withLinkStillOn(args, output, read, ends) {
  if (output?.status !== 'completed' || !plain(output.result) || !SHARE_ID.test(args?.shareId)) return output
  const link = await read(args.shareId).then((answer) => answer.link, () => null)
  if (!link) return output
  return { ...output, result: { ...output.result, sharedLink: { linkId: link.linkId }, note: 'The invitation link is off. The slate also has a link that anyone can open, and that one is still on: ' + ends } }
}

/**
 * A listed tool's answer with the slate's links and the ready sentence. read(shareId): links.get as the same person, so
 * nothing is said that they may not know. An answer whose links cannot be read is given without them, never refused.
 * listed: the link tools are on this server's lists; where they are not, an answer is added to only for a slate whose link
 * for anyone is on. directory: this is /mcp/apps, where nothing listed ends a link.
 */
export async function withSlateLinks(toolName, args, output, read, { listed = true, directory = false } = {}) {
  if (toolName === REVOKE) return withLinkStillOn(args, output, read, listed ? 'turn_off_slate_link ends it.' : directory ? 'the person turns it off in Share, on the slate.' : 'slatebox.links.turnOff({ linkId }) in exec ends it.')
  if (!WITH_LINKS.has(toolName) || output?.status !== 'completed' || !plain(output.result)) return output
  const shareId = [output.result.shareId, args?.shareId].find((id) => typeof id === 'string' && SHARE_ID.test(id))
  if (!shareId) return output
  try {
    const { links, say, link } = await read(shareId)
    if (!listed && !link) return output
    return { ...output, result: { ...output.result, links, say } }
  } catch {
    return output
  }
}

// Typed tools that wait (2026-12-21). While the directories review the MCP server, /mcp, /mcp?tools=all and /mcp/apps
// list exactly what they listed (scripts/mcp-lists-frozen.test.mjs). A new method still reaches agents the day it ships:
// its action says `heldTool: true`, so exec, describe, REST, the typed client, the CLI and self-hosted servers have it,
// and its typed tool answers by name on /mcp, but no list shows it.
//
// Every held tool is written here by name, as its action declares it, and nowhere else: a tool that is missing from
// ?tools=all and from this list fails scripts/held-tools.test.mjs. When the review closes, the flags and these lines go
// together, and the lists are recorded again.
//
// On the action:
//   heldTool: true,
//   words: 'poster flyer Instagram post social banner',      // what people call it, for describe
//   toolset: 'exports',                                       // or another of TOOL_ONLY_TOOLSETS (client-render.mjs)
//   tool: { name: 'start_design', description: '...' },       // the words the listed tool will have
export const HELD_TOOLS = Object.freeze([
  // 'start_design', // designs.start, since 2026-12-__
  'lift_presentation_steps', // presentations.setLift, since 2026-12-22 (only where 3D is on)
])
// The methods whose listed tool keeps an old sentence for the same wait (HELD_WORDS, web/app/server/actions/agent-surface.mjs).
export const HELD_SENTENCES = Object.freeze([
  'slates.updateSettings', // it named security.set for who can see a slate, which is a threat model's
])
export const isHeld = (name) => HELD_TOOLS.includes(name)

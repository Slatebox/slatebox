// The two switches of shared links (server/shared-links), read from the server's settings and environment. Pure.
//
// settings.sharedLinks.enabled: false turns shared links off on this server: none can be made or copied, and the ones there
// are stop opening until it is taken out again (or each is turned off for good, which always works). On by default.
//
// settings.mcp.linkTools: true (or SLATEBOX_LINK_TOOLS=1) lists the link tools for agents and adds every link to what the
// listed tools answer (server/mcp/link-tools.mjs). Off by default: while the directories review the server, every served
// tool list stays byte for byte what it was, and an answer carries the links only once one for anyone is on
// (scripts/link-tools.test.mjs).

export const SHARED_LINKS_OFF = 'Shared links are turned off on this server.'

// the browser sees only the public half of the settings: server/shared-links/meteor.js says there when they are off
export const sharedLinksOn = (settings) => settings?.sharedLinks?.enabled !== false && settings?.public?.sharedLinksOff !== true
export const sharedLinksHere = () => sharedLinksOn(globalThis.Meteor?.settings)

export const linkToolsOn = (env, settings) =>
  ['1', 'true', 'on'].includes(String(env?.SLATEBOX_LINK_TOOLS ?? '').trim().toLowerCase()) || settings?.mcp?.linkTools === true

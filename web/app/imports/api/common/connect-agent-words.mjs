// The words of "Connect your agent (MCP)" (connect-agent-sheet.mjs re-exports them): the menus' row needs only these, so
// the first load carries them without the sheet's install steps (perf/eager-headroom-1218).
// eslint-disable-next-line import/prefer-default-export
export const CONNECT_AGENT_WORDS = Object.freeze({
  label: 'Connect your agent (MCP)',
  hint: 'Claude, ChatGPT, Cursor and more',
  title: 'Connect your agent',
  address: 'MCP server address',
  copy: 'Copy',
  copied: 'Copied',
  more: 'Every step, VS Code too',
  oneClick: 'One click',
  oneClickHint: 'Opens the editor and adds Slatebox; you sign in when it first connects.',
  claudeDirectory: 'Open Claude’s connector directory',
})

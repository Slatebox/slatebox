// Writes the three reference pages of what an agent can call (scripts/advertised-surface.mjs, scripts/connector-tools.mjs):
//   docs/agent-tools.md        every method of the open-source app, by area
//   docs/agent-tools-cloud.md  the enterprise tools hosted MCP, exec and the API serve beside them, by name and title
//   docs/connector-tools.md    the tools on /mcp/apps, each marked read, write or sensitive write
// Run after adding or renaming an action:
//   node scripts/generate-agent-tools-doc.mjs
// scripts/agent-coverage.test.mjs, scripts/advertised-surface.test.mjs and scripts/connector-tools.test.mjs fail when a page is out of date.
import { writeFile } from 'node:fs/promises'
import { renderCoreToolsDoc, renderEnterpriseToolsDoc } from './advertised-surface.mjs'
import { renderConnectorToolsDoc } from './connector-tools.mjs'

await writeFile(new URL('../docs/agent-tools.md', import.meta.url), renderCoreToolsDoc())
await writeFile(new URL('../docs/agent-tools-cloud.md', import.meta.url), renderEnterpriseToolsDoc())
await writeFile(new URL('../docs/connector-tools.md', import.meta.url), renderConnectorToolsDoc())

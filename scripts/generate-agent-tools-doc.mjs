// Writes the two reference pages of what an agent can call (scripts/advertised-surface.mjs):
//   docs/agent-tools.md        every method of the open-source app, by area
//   docs/agent-tools-cloud.md  the enterprise tools hosted MCP, exec and the API serve beside them, by name and title
// Run after adding or renaming an action:
//   node scripts/generate-agent-tools-doc.mjs
// scripts/agent-coverage.test.mjs and scripts/advertised-surface.test.mjs fail when a page is out of date.
import { writeFile } from 'node:fs/promises'
import { renderCoreToolsDoc, renderEnterpriseToolsDoc } from './advertised-surface.mjs'

await writeFile(new URL('../docs/agent-tools.md', import.meta.url), renderCoreToolsDoc())
await writeFile(new URL('../docs/agent-tools-cloud.md', import.meta.url), renderEnterpriseToolsDoc())

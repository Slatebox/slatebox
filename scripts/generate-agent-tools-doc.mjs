// Writes docs/agent-tools-cloud.md: the enterprise tools hosted MCP, exec and the API serve, by name and title
// (scripts/advertised-surface.mjs). Run after adding or renaming an enterprise action:
//   node scripts/generate-agent-tools-doc.mjs
// scripts/advertised-surface.test.mjs fails when the page is out of date.
import { writeFile } from 'node:fs/promises'
import { renderEnterpriseToolsDoc } from './advertised-surface.mjs'

await writeFile(new URL('../docs/agent-tools-cloud.md', import.meta.url), renderEnterpriseToolsDoc())

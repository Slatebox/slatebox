// What people call a recipe's Sync to GitHub keeper (the github-mermaid-sync recipe), in the app's core
// (chat) and in enterprise/ (enterprise/common/recipes/sync-naming.mjs) alike. Owner 2026-12-07: one name,
// "Sync to GitHub". Its old names, "Diagram keeper" and "Diagrams as code", still find it in chat.
// enterprise/common/recipes/sync-naming.mjs writes the same words again (common/ imports only its own folder);
// scripts/sync-to-github-naming.test.mjs holds the two equal.
// Browser-safe: data only.

export const SYNC_TO_GITHUB = 'Sync to GitHub'
export const KEEPER_RECIPE = 'github-mermaid-sync'

/** The words that name the keeper in chat, old and new ("the diagram keeper", "diagrams as code", "sync to github"). */
export const SYNC_ALIASES = /^(?:the\s+|my\s+|our\s+)?(?:diagram\s+keeper|diagrams?[\s-]+as[\s-]+code|sync(?:ing)?\s+to\s+git\s?hub|git\s?hub\s+sync)$/i
export const namesKeeper = (words) => SYNC_ALIASES.test(String(words ?? '').trim())

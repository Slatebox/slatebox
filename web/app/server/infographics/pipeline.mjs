// The infographic agent pipeline (owner AppC, A4 and P2-6). See docs/infographics-contract.md §5.
// Stub from the contract commit: signatures only.
//
// 1. facts:   brief + sources (URLs through the existing safe reader, pasted text, selected
//             notes) → fact sheet (surface `infographic`, prompt infographic.facts).
// 2. plan:    fact sheet → content JSON (prompt infographic.plan). Words and facts only.
// 3. compile: compileVariants (AppA) → 3 variants.
// 4. check:   bounding boxes (overflow, collisions, text under minTextSize, tight to the border)
//             then one vision critique per variant (surface infographic.critique), at most
//             CONFIG_DEFAULTS.critiqueRounds fix rounds, as Fix lists back into compile.
// 5. land:    the picked variant as agent edits the person keeps or discards (write mode propose).

/** → { planId, factSheet, content, unsourced: string[], variants: Array<{ variantId, themeId, layout, previewOps, problems }> } */
export async function planInfographic(_context, _input) {
  throw new Error('infographics: planInfographic is not built yet (AppC)')
}

/** The optional image hero (P2-6): → { noteOps, record.hero } or a refusal ({ refused: 'cap' | 'off' | 'allowance' }). */
export async function makeHero(_context, _input) {
  throw new Error('infographics: makeHero is not built yet (AppC)')
}

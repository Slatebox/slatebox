// Slatebox's own finished designs (library-designs, seeded by server/library/slate-pack.mjs) are free to use for anything,
// printed and sold too, with no credit. What a design is made of, and why, is in docs/design-rights.md. A person's design,
// and a copy of ours that somebody publishes, keeps the library's own license (library-model.mjs).
export const isOwnDesign = (item) => item?.origin === 'builtin' && item.kind === 'slate' && /^design-/.test(item.slug || '')
export const OWN_DESIGN_LINE = 'Free to use, change and share, for your business and in print too. No credit needed.'
export const OWN_DESIGN_URL = 'https://github.com/Slatebox/slatebox/blob/main/docs/design-rights.md'

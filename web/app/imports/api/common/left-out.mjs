// What a restored version or an import says, once, when pictures or drawings it holds were not kept (plain-stored.mjs):
// one of the answer's warnings, for a person's page and for an agent alike.
export const LEFT_OUT = "Some pictures or drawings couldn't be kept. Everything else is here."

/** A restored version took the place of what someone else had saved just before (server/slate-versions/core.mjs `others`). */
export const OTHERS_REPLACED = 'Changes other people made just before were replaced.'
export const KEPT_IN_VERSIONS = 'The slate as it was is in Versions.'
export const REPLACED = `${OTHERS_REPLACED} ${KEPT_IN_VERSIONS}`

/** The sentence for what a save or a reading left out (drawingsLeft), or null when everything was kept. */
export const leftOutOf = (refused) => (refused?.notes?.length ? LEFT_OUT : null)

/** The page's notice for an answer that says so, or null. */
export const leftOutNotice = (answer) => (answer?.warnings?.includes(LEFT_OUT) ? { visible: true, text: LEFT_OUT, severity: 'warning', autoHide: 12000 } : null)

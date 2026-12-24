// Which kinds have finished designs to show, without loading any of them (starters.mjs holds them, and checks this list).
const WITH = new Set(['invitation', 'flyer', 'poster', 'menu', 'card', 'business-card', 'post', 'story'])
export const hasStarters = (kind) => WITH.has(kind)

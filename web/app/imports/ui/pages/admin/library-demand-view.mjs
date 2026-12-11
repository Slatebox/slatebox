// The words of Admin › Library review › Demand (LibraryDemand.jsx). Pure: tested in scripts/library-demand.test.mjs.

export const DEMAND_COLUMNS = Object.freeze([
  { id: 'item', label: 'Item' },
  { id: 'views', label: 'Views' },
  { id: 'plays', label: 'Plays' },
  { id: 'completes', label: 'Finished' },
  { id: 'copies', label: 'Copies' },
  { id: 'shares', label: 'Shares' },
  { id: 'completionRate', label: 'Finish rate' },
])

const KIND_WORDS = Object.freeze({
  course: 'Course', presentation: 'Presentation', infographic: 'Infographic', component: 'Smart component', recipe: 'Recipe', slate: 'Slate',
})

export const demandKindLabel = (kind) => KIND_WORDS[kind] || 'Item'

/** A finish rate as shown: a whole percent, or a dash with no plays. */
export const demandRate = (rate) => (Number.isFinite(rate) ? `${rate}%` : '–')

export const DEMAND_FINE = 'Views are item pages opened, plays are players started, finished is a course’s finale or a deck’s last step, copies include adds and branches, and shares are links copied or share pictures fetched by link previews. Each person or browser counts once per item and day. Slatebox staff, administrators, test accounts, crawlers and each item’s author are left out. The counts stay on this server and hold no names or addresses.'

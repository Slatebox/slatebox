import { NEWS } from '../art/words3.mjs'
export const CASES = { ...NEWS, slab: { ...NEWS.full, pair: 'slab', theme: 'green' }, a4: { ...NEWS.full, size: 'a4' }, booklet: { ...NEWS.least, size: 'booklet' }, post: { ...NEWS.owner, size: 'post' }, story: { ...NEWS.full, size: 'story' }, dark: { ...NEWS.owner, theme: { main: '#f3e9d2', accent: '#e2a33b', sun: '#d95d39', paper: '#1d2430' } } }

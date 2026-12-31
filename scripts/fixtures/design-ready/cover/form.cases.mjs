const S = (text) => ({ text, sample: true })
export const CASES = {
  short: { ask: 'a cover for my roadmap presentation', content: { scene: 'rings', title: 'Roadmap 2027', line: 'What we build next, what we stop, and why.', who: S('Your name and role') } },
  review: { content: { scene: 'steps', title: 'Third quarter review', line: 'Revenue, hiring and the two bets that paid off', who: 'Dana Whitfield, Finance', host: 'Alder & Finch', day: 'October 14, 2027' } },
  long: { theme: 'forest', content: { scene: 'field', title: 'How sleep changes what third graders remember from the day before', line: 'A two-year study in eleven public schools', who: 'Dr. Margarethe Oyelaran-Lindqvist, University of Northern Lakes', host: 'Department of Developmental Psychology', day: 'March 2027' } },
  spanish: { pair: 'plex', theme: 'wine', content: { scene: 'steps', title: 'Presupuesto participativo del municipio', line: 'Qué se votó, qué se hizo y qué falta por hacer', who: 'Lucía Fernández, Concejalía de Barrios', day: 'Junio de 2027' } },
  data: { content: { scene: 'field', title: 'Agents at work', line: 'What a year of logs tells us', who: 'Priya Raman', host: 'Northwind Labs' } },
  report: { size: 'letter', content: { scene: 'rings', title: 'Annual report 2026', line: 'Twelve months in forty pages', who: 'Harbor Trust', day: 'January 2027' } },
}
// a person's own two or three colors, a pale set and a dark one
const first = Object.values(CASES)
CASES.theirPale = { ...first[1], theme: { main: '#f2c4cf', accent: '#8ccfc4', sun: '#fdeeb0' } }
CASES.theirDark = { ...first[0], ask: undefined, theme: { main: '#2a1a4a', accent: '#6a1b3a', sun: '#3a5a2a' } }

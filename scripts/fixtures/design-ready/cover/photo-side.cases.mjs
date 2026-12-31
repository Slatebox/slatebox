import { photo } from '../art/stand-in.mjs'
const S = (text) => ({ text, sample: true })
export const CASES = {
  short: { ask: 'cover for my presentation about urban gardens', content: { scene: 'leaves', title: 'Urban gardens', line: 'What grows on eleven rooftops', who: S('Your name') } },
  city: { content: { scene: 'city', title: 'Housing after the boom', line: 'Who builds, who rents and who waits', who: 'Dana Whitfield', host: 'Alder & Finch Research', day: 'October 14, 2027' } },
  long: { pair: 'young', content: { scene: 'sails', title: 'A five-year plan for the Northern Lakes Regional Harbor Authority', line: 'Dredging, docks and a ferry that finally runs on Sundays', who: 'Margarethe Oyelaran-Lindqvist, Chief Engineer', host: 'Northern Lakes Regional Harbor Authority', day: 'March 2027' } },
  spanish: { theme: 'plum', content: { scene: 'city', title: 'El mercado de Santa Lucía', line: 'Cien puestos, tres generaciones y un tejado nuevo', who: 'Lucía Fernández', day: 'Junio de 2027' } },
  photo: { theme: 'dusk', content: { photo: { stand: (id, box, c) => photo(id, box, c, 'cafe') }, title: 'Our café in numbers', line: 'Two years, one espresso machine', who: 'Sam Okafor', day: 'January 2027' } },
  report: { size: 'letter', content: { scene: 'leaves', title: 'Volcano project', line: 'How ash becomes soil', who: 'Mia Hernandez, Grade 6', day: 'May 2027' } },
}
// a person's own two or three colors, a pale set and a dark one
const first = Object.values(CASES)
CASES.theirPale = { ...first[1], theme: { main: '#f2c4cf', accent: '#8ccfc4', sun: '#fdeeb0' } }
CASES.theirDark = { ...first[0], ask: undefined, theme: { main: '#2a1a4a', accent: '#6a1b3a', sun: '#3a5a2a' } }

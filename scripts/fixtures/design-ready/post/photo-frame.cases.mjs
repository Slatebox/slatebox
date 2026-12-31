import { photo } from '../art/stand-in.mjs'
const S = (text) => ({ text, sample: true }), cafe = { stand: (id, box, c) => photo(id, box, c, 'cafe') }, blue = { stand: (id, box, c) => photo(id, box, c, 'harbor') }
export const CASES = {
  cafe: { ask: 'a post for our new winter menu with this photo', content: { photo: cafe, title: 'The winter menu is here', line: 'Cardamom buns, chestnut soup and the good hot chocolate.', act: 'From Monday', host: S('Name of your café') } },
  square: { size: 'square', theme: 'clay', pair: 'sans', content: { photo: cafe, title: 'Dos por uno', line: 'Todos los martes, todo el día.', facts: [{ label: 'Cuándo', value: 'Solo martes' }, { label: 'Dónde', value: 'Calle Olmo 14' }], host: 'Café Olmo' } },
  long: { theme: 'pine', content: { photo: blue, title: 'Our Northern Lakes Harbor House is open again', line: 'Eleven rooms, one long porch and a breakfast people drive for.', act: 'Book for June', facts: [{ label: 'Where', value: '2400 Lakeshore Boulevard' }], host: 'Harbor House' } },
  story: { size: 'story', content: { photo: blue, title: 'We moved!', line: 'Same bread, bigger window.', act: 'Come see', host: 'Alder Street Bakery' } },
}
// a person's own two or three colors, a pale set and a dark one
const first = Object.values(CASES)
CASES.theirPale = { ...first[1], theme: { main: '#f2c4cf', accent: '#8ccfc4', sun: '#fdeeb0' } }
CASES.theirDark = { ...first[0], ask: undefined, theme: { main: '#2a1a4a', accent: '#6a1b3a', sun: '#3a5a2a' } }

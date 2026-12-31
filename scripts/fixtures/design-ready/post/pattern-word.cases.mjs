const S = (text) => ({ text, sample: true })
export const CASES = {
  fridays: { ask: 'we’re open late Fridays from May 2', content: { scene: 'sun', title: 'Late Fridays start May 2', line: 'Same shop, same people, longer evenings.', act: 'Come after work', host: S('Name of your shop') } },
  quote: { pair: 'lilita', content: { scene: 'bloom', title: 'Plant it anyway.', host: 'Hollis Garden Club' }, size: 'square' },
  spanish: { content: { scene: 'party', title: 'Hoy hay conchas recién hechas', line: 'De vainilla, de chocolate y una rosa para quien madrugue.', facts: [{ label: 'Desde', value: 'las 7 de la mañana' }, { label: 'Dónde', value: 'Calle Olmo 14' }], host: 'Panadería La Espiga' } },
  long: { pair: 'lilita', content: { scene: 'wave', title: 'Swim lessons for grown-ups who never learned', line: 'Six Tuesdays in the warm pool with a patient teacher and nobody watching.', facts: [{ label: 'Starts', value: 'Tuesday, September 14' }, { label: 'Price', value: '$60 for all six' }, { label: 'Where', value: 'Northside Community Pool' }], host: 'Northside Community Recreation Department' } },
  story: { size: 'story', content: { scene: 'bloom', title: 'Happy Mother’s Day', line: 'Brunch is on us if she brings her mother.', act: 'Sunday, 9 to 2', host: 'Juniper Café' } },
  square: { size: 'square', content: { scene: 'sun', title: 'Two for one tacos', line: 'Every Tuesday, all day.', act: 'Bring a friend', host: 'Taco Norte' } },
}
// a person's own two or three colors, a pale set and a dark one
const first = Object.values(CASES)
CASES.theirPale = { ...first[1], theme: { main: '#f2c4cf', accent: '#8ccfc4', sun: '#fdeeb0' } }
CASES.theirDark = { ...first[0], ask: undefined, theme: { main: '#2a1a4a', accent: '#6a1b3a', sun: '#3a5a2a' } }

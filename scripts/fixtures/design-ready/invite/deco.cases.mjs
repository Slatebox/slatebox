const S = (text) => ({ text, sample: true }), labels = {}
export const CASES = {
  fifty: { ask: 'invitación para los 50 de mi papá', theme: 'emerald', content: { labels, lead: 'Está usted invitado', title: 'Los 50 de papá', who: S('Su nombre'), line: 'Cena, música y un brindis que él todavía no conoce', day: S('Día y hora'), place: S('Lugar'), rsvp: S('Teléfono para confirmar') } },
  anniversary: { theme: 'midnight', content: { labels, lead: 'Together with their children', title: 'Golden Night', who: 'Eleanor & Walter Abernathy', line: 'Fifty years married, one more dance', day: 'Saturday, October 9', time: '7 in the evening', place: 'The Orpheum Ballroom', address: '910 Hennepin Avenue', rsvp: 'RSVP to Claire, 555-0148', notes: [{ text: 'Black tie, or your best try' }] } },
  newyear: { theme: 'ink', pair: 'poiret', content: { labels, lead: 'Dinner, dancing, midnight', title: 'New Year’s Eve', day: 'December 31', time: '8 pm to 1 am', place: 'Our place, 31 Birch Road', rsvp: 'Tell Sam by the 20th' } },
  long: { theme: 'oxblood', content: { labels, lead: 'Please join us for the wedding reception of', title: 'Maximiliana & Bartholomew', who: 'Featherstonehaugh–Castellanos', line: 'Supper at eight, a small orchestra at nine, and a carriage home whenever you like', day: 'Saturday, the eighteenth of September', time: 'half past seven in the evening', place: 'The Grand Hall of the Northern Lakes Museum', address: '2400 Lakeshore Boulevard', rsvp: 'Kindly reply by August 15', notes: [{ text: 'Dancing shoes encouraged' }] } },
  story: { theme: 'midnight', size: 'story', content: { labels, lead: 'Save the date', title: 'Rosa turns 70', line: 'Dinner first, then the band', day: 'Friday, March 12', time: '7 pm', place: 'Casa Marina', rsvp: 'Tell Inés by March 1' } },
  post: { theme: 'ink', size: 'post', content: { labels, lead: 'The library foundation invites you', title: 'Winter Gala', line: 'Supper, a string trio and an auction of first editions', day: 'Saturday, December 4', time: '6 pm', place: 'Reading Room, Main Library', rsvp: 'Tickets at the desk' } },
}
// a person's own two or three colors, a pale set and a dark one
const first = Object.values(CASES)
CASES.theirPale = { ...first[1], theme: { main: '#f2c4cf', accent: '#8ccfc4', sun: '#fdeeb0' } }
CASES.theirDark = { ...first[0], ask: undefined, theme: { main: '#2a1a4a', accent: '#6a1b3a', sun: '#3a5a2a' } }

const S = (text) => ({ text, sample: true }), labels = {}
export const CASES = {
  spanish: { content: { labels, lead: 'Con la bendición de nuestros padres', who: 'Guadalupe & José Antonio', title: 'nos casamos', day: 'Sábado 9 de octubre de 2027', time: '6 de la tarde', place: 'Hacienda San Gabriel', address: 'Camino Real 12, Cuernavaca', rsvp: 'Confirma antes del 1 de septiembre' } },
  wedding: { ask: 'wedding invitation for Nora and Sam, September 18, a farm in Vermont', content: { labels, lead: 'With joy, we invite you to the wedding of', who: 'Nora & Sam', title: 'September 18, 2027', time: S('Start time'), place: 'A farm in Vermont', address: S('Address of the farm'), rsvp: S('Answer by, and to whom') } },
  french: { theme: 'rose', pair: 'vibes', content: { labels, lead: 'Avec leurs parents', who: 'Léa & Hugo', title: 'se marient', line: 'Cérémonie, dîner sous les tilleuls et danse jusqu’au matin', day: 'Le samedi 12 juin 2027', time: '15 h 30', place: 'Domaine des Tilleuls', address: 'Route de Saint-Rémy, Beaune', rsvp: 'Réponse avant le 1er mai' } },
  long: { theme: 'blue', content: { labels, lead: 'Together with their families', who: 'Alexandrina Featherstonehaugh & Christopher Montgomery-Okonkwo', title: 'are getting married', day: 'Saturday, October 16, 2027', time: 'four in the afternoon', place: 'Saint Bartholomew Chapel', address: '1400 North Prospect Avenue, Marquette', rsvp: 'Kindly reply by September 1', notes: [{ text: 'Supper and dancing to follow' }] } },
  shower: { theme: 'sage', content: { labels, title: 'A baby shower for Priya', line: 'Lunch in the garden, small gifts, no games', day: 'Sunday, May 9', time: '12 to 3 pm', place: 'Ana’s garden, 31 Birch Road', rsvp: 'Tell Ana by May 1, 555-0148' } },
  story: { size: 'story', theme: 'night', content: { labels, lead: 'Save the date', who: 'Inés & Mateo', title: 'October 2, 2027', place: 'Lisbon', rsvp: 'Invitation to follow' } },
  post: { size: 'post', theme: 'rose', content: { labels, lead: 'She is here', who: 'Clara June', title: 'Born March 3', line: 'Seven pounds, one ounce, and a great deal of hair', rsvp: 'Love, Ruth & Daniel' } },
}
// a person's own two or three colors, a pale set and a dark one
const first = Object.values(CASES)
CASES.theirPale = { ...first[1], theme: { main: '#f2c4cf', accent: '#8ccfc4', sun: '#fdeeb0' } }
CASES.theirDark = { ...first[0], ask: undefined, theme: { main: '#2a1a4a', accent: '#6a1b3a', sun: '#3a5a2a' } }

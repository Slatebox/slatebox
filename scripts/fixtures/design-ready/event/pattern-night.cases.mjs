const S = (text) => ({ text, sample: true }), labels = { day: 'When', place: 'Where', act: 'Come along' }
export const CASES = {
  chess: { ask: 'poster for a chess night', theme: 'day', content: { labels, thing: 'pawn', title: 'Chess Night', line: 'Beginners, grandmasters and everyone in between', day: S('Day and start time'), place: S('Name of the place'), act: 'All boards provided', host: S('Your club’s name') } },
  vinyl: { theme: 'dusk', content: { labels, thing: 'record', title: 'Record Swap & Listening Party', line: 'Bring ten, go home with ten others', day: 'Sat, March 13', time: '4 to 10 pm', place: 'The Lantern Room', address: '218 Water Street, Duluth', what: ['Crates from 14 collectors', 'Two turntables, open deck', 'Repair table for old needles', 'Coffee until 6, beer after'].map((text) => ({ text })), act: '$5 at the door', host: 'Twin Ports Vinyl Club', reach: 'twinportsvinyl.example' } },
  soccer: { theme: 'pitch', pair: 'tall', size: 'a4', content: { labels: { day: 'Cuándo', place: 'Dónde', act: 'Ven' }, thing: 'ball', title: 'Torneo de fútbol del barrio', line: 'Ocho equipos, dos canchas y una final bajo las luces', day: 'Sábado 15 de mayo', time: 'de 10 a 18 h', place: 'Parque Benito Juárez', act: 'Entrada libre', host: 'Liga Vecinal San Miguel', reach: '555 0148' } },
  long: { theme: 'club', content: { labels, thing: 'dice', title: 'Saint Bartholomew Neighborhood Board Game Marathon', line: 'Twelve hours, two hundred games, one very long table and a kitchen that never closes', day: 'Saturday, November 27', time: '10 am to 10 pm', place: 'Saint Bartholomew Community Center', address: '1400 North Prospect Avenue', act: 'Free, all ages', host: 'Friends of the Community Center', reach: '(612) 555-0148' } },
  post: { theme: 'dusk', size: 'post', content: { labels, thing: 'microphone', title: 'Open Mic Friday', line: 'Five minutes each. Songs, poems, one bad joke.', day: 'Fri, Feb 12', time: '8 pm', place: 'Corner Café, Mill Street', act: 'Sign up at 7:30', host: 'Corner Café' } },
  story: { theme: 'day', size: 'story', pair: 'tall', content: { labels, thing: 'basketball', title: '3 on 3 Hoops', line: 'Bring two friends and a water bottle', day: 'Sun, June 6', time: 'noon', place: 'Hall Park courts', host: 'Eastside Rec' } },
}
// a person's own two or three colors, a pale set and a dark one
const first = Object.values(CASES)
CASES.theirPale = { ...first[1], theme: { main: '#f2c4cf', accent: '#8ccfc4', sun: '#fdeeb0' } }
CASES.theirDark = { ...first[0], ask: undefined, theme: { main: '#2a1a4a', accent: '#6a1b3a', sun: '#3a5a2a' } }

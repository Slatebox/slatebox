const S = (text) => ({ text, sample: true })
export const CASES = {
  teacher: { ask: 'thank you card for my daughter’s teacher Ms. Reed', content: { front: 'Thank you, Ms. Reed', inside: 'For every question you answered twice, and for the way she comes home and teaches me what you taught her.', from: S('Your names') } },
  mother: { theme: 'blush', pair: 'instrument', content: { front: 'Feliz día, mamá', inside: 'Por las flores que siempre pusiste tú en la mesa. Hoy te tocan a ti.', from: 'Lucía y Tomás' } },
  well: { theme: 'dusk', content: { front: 'Get well soon', name: 'Coach Bartholomew', inside: 'The team drew straws and nobody wants to run the drills without you. Take all the time you need, and then a little more. We are keeping your whistle warm.', from: 'The Northside Under-12s' } },
}
// a person's own two or three colors, a pale set and a dark one
const first = Object.values(CASES)
CASES.theirPale = { ...first[1], theme: { main: '#f2c4cf', accent: '#8ccfc4', sun: '#fdeeb0' } }
CASES.theirDark = { ...first[0], ask: undefined, theme: { main: '#2a1a4a', accent: '#6a1b3a', sun: '#3a5a2a' } }

const S = (text) => ({ text, sample: true })
export const CASES = {
  friend: { ask: 'birthday card for my best friend', content: { scene: 'daisy', front: 'You’re how old?', inside: 'Impossible. We were twenty-six about a week ago. Come over, there is cake, and nobody is counting the candles.', from: S('Your name') } },
  german: { content: { scene: 'rainbow', front: 'Alles Gute, Oma!', inside: 'Achtzig Jahre, und immer noch die schnellste am Kuchenbuffet. Wir haben dich lieb.', from: 'Jonas, Mia und Ben' } },
  long: { pair: 'lemon', content: { scene: 'sway', front: 'Congratulations, graduate!', name: 'Maximiliana', inside: 'Four years, eleven part-time jobs and one very patient cat. You did every bit of it yourself, and we got to watch. Go and sleep for a week, then go and do whatever comes next.', from: 'Your proud and noisy family' } },
}
// a person's own two or three colors, a pale set and a dark one
const first = Object.values(CASES)
CASES.theirPale = { ...first[1], theme: { main: '#f2c4cf', accent: '#8ccfc4', sun: '#fdeeb0' } }
CASES.theirDark = { ...first[0], ask: undefined, theme: { main: '#2a1a4a', accent: '#6a1b3a', sun: '#3a5a2a' } }

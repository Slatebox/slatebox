// An invitation with a drawing on it and two notes beside it, the drawing stored as the engine stores one (its color slots
// named, its viewBox beside it): what color-pick.spec.mjs and color-pick-live.spec.mjs put on their slates.
import { board, invitation } from '../design-page.mjs'

export const birdArt = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80"><path d="M10 60 Q50 0 90 60 Z" fill="#c8372d" data-sb-token-fill="main"/><path d="M30 60 L50 30 L70 60 Z" fill="#8f2219" data-sb-token-fill="main-dark"/></svg>'

export const pageAndNotes = () => [...invitation(), ...board()].map(({ options, ...node }) => {
  // (lines with room for themselves: a note too low for its words grows a little each time it is drawn anew)
  if (!options.artwork) return { ...node, options: options.pageId ? { ...options, height: Math.max(options.height, 40) } : options }
  const { svg, ...artwork } = options.artwork
  return { ...node, options: { ...options, svgContent: birdArt, artwork: { ...artwork, viewBox: [0, 0, 100, 80] } } }
})

/** A letter-size notice with twenty lines of small print: a label has no room for all of them. */
export const crowdedNotice = () => {
  const box = { groupId: 'g-notice', pageId: 'notice', shape: 'rectangle', borderWidth: 0, backgroundColor: 'transparent', foregroundColor: '#1f2a44', fontFamily: 'Inter', textBox: true, textXAlign: 'left' }
  const lines = ['Bring a coat, the yard is cold after dark', 'Doors open at half past five', 'Tools are here, gloves are yours', 'Children come with a grown-up', 'Soup and bread at seven', 'Park behind the school, not on Mill Lane', 'Seedlings to take home are by the gate', 'Bring back the pots when you are done with them', 'The hall is open when it rains', 'Ask Beatriz for the key to the shed']
  return [
    { options: { id: 'notice', name: 'Notice', text: '', shape: 'rectangle', xPos: 0, yPos: 0, width: 816, height: 1056, borderWidth: 0, backgroundColor: '#ffffff', groupId: 'g-notice', page: { v: 1, unit: 'in', w: 8.5, h: 11, bleed: 0.125, margin: 0.25, name: 'Notice', index: 0 } } },
    { options: { ...box, id: 'notice-head', partName: 'Name', text: 'Garden evening', xPos: 72, yPos: 90, width: 672, height: 90, fontSize: 72 } },
    { options: { ...box, id: 'notice-day', partName: 'Day', text: 'Friday, May 7', xPos: 72, yPos: 210, width: 672, height: 48, fontSize: 36 } },
    ...[...lines, ...lines.map((line) => `Also: ${line[0].toLowerCase()}${line.slice(1)}`)].map((text, i) => ({ options: { ...box, id: `notice-${i}`, partName: `Line ${i + 1}`, text, xPos: 72, yPos: 300 + i * 36, width: 672, height: 30, fontSize: 18 } })),
  ]
}

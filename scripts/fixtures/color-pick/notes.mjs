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

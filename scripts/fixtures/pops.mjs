// Ice pops and other things as small drawings, for the tests of what counts as nearly the same (design/alike.mjs).
const svg = (inside, box = '0 0 400 300') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${inside}</svg>`
export const art = (inside, title = 'A drawing') => ({ svg: svg(inside), title, fit: 'meet', align: 'xMidYMid', tokens: {} })
export const pop = (turn, { x = 200, y = 150, w = 130, h = 210, dark = '#3d1420', light = '#bfdc7a', bite = 30, title = 'A pistachio ice cream bar dipped in chocolate' } = {}) => art(
  `<g transform="translate(${x} ${y}) rotate(${turn})"><rect x="-12" y="${h / 2 - 10}" width="24" height="70" rx="12" fill="#e9c67c"/><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${w / 2.2}" fill="${dark}"/><circle cx="${w / 2 - 8}" cy="${-h / 2 + 16}" r="${bite}" fill="${light}"/></g>`, title)
export const cone = art('<path d="M150 150 L200 285 L250 150 Z" fill="#e0a85a"/><circle cx="168" cy="118" r="44" fill="#bfdc7a"/><circle cx="232" cy="118" r="44" fill="#f4a7b9"/>', 'A double scoop cone')
export const tub = art('<path d="M95 130 H305 L280 270 H120 Z" fill="#f4437f"/><ellipse cx="200" cy="125" rx="95" ry="42" fill="#bfdc7a"/><rect x="250" y="20" width="12" height="100" fill="#e9c67c"/>', 'A tub of pistachio ice cream')
export const crop = art('<g transform="translate(260 340) rotate(18)"><rect x="-190" y="-300" width="380" height="640" rx="150" fill="#3d1420"/><circle cx="130" cy="-230" r="110" fill="#bfdc7a"/></g>', 'A bar of ice cream, very close')

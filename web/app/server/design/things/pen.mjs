// What every drawing of ours is drawn with (index.mjs says how they are used). A color is a letter: A the body, B the second
// color, L the one loud spot, C the light one, D the dark one
// inside it, K the dark parts that stand on the page itself (a wheel, a handle), W
// the light ones that do (a string, steam), P what is behind the drawing, F fire; + and - are its light and dark
// side. Which color of a design each letter becomes is decided where it is used (paint.mjs), so one drawing suits any page. Pure.
const f = (n) => Math.round(n * 10) / 10

export const path = (d, fill) => `<path d="${d}" fill="${fill}"/>`
export const disc = (x, y, r, fill) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}"/>`
export const oval = (x, y, rx, ry, fill) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${fill}"/>`
export const box = (x, y, w, h, fill, round = 0) => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}"${round ? ` rx="${f(round)}"` : ''}/>`
export const line = (d, stroke, width, cap = 'round') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="${cap}" stroke-linejoin="round"/>`
export const ring = (x, y, r, stroke, width) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="none" stroke="${stroke}" stroke-width="${width}"/>`
export const at = (transform, ...marks) => `<g transform="${transform}">${marks.join('')}</g>`
export const times = (n, make) => Array.from({ length: n }, (_, i) => make(i)).join('')
/** The same marks n times round a point. */
export const round = (n, x, y, ...marks) => times(n, (i) => at(`rotate(${f((360 / n) * i)} ${x} ${y})`, ...marks))
/** A flame standing on x, y. */
export const flame = (x, y, s, fill = 'F', heart = 'C') => path(`M${f(x)} ${f(y - s * 2.5)}C${f(x + s * 0.5)} ${f(y - s * 1.7)} ${f(x + s * 1.1)} ${f(y - s * 1.2)} ${f(x + s)} ${f(y - s * 0.7)}C${f(x + s * 0.9)} ${f(y + s * 0.1)} ${f(x - s * 0.9)} ${f(y + s * 0.1)} ${f(x - s)} ${f(y - s * 0.7)}C${f(x - s * 1.1)} ${f(y - s * 1.3)} ${f(x - s * 0.3)} ${f(y - s * 1.5)} ${f(x)} ${f(y - s * 2.5)}Z`, fill) + (heart ? oval(x, y - s * 0.55, s * 0.42, s * 0.5, heart) : '')
/** Icing that runs down: the top of a box from x, w wide, in n drops. */
export const drip = (x, y, w, high, n, fill, r = 8) => { const step = w / n; return path(`M${x} ${y + high}V${y + r}a${r} ${r} 0 0 1 ${r} ${-r}H${x + w - r}a${r} ${r} 0 0 1 ${r} ${r}V${y + high}${times(n, (i) => `a${f(step / 2)} ${f(i % 2 ? step * 0.42 : step * 0.72)} 0 0 1 ${f(-step)} 0`)}Z`, fill) }
/** A leaf from 0, 0 to the right, long and wide, its lower half darker. */
export const leaf = (long, wide, fill = 'B', under = `${fill}-`) => path(`M0 0C${f(long * 0.25)} ${f(-wide)} ${f(long * 0.72)} ${f(-wide)} ${long} 0C${f(long * 0.72)} ${f(wide)} ${f(long * 0.25)} ${f(wide)} 0 0Z`, fill) + path(`M0 0L${long} 0C${f(long * 0.72)} ${f(wide)} ${f(long * 0.25)} ${f(wide)} 0 0Z`, under)
/** Points round a center, in and out by turns: a star, a burst. */
export const star = (x, y, r, inner, n, fill, turn = -90) => path(`${times(n * 2, (i) => { const a = ((turn + (180 / n) * i) * Math.PI) / 180, k = i % 2 ? inner : r; return `${i ? 'L' : 'M'}${f(x + Math.cos(a) * k)} ${f(y + Math.sin(a) * k)}` })}Z`, fill)
/** Regular corners round a center. */
export const corners = (x, y, r, n, fill, turn = -90) => path(`${times(n, (i) => { const a = ((turn + (360 / n) * i) * Math.PI) / 180; return `${i ? 'L' : 'M'}${f(x + Math.cos(a) * r)} ${f(y + Math.sin(a) * r)}` })}Z`, fill)

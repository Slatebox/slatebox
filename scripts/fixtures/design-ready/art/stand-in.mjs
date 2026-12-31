// Only for the bench: something that behaves like a photo (soft, uneven, light and dark) where a person's own will stand.
import { circle, draw, path, r1, rect, seeded } from '../../../../web/app/server/design/ready/art/bold.mjs'
export function photo(id, [x, y, w, h], c, kind = 'cafe') {
  const next = seeded(kind.length * 7), blob = (cx, cy, r, tone, o) => `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(r)}" fill="${tone}" fill-opacity="${o}" filter="url(#b)"/>`, set = kind === 'cafe' ? ['#4a3324', '#c98f55', '#f1d9b0', '#7a5136', '#2b1d16'] : ['#3f6f7a', '#9cc3c4', '#f3e3c3', '#2c4a44', '#d9a066']
  const Y = Math.min(h * 0.5, h - w * 0.33)
  let m = `<defs><filter id="b" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="${r1(Math.min(50, w * 0.045))}"/></filter><linearGradient id="g" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="${set[1]}"/><stop offset="1" stop-color="${set[0]}"/></linearGradient></defs>` + `<rect width="${w}" height="${h}" fill="url(#g)"/>`
  for (let i = 0; i < 16; i++) m += blob(next() * w, next() * h, w * (0.06 + next() * 0.2), set[Math.floor(next() * 5)], r1(0.35 + next() * 0.5))
  m += `<ellipse cx="${r1(w * 0.5)}" cy="${r1(Y + w * 0.232)}" rx="${r1(w * 0.3)}" ry="${r1(w * 0.075)}" fill="#f6eee0"/><ellipse cx="${r1(w * 0.5)}" cy="${r1(Y + w * 0.216)}" rx="${r1(w * 0.2)}" ry="${r1(w * 0.045)}" fill="#d9cbb4"/><path d="M${r1(w * 0.36)} ${r1(Y)}h${r1(w * 0.28)}q0 ${r1(w * 0.21)} ${r1(-w * 0.14)} ${r1(w * 0.21)}q${r1(-w * 0.14)} 0 ${r1(-w * 0.14)} ${r1(-w * 0.21)}Z" fill="#fbf6ec"/><ellipse cx="${r1(w * 0.5)}" cy="${r1(Y)}" rx="${r1(w * 0.14)}" ry="${r1(w * 0.034)}" fill="#6b4024"/>`
  return { ...draw(id, 'A stand-in for a photo', [x, y, w, h], m, c, 'Photo'), slot: 'picture' }
}

// A QR code as one SVG path, for the pairing address Admin › Phones and Account › Devices show
// (https://<server>/mobile). Pure; the encoder is the installer's vendored uqr (qrcode.mjs, an exact
// copy of packages/slatebox/src/vendor/qrcode.mjs, checked by scripts/phones-admin.test.mjs).
import { encode } from './qrcode.mjs'

/** → { size, path }: draw it in a viewBox of size × size, dark modules filled, with a quiet border. */
export function qrSvg(text, { border = 2 } = {}) {
  const { data, size } = encode(String(text), { ecc: 'M', border })
  let path = ''
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) if (data[y][x]) path += `M${x} ${y}h1v1h-1z`
  }
  return { size, path }
}

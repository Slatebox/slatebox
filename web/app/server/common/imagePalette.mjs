import { extractColors } from 'extract-colors'
import { drawPicture } from './picture-worker.mjs'
import { isRasterImage } from './upload-kinds.mjs'

function decodeImageDataUri(imageDataUri) {
  const match = /^data:image\/[^;]+;base64,(.+)$/s.exec(imageDataUri)
  if (!match) throw new Error('Expected a base64 image data URI')
  const bytes = Buffer.from(match[1], 'base64')
  // Never an SVG: sharp would draw it here, with no time limit (render-svg.mjs).
  if (!isRasterImage(bytes)) throw new Error('Expected a PNG, JPEG, GIF or WEBP image')
  return bytes
}

export default async function extractImagePalette(imageDataUri, limit = 10, { who } = {}) {
  const { data, width, height } = await drawPicture(decodeImageDataUri(imageDataUri), { who, failOn: 'warning', maxSide: 256, as: 'raw' })

  const colors = await extractColors({
    data: Array.from(data),
    width,
    height,
  })

  return colors.slice(0, limit).map(({ hex }) => hex)
}

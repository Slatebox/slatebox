// The files a slate in 3D can be made into, by name, for the server's lists and checks and the page's menus. The engine's
// SOLID_FORMATS (slateboxjs/solid) says the rest of each; scripts/solid-files.test.mjs holds the two to each other. Pure.
export const SOLID_FILE_FORMATS = Object.freeze(['step', 'dxf', 'svg', '3mf', 'stl', 'glb', 'obj', 'usdz'])

/** The type of each file name's ending that no other export has (obj is a zip). */
export const SOLID_FILE_TYPES = Object.freeze({
  step: 'model/step',
  dxf: 'image/vnd.dxf',
  '3mf': 'model/3mf',
  stl: 'model/stl',
  glb: 'model/gltf-binary',
  zip: 'application/zip',
  usdz: 'model/vnd.usdz+zip',
})

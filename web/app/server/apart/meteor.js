// The one reader of the files people bring, with its program from the bundle's private files: Import a diagram
// (actions/mount.js), and the imports from Canva and Microsoft (enterprise/server).
import { createFileReader } from './files.mjs'

/* global Assets */
export const takeFileApart = createFileReader({ program: () => Assets.getTextAsync('apart/files.cjs'), log: (error) => console.warn('[import] reading', error.code, error.cause?.message || '') }) // eslint-disable-line no-console

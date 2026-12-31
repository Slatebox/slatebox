// The design studio's rows, put among the others (index.mjs) by whoever loads this file: the page only where the studio is on
// (ui/studioParts.js), the tests that read every row. With the studio off no row here answers, loaded or not.
import { joinStudioRows } from './index.mjs'
import { DESIGN_ROWS } from './design.mjs'
import { PICTURE_ROWS } from './pictures.mjs'
import { PHOTO_ROWS } from './photos.mjs'
import { CUTOUT_ROWS } from './cutout.mjs'
import { READY_ROWS } from './ready.mjs'

joinStudioRows({ design: DESIGN_ROWS, pictures: PICTURE_ROWS, photos: [...PHOTO_ROWS, ...CUTOUT_ROWS], ready: READY_ROWS })

// "Find a picture of a lighthouse" among the other rows (index.mjs) where the museums' pictures are on and the design studio is not
// (ui/withStudio.mjs): with the studio on they come with its own rows (studio-rows.mjs).
import { joinStudioRows } from './index.mjs'
import { PICTURE_ROWS } from './pictures.mjs'

joinStudioRows({ pictures: PICTURE_ROWS })

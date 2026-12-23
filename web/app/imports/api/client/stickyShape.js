// The sticky note's outline, drawn by the engine in this page at each note's own size (common/sticky-shape.mjs says
// how it is stored and why the server never registers it). Imported by everything here that opens a slate.
import { ShapeRegistry } from 'slateboxjs'
import { STICKY_CURL, STICKY_DEFINITION } from '../common/sticky-shape.mjs'

ShapeRegistry.registerShape(STICKY_CURL, STICKY_DEFINITION)

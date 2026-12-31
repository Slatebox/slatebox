// What somebody had in view in a scene set by hand is in view in a wide, a tall and a square video of it, wherever they set it: near and far,
// in the middle and aside. As soon as the camera is there, and on its way there a second and a quarter after it set out at the latest. Every
// presentation of the library that is in 3D, in every place: part 2 of 4 (scripts/lib/film-stands.mjs).
//   Run by itself: node --import ./scripts/one-engine.mjs --test scripts/film-hand-2.test.mjs
//   FILM_WHOLE_OUT=dir: a picture of every step there, and every number.
import { handTests } from './lib/film-stands.mjs'

handTests(2, 4, process.env.FILM_WHOLE_OUT)

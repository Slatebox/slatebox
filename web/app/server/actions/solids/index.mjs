// A slate in 3D for agents and people alike. In the registry only while 3D is on (server/actions/index.mjs).
import check from './check.mjs'
import exportSolids from './export.mjs'
import picture from './picture.mjs'

export const solidActions = Object.freeze([check, picture, exportSolids])

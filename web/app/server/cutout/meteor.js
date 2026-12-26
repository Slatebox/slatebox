// The Meteor side of cutting out a photo: whether this server has it, published for the page, and the routes that hand the
// page its files (files.mjs). Nothing here ever receives a photo to work on.
import { Meteor } from 'meteor/meteor'
import app from '../expressApp'
import { cutOutHere, cutoutFolder, publishedDesign } from '../../imports/api/common/design/parts.mjs'
import { createCutoutFiles } from './files.mjs'

Meteor.settings.public = Meteor.settings.public || {}
Meteor.settings.public.design = publishedDesign(process.env, Meteor.settings)

const files = createCutoutFiles({ on: cutOutHere, folder: () => cutoutFolder(process.env, Meteor.settings) })

app.get('/cutout/files.json', (req, res, next) => { files.list(req, res).catch(next) })
app.get('/cutout/files/:name', (req, res, next) => { files.file(req, res).catch(next) })

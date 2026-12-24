// The fonts, the Meteor side: the design studio's switches and the fonts' address, published for the page. The files
// themselves are the app's own public files (public/fonts), served before this route is asked.
import { Meteor } from 'meteor/meteor'
import app from '../expressApp'
import { publishedDesign } from '../../imports/api/common/design/parts.mjs'
import '../../imports/api/common/design/fonts/offer-here.mjs'
import { fontsUrl, noSuchFont } from './fonts.mjs'

Meteor.settings.public = Meteor.settings.public || {}
Meteor.settings.public.design = publishedDesign(process.env, Meteor.settings)
Meteor.settings.public.fonts = { ...(Meteor.settings.public.fonts || {}), url: fontsUrl(process.env, Meteor.settings) }

app.get(/^\/fonts\//, noSuchFont)

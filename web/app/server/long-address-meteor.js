// The first request handler of the server (long-address.mjs says why), so main.js imports it before the others.
import { WebApp } from 'meteor/webapp'
import { longAddressHandler } from './long-address.mjs'

WebApp.rawHandlers.use(longAddressHandler)

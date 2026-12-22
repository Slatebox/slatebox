// /stored-photo: a picture this app keeps, for the page's own exports to read (stored-photo.mjs). On every install: one
// that keeps its files on its own address (/files/) never asks for it, unless it is opened at a second address.
import app from '../expressApp'
import { createAddressLimit } from '../address-limit.mjs'
import { requestBucket } from '../metering/client-address.mjs'
import { readStoredObject, storedFileKey } from '../common/fileStore'
import { STORED_PHOTO_PATH, isStoredPhotoKey } from '../../imports/api/common/stored-photo.mjs'
import { createStoredPhoto } from './stored-photo.mjs'

// A slate of 45 photos asks 45 times; a school or an office is one address.
const take = createAddressLimit({ name: 'stored photos', perAddress: 600, everyone: 2400, busy: 1800 })
const photo = createStoredPhoto({ keyOf: storedFileKey, isUpload: isStoredPhotoKey, read: readStoredObject, addressOf: requestBucket, take })

app.get(STORED_PHOTO_PATH, (req, res, next) => { photo(req, res).catch(next) })

import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../imports/api/common/constants'
import { isInstanceAdmin } from '../permissions'
import { cloudOn } from '../cloud-lock-meteor'
import { requestBucket } from '../metering/client-address.mjs'
import app from '../expressApp'
import { HOSTNAME_DAYS, HOSTNAME_PATH, hostnameHandler, hostnameView } from './hostnames-core.mjs'

const raw = () => Meteor.users.rawDatabase().collection('installHostnames')
const handle = hostnameHandler({ gate: () => cloudOn(), raw, address: requestBucket })
app.post(HOSTNAME_PATH, handle)
app.delete(HOSTNAME_PATH, handle)

Meteor.methods({
  async [CONSTANTS.methods.admin.installHostnames]() {
    if (!this.userId || (await isInstanceAdmin(this.userId)) !== true) throw new Meteor.Error('denied', 'Only an administrator can see shared hostnames.')
    if (!cloudOn()) return { on: false }
    return { on: true, ...await hostnameView(raw(), Meteor.users.rawDatabase().collection('teamAddresses')) }
  },
})

Meteor.startup(async () => {
  if (cloudOn()) await raw().createIndex({ at: 1 }, { expireAfterSeconds: HOSTNAME_DAYS * 86400 })
})

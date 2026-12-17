import { Meteor } from 'meteor/meteor'
import { shortName } from './short-name.mjs'

// Any person's short name, looked up by id (the server's comment and invite authors).
const getExternalUserName = async (userId) => shortName(await Meteor.users.findOneAsync({ _id: userId }))

// should be client only: the signed-in person's short name (Guest for a guest account)
const getUserName = () => shortName(Meteor.user())

export { getUserName, getExternalUserName }
export default getUserName

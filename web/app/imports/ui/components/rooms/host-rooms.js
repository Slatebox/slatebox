// The presenter's view of their own rooms on this screen (rooms.forHost, rooms.liveForHost publish it, never the code
// hashes): one client collection, shared by the room chrome (RoomChrome.jsx, a lazy chunk) and the toolbar, which
// takes up a room already open on the slate when presenting starts.
import { Mongo } from 'meteor/mongo'

export const HostRooms = new Mongo.Collection('rooms')

// The library item /library/<slug>/play reads to choose its player, shared with the presentation player that reads it
// again for its deck (playLoading.mjs sharedItemRead): one library.get, not two in a row.
import libraryApi from '../../../api/client/library'
import { sharedItemRead } from './playLoading.mjs'

const readLibraryItem = sharedItemRead((input) => libraryApi.get(input))
export default readLibraryItem

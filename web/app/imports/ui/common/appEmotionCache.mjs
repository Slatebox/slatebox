// The one Emotion cache the app styles through (its own copy of @emotion/cache, emotionCache.mjs; key 'css', so the class
// names stay as Emotion's default cache makes them). Every React root takes this same cache: the app's (client/main.jsx)
// and the Confirm dialog's own root (common/confirm/Confirm.jsx). A root outside it made a second Emotion cache, a second
// <style data-emotion="css"> tag and stylis through Meteor's live bindings again (edges C9, 2026-12-13).
import createEmotionCache from './emotionCache.mjs'

let cache = null

/** The app's Emotion cache, made once on first use. */
export default function appEmotionCache() {
  if (!cache) cache = createEmotionCache({ key: 'css' })
  return cache
}

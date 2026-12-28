// A person's own picture search, in a note's Picture sheet or in a slate's background (window.world.place): the app's own parts, with
// what the server found (window.world.found).
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Meteor } from 'meteor/meteor'
import CssBaseline from '@mui/material/CssBaseline'
import { ThemeProvider } from '@mui/material/styles'
import sbTheme from '@app/imports/ui/common/muiThemes.js'
import { Sheet } from '@app/imports/ui/components/stylebar/parts.jsx'
import PicturePanel from '@app/imports/ui/components/stylebar/PicturePanel.jsx'
import { PicturePicker } from '@app/imports/ui/components/slate/StyleBackground.jsx'

const { place, found } = window.world
window.picked = []
Meteor.callAsync = async (method) => (method === 'images.search' ? found : true)
createRoot(document.getElementById('root')).render(<ThemeProvider theme={sbTheme} defaultMode="light"><CssBaseline />
  {place === 'note'
    ? <Sheet title="Picture" onClose={() => {}}><PicturePanel hasPicture={false} onPick={(item) => window.picked.push(item.link)} onRemove={() => {}} /></Sheet>
    : <div style={{ width: 296, padding: 12 }}><PicturePicker color="#ffffff" tints={[]} onApply={(picture) => window.picked.push(picture.url)} onRemove={() => {}} /></div>}
</ThemeProvider>)

// The app's light or dark mode for a page drawn without the app (server/first-load/draw-shell.mjs): MUI keeps the choice in
// localStorage ('mui-mode'), light when nobody chose (client/main.jsx ThemeProvider defaultMode), 'system' the device's.
export function pageDark(win = globalThis.window) {
  let mode = null
  try { mode = win.localStorage.getItem('mui-mode') } catch { mode = null }
  return mode === 'dark' || (mode === 'system' && Boolean(win.matchMedia?.('(prefers-color-scheme: dark)').matches))
}

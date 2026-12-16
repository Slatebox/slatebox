const { app, BrowserWindow, Menu, session, ipcMain, dialog, desktopCapturer, clipboard, shell } = require('electron')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { createHash } = require('node:crypto')
const { readFileSync, writeFileSync } = require('node:fs')
const { start, stop, server, workspaceLink, CLOUD, LOCAL, UserError } = require('./runtime.cjs')

app.setName('Slatebox')
app.enableSandbox()
const mac = process.platform === 'darwin'
const home = pathToFileURL(join(__dirname, 'index.html')).href
const safe = { nodeIntegration: false, contextIsolation: true, sandbox: true, webviewTag: false, webSecurity: true, safeDialogs: true }
const windows = new Map()
let picker, quitting = false, busy = false
const originOf = value => { try { return new URL(value).origin } catch { return null } }
const remembered = () => join(app.getPath('userData'), 'server.txt')

function choose() {
  if (picker && !picker.isDestroyed()) { picker.show(); picker.focus(); return }
  picker = new BrowserWindow({
    width: 940, height: 650, minWidth: 760, minHeight: 590, title: 'Slatebox',
    show: false, backgroundColor: '#fbf9f1', ...(mac && { titleBarStyle: 'hiddenInset' }),
    webPreferences: { ...safe, preload: join(__dirname, 'preload.cjs') },
  })
  picker.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  picker.webContents.on('will-navigate', event => event.preventDefault())
  picker.once('ready-to-show', () => picker.show())
  picker.on('close', event => {
    if (!quitting && (busy || windows.size)) { event.preventDefault(); picker.hide() }
  })
  picker.on('closed', () => { picker = null })
  picker.loadURL(home)
}

function send(message) {
  picker?.webContents.send('status', message)
}

function allowNavigation(value, origin) {
  try {
    const url = new URL(value)
    return !url.username && !url.password && (url.protocol === 'https:' ||
      url.protocol === 'http:' && url.origin === origin)
  } catch { return false }
}

function secureSession(origin) {
  const name = createHash('sha256').update(origin).digest('hex')
  const ses = session.fromPartition('persist:slatebox-' + name)
  const grants = new Set(['fullscreen', 'clipboard-sanitized-write'])
  const prompts = new Map([['media', 'the microphone or camera'], ['notifications', 'notifications'], ['clipboard-read', 'your clipboard']])
  const trusted = (wc, url) => wc && !wc.isDestroyed() && originOf(wc.getURL()) === origin && originOf(url) === origin
  ses.setPermissionCheckHandler((wc, permission, from) => !!trusted(wc, from) && grants.has(permission))
  ses.setPermissionRequestHandler(async (wc, permission, done, info) => {
    if (!trusted(wc, info.requestingUrl) || !info.isMainFrame) return done(false)
    // Screen selection still requires the display media handler below.
    if (grants.has(permission) || permission === 'display-capture') return done(true)
    if (!prompts.has(permission)) return done(false)
    try {
      const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(wc), {
        message: 'Allow ' + origin + ' to use ' + prompts.get(permission) + '?',
        buttons: ['Deny', 'Allow'], cancelId: 0, defaultId: 0,
      })
      done(response === 1 && !!trusted(wc, info.requestingUrl))
    } catch { done(false) }
  })
  ses.setDisplayMediaRequestHandler(async (request, done) => {
    if (!request.userGesture || originOf(request.securityOrigin) !== origin || request.frame?.parent) return done({})
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      if (!sources.length) return done({})
      const { response } = await dialog.showMessageBox({
        message: 'Share a screen with ' + origin + '?', buttons: ['Cancel', ...sources.map(s => s.name)],
        defaultId: 0, cancelId: 0,
      })
      done(response && originOf(request.frame?.url) === origin ? { video: sources[response - 1] } : {})
    } catch { done({}) }
  }, { useSystemPicker: true })
  return ses
}

// Login redirects can cross origins. Keep their hostname visible, share only
// this workspace's Chromium partition and never install the chooser bridge.
function guard(win, origin, ses, child = false) {
  const wc = win.webContents
  function title() {
    const at = originOf(wc.getURL())
    win.setTitle('Slatebox  •  ' + (at && at !== 'null' ? at : origin))
  }
  win.on('page-title-updated', e => e.preventDefault())
  wc.on('did-navigate', title)
  wc.on('did-navigate-in-page', title)
  for (const event of ['will-navigate', 'will-redirect']) {
    wc.on(event, (e, url) => {
      const target = typeof url === 'string' ? url : e.url
      if (!allowNavigation(target, origin)) e.preventDefault()
    })
  }
  wc.setWindowOpenHandler(({ url }) => {
    if (child || originOf(wc.getURL()) !== origin || (url !== 'about:blank' && !allowNavigation(url, origin))) return { action: 'deny' }
    // OAuth popups rely on opener and the same partition. No Node or preload.
    return { action: 'allow', overrideBrowserWindowOptions: {
      title: 'Slatebox  •  ' + (originOf(url) || origin), frame: true, alwaysOnTop: false, fullscreen: false,
      webPreferences: { ...safe, session: ses },
    } }
  })
  wc.on('did-create-window', popup => {
    guard(popup, origin, ses, true)
    const close = () => { if (!popup.isDestroyed()) popup.close() }
    win.once('closed', close)
    popup.once('closed', () => win.removeListener('closed', close))
  })
}

async function workspace(url) {
  const origin = new URL(url).origin
  const existing = windows.get(origin)
  if (existing) { existing.show(); existing.focus(); picker.hide(); return }
  const ses = secureSession(origin)
  const win = new BrowserWindow({
    width: 1360, height: 910, minWidth: 700, minHeight: 520,
    backgroundColor: '#fbf9f1', title: 'Slatebox  •  ' + origin, show: false,
    webPreferences: { ...safe, session: ses },
  })
  guard(win, origin, ses)
  windows.set(origin, win)
  win.on('closed', () => {
    windows.delete(origin)
    if (!quitting && !windows.size) choose()
  })
  try {
    await win.loadURL(url)
    if (win.isDestroyed()) return
    win.show()
    picker.hide()
  } catch {
    if (!win.isDestroyed()) win.destroy()
    throw new UserError('Could not open ' + origin + '. Check the server address, connection and certificate.')
  }
}

function trustedChooser(event) {
  return picker && event.sender === picker.webContents &&
    event.senderFrame === picker.webContents.mainFrame && event.senderFrame.url === home
}
ipcMain.handle('last-server', event => {
  if (!trustedChooser(event)) return ''
  try { return server(readFileSync(remembered(), 'utf8')) } catch { return '' }
})
ipcMain.handle('connect', async (event, mode, input) => {
  if (!trustedChooser(event) || busy) return { error: 'Another connection is opening.' }
  busy = true
  try {
    if (mode === 'stop') {
      if (windows.has(LOCAL)) throw new UserError('Close your local workspace window before stopping its server.')
      send('Stopping the local server…')
      await stop()
      return { message: 'The local server is stopped. Your workspace is saved.' }
    }
    if (mode === 'local') {
      await workspace(windows.has(LOCAL) ? LOCAL : await start(send))
    } else if (mode === 'cloud' || mode === 'server') {
      const origin = mode === 'cloud' ? CLOUD : server(input)
      send('Opening ' + origin + '…')
      await workspace(origin + '/login')
      if (mode === 'server') writeFileSync(remembered(), origin, { mode: 0o600 })
    } else throw new UserError('Choose a connection.')
    return {}
  } catch (e) {
    choose()
    return { error: e instanceof UserError ? e.message : 'Could not open this workspace. Check your connection and try again.' }
  } finally { busy = false }
})

async function openCopiedLink(_, win) {
  const origin = [...windows].find(([, target]) => target === win)?.[0]
  if (!origin) return dialog.showMessageBox({ message: 'Open the workspace for this link first.' })
  const url = workspaceLink(clipboard.readText(), origin)
  if (!url) return dialog.showMessageBox(win, { message: 'Copy a link from ' + origin + ' first.' })
  const { response } = await dialog.showMessageBox(win, {
    message: 'Open the copied link in ' + origin + '?',
    detail: 'Only open sign-in links you requested. This will replace your current page.',
    buttons: ['Cancel', 'Open'], cancelId: 0, defaultId: 0,
  })
  if (response === 1 && !win.isDestroyed()) {
    try { await win.loadURL(url) } catch {
      if (!win.isDestroyed()) dialog.showMessageBox(win, { message: 'This workspace link could not be opened.' })
    }
  }
}

function menu() {
  const nav = offset => (_, win) => {
    const history = win?.webContents.navigationHistory
    if (history?.canGoToOffset(offset)) history.goToOffset(offset)
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: 'Workspace', submenu: [
      { label: 'Choose workspace…', accelerator: 'CmdOrCtrl+Shift+O', click: choose },
      { label: 'Open copied workspace link…', accelerator: 'CmdOrCtrl+Shift+L', click: openCopiedLink },
      { label: 'Back', accelerator: 'CmdOrCtrl+[', click: nav(-1) },
      { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: nav(1) },
      { type: 'separator' }, { role: 'close' }, ...(!mac ? [{ role: 'quit' }] : []),
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
    { role: 'help', submenu: [{ label: 'Self-hosting guide', click: () => shell.openExternal('https://github.com/Slatebox/slatebox/blob/main/self-host/README.md') }] },
  ]))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_, __, done) => done(false))
    menu()
    choose()
  })
  app.on('second-instance', () => { if (app.isReady()) choose() })
  app.on('activate', () => { if (!BrowserWindow.getFocusedWindow()) choose() })
  app.on('before-quit', () => { quitting = true })
  app.on('window-all-closed', () => { if (!mac) app.quit() })
}

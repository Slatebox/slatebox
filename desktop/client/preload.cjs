const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('desktop', {
  connect: (mode, input) => ipcRenderer.invoke('connect', mode, input),
  lastServer: () => ipcRenderer.invoke('last-server'),
  onStatus: callback => ipcRenderer.on('status', (_, text) => callback(text)),
})

// Pont sécurisé entre le renderer et le processus principal (contexte isolé).
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('simuDesktop', {
  saveBlob: ({ name, base64 }) => ipcRenderer.invoke('save-file', { name, base64 }),
})
